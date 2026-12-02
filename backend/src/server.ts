// backend/src/server.ts
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import bcrypt from 'bcrypt';
import speakeasy from 'speakeasy';
import * as QRCode from 'qrcode';
import { ethers } from 'ethers';
import { createServer } from 'http';
import { Server } from 'socket.io';
import prisma from './config/database';
import { verifySignature, generateNonce } from './utils/web3';
import { generateToken } from './utils/jwt';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

// ---------------------------------------------------------------------------
// RewardFlow TaskManager escrow verification (read-only; no server private key)
// ---------------------------------------------------------------------------
const TASK_MANAGER_VERIFICATION_ABI = [
  "function tasks(uint256 taskId) view returns (uint256 id,string title,string description,address creator,address assignee,uint256 rewardAmount,uint256 platformFeeAmount,uint256 workerRewardAmount,uint256 feeBps,address feeRecipient,uint8 status,uint256 createdAt,uint256 dueDate,address rewardToken,bool badgeMinted,bool rewardReleased)",
  "event TaskCreated(uint256 indexed taskId,address indexed creator,uint256 rewardAmount,bool isOpenForClaiming)",
  "event TaskRewardEscrowed(uint256 indexed taskId,address indexed token,uint256 grossAmount,uint256 workerAmount,uint256 platformFee,uint256 feeBps,address indexed feeRecipient)",
  "event TaskClaimed(uint256 indexed taskId,address indexed assignee)",
  "event TaskCompleted(uint256 indexed taskId,address indexed assignee,uint256 rewardAmount,uint256 badgeTokenId)",
  "event RewardDistributed(uint256 indexed taskId,address indexed assignee,address indexed feeRecipient,address token,uint256 grossAmount,uint256 workerAmount,uint256 platformFee)",
  "event TaskCancelled(uint256 indexed taskId,address indexed creator)",
  "event TaskRefunded(uint256 indexed taskId,address indexed creator,uint256 amount)"
];

function getTaskManagerReadContract() {
  const rpcUrl = process.env.SEPOLIA_RPC_URL || process.env.RPC_URL;
  const contractAddress = process.env.TASK_MANAGER_CONTRACT_ADDRESS;
  if (!rpcUrl || !contractAddress || !ethers.isAddress(contractAddress)) {
    throw new Error('TaskManager read configuration is missing. Set SEPOLIA_RPC_URL and TASK_MANAGER_CONTRACT_ADDRESS.');
  }
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const contract = new ethers.Contract(contractAddress, TASK_MANAGER_VERIFICATION_ABI, provider);
  return { provider, contract, contractAddress: ethers.getAddress(contractAddress) };
}

function findTaskManagerEvent(receipt: any, eventName: string, taskId: string | number | bigint, contractAddress: string) {
  const iface = new ethers.Interface(TASK_MANAGER_VERIFICATION_ABI);
  const expectedTaskId = BigInt(taskId).toString();
  for (const log of receipt.logs || []) {
    if (!log.address || log.address.toLowerCase() !== contractAddress.toLowerCase()) continue;
    try {
      const parsed = iface.parseLog({ topics: [...log.topics], data: log.data });
      if (parsed?.name === eventName && parsed.args[0].toString() === expectedTaskId) return parsed;
    } catch {
      // Ignore logs that are not one of the TaskManager events.
    }
  }
  return null;
}

async function verifyTaskManagerTransaction(
  transactionHash: string,
  eventName: string,
  taskId: string | number | bigint,
  expectedWalletAddress: string
) {
  if (!transactionHash || typeof transactionHash !== 'string') {
    throw new Error('A successful wallet-signed blockchain transaction hash is required.');
  }
  if (!ethers.isAddress(expectedWalletAddress)) {
    throw new Error('The account does not have a valid linked wallet address.');
  }
  const { provider, contract, contractAddress } = getTaskManagerReadContract();
  const network = await provider.getNetwork();
  if (network.chainId !== 11155111n) {
    throw new Error(`Backend RPC is connected to chain ${network.chainId.toString()}, not Sepolia (11155111).`);
  }
  const [transaction, receipt] = await Promise.all([
    provider.getTransaction(transactionHash),
    provider.getTransactionReceipt(transactionHash),
  ]);
  if (!transaction || !receipt || receipt.status !== 1) {
    throw new Error('Blockchain transaction was not found or did not succeed.');
  }
  if (!transaction.to || transaction.to.toLowerCase() !== contractAddress.toLowerCase()) {
    throw new Error('Transaction was not sent to the configured TaskManager contract.');
  }
  if (transaction.from.toLowerCase() !== expectedWalletAddress.toLowerCase()) {
    throw new Error('The transaction signer does not match the linked wallet for this account.');
  }
  const event = findTaskManagerEvent(receipt, eventName, taskId, contractAddress);
  if (!event) {
    throw new Error(`Transaction does not contain the expected ${eventName} event for task ${taskId}.`);
  }
  const chainTask = await contract.tasks(BigInt(taskId));
  return { transaction, receipt, event, chainTask, contractAddress };
}

function normalizeWalletAddress(address: string) {
  return ethers.getAddress(address).toLowerCase();
}


const app = express();
const PORT = process.env.PORT || 5000;

// Create HTTP server
const httpServer = createServer(app);

// Initialize Socket.io
const io = new Server(httpServer, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    methods: ["GET", "POST"],
    credentials: true
  }
});

// CORS configuration
const corsOptions = {
  origin: function (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) {
    const allowedOrigins = [
      process.env.FRONTEND_URL || "http://localhost:5173",
      "https://reward-flow-five.vercel.app",
      "http://localhost:5173",
      "http://localhost:3000"
    ];

    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);

    if (allowedOrigins.some(allowed => origin.includes(allowed.replace(/^https?:\/\//, '')))) {
      callback(null, true);
    } else {
      console.warn(`CORS blocked origin: ${origin}`);
      callback(null, true); // Allow for now, but log it
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};

app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// WebSocket connection handling
io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // Join task room
  socket.on('join:task', (taskId: string) => {
    socket.join(`task:${taskId}`);
    console.log(`Client ${socket.id} joined room: task:${taskId}`);
  });

  // Leave task room
  socket.on('leave:task', (taskId: string) => {
    socket.leave(`task:${taskId}`);
    console.log(`Client ${socket.id} left room: task:${taskId}`);
  });

  // Typing indicator
  socket.on('typing', (data: { taskId: string; userId: string; userName: string }) => {
    socket.to(`task:${data.taskId}`).emit('user:typing', {
      taskId: data.taskId,
      userId: data.userId,
      userName: data.userName,
    });
  });

  // Stop typing indicator
  socket.on('stop:typing', (data: { taskId: string; userId: string }) => {
    socket.to(`task:${data.taskId}`).emit('user:stopped:typing', {
      taskId: data.taskId,
      userId: data.userId,
    });
  });

  // Task description update (collaborative editing)
  socket.on('task:description:update', (data: { taskId: string; content: string; userId: string }) => {
    // Broadcast to all users in the task room (except sender)
    socket.to(`task:${data.taskId}`).emit('task:description:updated', {
      taskId: data.taskId,
      content: data.content,
      userId: data.userId,
    });
  });

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);
  });
});

// Comments routes
// GET /api/tasks/:id/comments - Get all comments for a task
app.get('/api/tasks/:id/comments', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const comments = await prisma.comment.findMany({
      where: { taskId: id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    res.status(200).json(comments);
  } catch (error: any) {
    console.error('Get comments error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// POST /api/tasks/:id/comments - Add a comment to a task
app.post('/api/tasks/:id/comments', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { content, userId } = req.body;

    // Validation
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Comment content is required' });
    }

    if (!userId) {
      return res.status(400).json({ error: 'User ID is required' });
    }

    // Check if task exists
    const task = await prisma.task.findUnique({
      where: { id },
    });

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Verify user exists
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Create comment
    const comment = await prisma.comment.create({
      data: {
        content: content.trim(),
        taskId: id,
        userId: userId,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    // Emit WebSocket event: comment:added
    io.to(`task:${id}`).emit('comment:added', {
      comment: {
        ...comment,
        userName: user.name,
      },
    });

    res.status(201).json(comment);
  } catch (error: any) {
    console.error('Create comment error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// Export io for use in routes
export { io };

// In-memory storage for nonces (use Redis in production)
const nonceStore: Map<string, { nonce: string; expiresAt: number }> = new Map();
const NONCE_EXPIRY = 5 * 60 * 1000; // 5 minutes

app.get('/api/health', (req: Request, res: Response) => {
  res.json({ message: 'Server is healthy' });
})

// Auth routes
app.post('/api/auth/signup', async (req: Request, res: Response) => {
  try {
    const { name, email, password, confirmPassword } = req.body;

    // Validation
    if (!name || !email || !password || !confirmPassword) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return res.status(400).json({ error: 'User with this email already exists' });
    }

    // Hash password
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Create user
    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
      },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        // Don't return password
      },
    });

    res.status(201).json({
      message: 'User created successfully',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error: any) {
    console.error('Signup error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    // Validation - check for missing or empty strings
    if (!email || typeof email !== 'string' || email.trim() === '') {
      return res.status(400).json({ error: 'Email is required' });
    }

    if (!password || typeof password !== 'string' || password.trim() === '') {
      return res.status(400).json({ error: 'Password is required' });
    }

    // Trim whitespace
    const trimmedEmail = email.trim();
    const trimmedPassword = password.trim();

    // Find user
    const user = await prisma.user.findUnique({
      where: { email: trimmedEmail },
    });

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Check if user has a password (Web3 users might not have passwords)
    if (!user.password) {
      return res.status(401).json({ error: 'This account uses wallet authentication. Please connect your wallet.' });
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(trimmedPassword, user.password);

    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Check if MFA is enabled
    if (user.mfaEnabled && user.mfaSecret) {
      // Check if account is locked
      if (user.mfaLockedUntil && user.mfaLockedUntil > new Date()) {
        const minutesLeft = Math.ceil((user.mfaLockedUntil.getTime() - Date.now()) / 60000);
        return res.status(423).json({
          error: `Account locked due to too many failed attempts. Try again in ${minutesLeft} minute(s).`,
          mfaRequired: false,
        });
      }

      // Return MFA required status (don't generate token yet)
      return res.status(200).json({
        message: 'MFA verification required',
        mfaRequired: true,
        userId: user.id,
        tempToken: null, // No token until MFA is verified
      });
    }

    // Generate JWT token for non-MFA users
    const token = generateToken({
      userId: user.id,
      email: user.email || undefined,
      walletAddress: user.walletAddress || undefined,
    });

    // Return user data with token
    res.status(200).json({
      message: 'Login successful',
      mfaRequired: false,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error: any) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get nonce for Web3 authentication
app.post('/api/auth/web3-nonce', async (req: Request, res: Response) => {
  try {
    const { walletAddress } = req.body;

    if (!walletAddress) {
      return res.status(400).json({ error: 'Wallet address is required' });
    }

    // Validate address format
    if (!/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
      return res.status(400).json({ error: 'Invalid wallet address format' });
    }

    const nonce = generateNonce();
    const expiresAt = Date.now() + NONCE_EXPIRY;

    // Store nonce
    nonceStore.set(walletAddress.toLowerCase(), { nonce, expiresAt });

    // Clean up expired nonces
    for (const [addr, data] of nonceStore.entries()) {
      if (data.expiresAt < Date.now()) {
        nonceStore.delete(addr);
      }
    }

    res.status(200).json({ nonce });
  } catch (error: any) {
    console.error('Nonce generation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// MFA Setup - Generate secret and QR code
app.post('/api/auth/mfa/setup', async (req: Request, res: Response) => {
  try {
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'User ID is required' });
    }

    // Find user
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Generate secret
    const secret = speakeasy.generateSecret({
      name: `TaskManager (${user.email || user.name})`,
      issuer: 'TaskManager',
      length: 32,
    });

    // Generate QR code
    const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url || '');

    // Store secret temporarily (user needs to verify before enabling)
    // In production, you might want to store this in a temporary session
    // For now, we'll return it and require verification before saving

    res.status(200).json({
      secret: secret.base32,
      qrCode: qrCodeUrl,
      manualEntryKey: secret.base32,
    });
  } catch (error: any) {
    console.error('MFA setup error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// MFA Verify - Verify code and enable MFA
app.post('/api/auth/mfa/verify', async (req: Request, res: Response) => {
  try {
    const { userId, code, secret, action } = req.body; // action: 'setup' or 'login'

    if (!userId || !code) {
      return res.status(400).json({ error: 'User ID and code are required' });
    }

    // Find user
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check if account is locked
    if (user.mfaLockedUntil && user.mfaLockedUntil > new Date()) {
      const minutesLeft = Math.ceil((user.mfaLockedUntil.getTime() - Date.now()) / 60000);
      return res.status(423).json({
        error: `Account locked due to too many failed attempts. Try again in ${minutesLeft} minute(s).`,
      });
    }

    // Determine which secret to use
    const secretToVerify = action === 'setup' ? secret : user.mfaSecret;

    if (!secretToVerify) {
      return res.status(400).json({ error: 'MFA secret not found' });
    }

    // Verify TOTP code
    const verified = speakeasy.totp.verify({
      secret: secretToVerify,
      encoding: 'base32',
      token: code,
      window: 2, // Allow 2 time steps (60 seconds) of tolerance
    });

    if (!verified) {
      // Increment failed attempts
      const newAttempts = (user.mfaAttempts || 0) + 1;
      const maxAttempts = 5;
      const lockDuration = 15 * 60 * 1000; // 15 minutes

      let updateData: any = {
        mfaAttempts: newAttempts,
      };

      // Lock account after max attempts
      if (newAttempts >= maxAttempts) {
        updateData.mfaLockedUntil = new Date(Date.now() + lockDuration);
        updateData.mfaAttempts = 0; // Reset attempts after lock
      }

      await prisma.user.update({
        where: { id: userId },
        data: updateData,
      });

      const attemptsLeft = maxAttempts - newAttempts;
      if (attemptsLeft > 0) {
        return res.status(401).json({
          error: `Invalid code. ${attemptsLeft} attempt(s) remaining.`,
        });
      } else {
        return res.status(423).json({
          error: 'Too many failed attempts. Account locked for 15 minutes.',
        });
      }
    }

    // Code is valid
    if (action === 'setup') {
      // Enable MFA and save secret
      await prisma.user.update({
        where: { id: userId },
        data: {
          mfaEnabled: true,
          mfaSecret: secret,
          mfaAttempts: 0,
          mfaLockedUntil: null,
        },
      });

      res.status(200).json({
        message: 'MFA enabled successfully',
        enabled: true,
      });
    } else {
      // Login verification - reset attempts and generate token
      await prisma.user.update({
        where: { id: userId },
        data: {
          mfaAttempts: 0,
          mfaLockedUntil: null,
        },
      });

      // Generate JWT token
      const token = generateToken({
        userId: user.id,
        email: user.email || undefined,
        walletAddress: user.walletAddress || undefined,
      });

      res.status(200).json({
        message: 'MFA verification successful',
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
        },
      });
    }
  } catch (error: any) {
    console.error('MFA verify error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// MFA Disable
app.post('/api/auth/mfa/disable', async (req: Request, res: Response) => {
  try {
    const { userId, code } = req.body;

    if (!userId || !code) {
      return res.status(400).json({ error: 'User ID and code are required' });
    }

    // Find user
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || !user.mfaSecret) {
      return res.status(404).json({ error: 'MFA not enabled for this user' });
    }

    // Verify code before disabling
    const verified = speakeasy.totp.verify({
      secret: user.mfaSecret,
      encoding: 'base32',
      token: code,
      window: 2,
    });

    if (!verified) {
      return res.status(401).json({ error: 'Invalid code' });
    }

    // Disable MFA
    await prisma.user.update({
      where: { id: userId },
      data: {
        mfaEnabled: false,
        mfaSecret: null,
        mfaAttempts: 0,
        mfaLockedUntil: null,
      },
    });

    res.status(200).json({
      message: 'MFA disabled successfully',
      enabled: false,
    });
  } catch (error: any) {
    console.error('MFA disable error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Web3 wallet authentication endpoint
app.post('/api/auth/web3-verify', async (req: Request, res: Response) => {
  try {
    const { walletAddress, signature, nonce } = req.body;

    // Validation - check for missing or empty strings
    if (!walletAddress || typeof walletAddress !== 'string' || walletAddress.trim() === '') {
      return res.status(400).json({ error: 'Wallet address is required' });
    }

    if (!signature || typeof signature !== 'string' || signature.trim() === '') {
      return res.status(400).json({ error: 'Signature is required' });
    }

    if (!nonce || typeof nonce !== 'string' || nonce.trim() === '') {
      return res.status(400).json({ error: 'Nonce is required' });
    }

    // Validate address format
    if (!/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
      return res.status(400).json({ error: 'Invalid wallet address format' });
    }

    const normalizedAddress = walletAddress.toLowerCase();

    // Check nonce validity
    const storedNonceData = nonceStore.get(normalizedAddress);
    if (!storedNonceData) {
      return res.status(400).json({ error: 'Nonce not found or expired. Please request a new nonce.' });
    }

    if (storedNonceData.nonce !== nonce) {
      return res.status(400).json({ error: 'Invalid nonce' });
    }

    if (storedNonceData.expiresAt < Date.now()) {
      nonceStore.delete(normalizedAddress);
      return res.status(400).json({ error: 'Nonce expired. Please request a new nonce.' });
    }

    // Create authentication message
    const message = `Sign in to TaskManager\n\nNonce: ${nonce}`;

    // Verify signature
    const isValid = verifySignature(message, signature, walletAddress);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid signature' });
    }

    // Remove used nonce
    nonceStore.delete(normalizedAddress);

    // Check if user with this wallet address exists
    let user = await prisma.user.findUnique({
      where: { walletAddress: normalizedAddress },
      select: {
        id: true,
        name: true,
        email: true,
        walletAddress: true,
        createdAt: true,
      },
    });

    if (!user) {
      // Create new user with wallet address
      user = await prisma.user.create({
        data: {
          name: `Wallet_${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`,
          walletAddress: normalizedAddress,
          password: null,
          bio: null,
        },
        select: {
          id: true,
          name: true,
          email: true,
          walletAddress: true,
          createdAt: true,
        },
      });
    }

    // At this point, user is guaranteed to be non-null
    // TypeScript doesn't always infer this correctly, so we assert
    if (!user) {
      return res.status(500).json({ error: 'Failed to create or retrieve user' });
    }

    // Generate JWT token
    const token = generateToken({
      userId: user.id,
      email: user.email || undefined,
      walletAddress: user.walletAddress || undefined,
    });

    res.status(200).json({
      message: 'Authentication successful',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        walletAddress: user.walletAddress,
      },
    });
  } catch (error: any) {
    console.error('Web3 verify error:', error);

    // Handle Prisma errors
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'Wallet address is already linked to another account' });
    }

    // Handle database connection errors (Supabase tenant issues)
    if (error.message?.includes('Tenant or user not found') || error.cause?.message?.includes('Tenant or user not found')) {
      console.error('Database tenant error - this may indicate a Supabase configuration issue');
      return res.status(500).json({
        error: 'Database connection error. Please check server configuration.',
        details: 'Tenant or user context not found'
      });
    }

    // Handle other Prisma errors
    if (error.code && error.code.startsWith('P')) {
      console.error('Prisma error:', error.code, error.message);
      return res.status(500).json({
        error: 'Database error occurred',
        details: error.message
      });
    }

    // Generic error response
    res.status(500).json({
      error: 'Internal server error',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Task routes
// GET /api/tasks/public - Get all public tasks (no auth required)
app.get('/api/tasks/public', async (req: Request, res: Response) => {
  try {
    // Get all non-completed tasks, ordered by creation date
    const tasks = await prisma.task.findMany({
      where: {
        completed: false, // Only show available tasks
      },
      include: {
        user: {
          select: {
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100, // Limit to 100 most recent tasks
    });

    // Format response to include creator name
    const formattedTasks = tasks.map((task: any) => ({
      id: task.id,
      title: task.title,
      description: task.description,
      rewardAmount: task.rewardAmount,
      rewardToken: task.rewardToken,
      hasWeb3Reward: task.hasWeb3Reward,
      blockchainTaskId: task.blockchainTaskId,
      dueDate: task.dueDate,
      createdAt: task.createdAt,
      completed: task.completed,
      priority: task.priority,
      tags: task.tags,
      creatorName: task.user?.name || 'Anonymous',
      creatorId: task.userId,
      assignee: task.assignee || null,
    }));

    res.status(200).json(formattedTasks);
  } catch (error: any) {
    console.error('Get public tasks error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/tasks - Get all tasks for a user (requires auth)
// Returns tasks created by the user OR tasks assigned to the user (claimed tasks)
app.get('/api/tasks', async (req: Request, res: Response) => {
  try {
    const { userId } = req.query;

    if (!userId) {
      return res.status(400).json({ error: 'User ID is required' });
    }

    const tasks = await prisma.task.findMany({
      where: {
        OR: [
          { userId: userId as string }, // Tasks created by the user
          { assignee: userId as string }, // Tasks claimed/assigned to the user
        ],
      },
      orderBy: { createdAt: 'desc' },
    });

    res.status(200).json(tasks);
  } catch (error: any) {
    console.error('Get tasks error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/tasks/search - Search tasks with full-text search
app.get('/api/tasks/search', async (req: Request, res: Response) => {
  try {
    const { q: query, userId } = req.query;

    if (!query || typeof query !== 'string') {
      return res.status(400).json({ error: 'Search query is required' });
    }

    if (!userId) {
      return res.status(400).json({ error: 'User ID is required' });
    }

    const searchQuery = query.trim();

    // CHECK: Query length < 2 characters → Return empty results
    if (searchQuery.length < 2) {
      return res.status(200).json([]);
    }

    // Full-text search using Prisma (PostgreSQL supports ILIKE for case-insensitive search)
    // Filter by user permissions - only show tasks created by the user
    const tasks = await prisma.task.findMany({
      where: {
        userId: userId as string,
        OR: [
          { title: { contains: searchQuery, mode: 'insensitive' } },
          { description: { contains: searchQuery, mode: 'insensitive' } },
          { tags: { hasSome: [searchQuery] } },
        ],
      },
      orderBy: [
        // Rank by relevance: title matches first, then description, then tags
        { title: 'asc' },
        { createdAt: 'desc' },
      ],
      take: 20, // Limit to 20 results
    });

    // Simple relevance ranking: prioritize title matches
    const rankedTasks = tasks.sort((a: any, b: any) => {
      const aTitleMatch = a.title.toLowerCase().includes(searchQuery.toLowerCase());
      const bTitleMatch = b.title.toLowerCase().includes(searchQuery.toLowerCase());

      if (aTitleMatch && !bTitleMatch) return -1;
      if (!aTitleMatch && bTitleMatch) return 1;

      return 0;
    });

    res.status(200).json(rankedTasks);
  } catch (error: any) {
    console.error('Search tasks error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// POST /api/tasks - Create a new task
app.post('/api/tasks', async (req: Request, res: Response) => {
  try {
    const {
      title, description, userId, dueDate, priority, assignee, tags,
      attachments, hasWeb3Reward, rewardAmount, rewardToken,
      transactionHash, blockchainTaskId
    } = req.body;

    if (!title || !userId) {
      return res.status(400).json({ error: 'Title and user ID are required' });
    }
    if (priority && !['Low', 'Medium', 'High'].includes(priority)) {
      return res.status(400).json({ error: 'Priority must be Low, Medium, or High' });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    // A task creator cannot assign the task to their own account or wallet.
    if (assignee) {
      const requestedAssignee = String(assignee).trim();
      const isSelfUserAssignment = requestedAssignee === userId;
      const isSelfWalletAssignment = Boolean(
        user.walletAddress &&
        ethers.isAddress(requestedAssignee) &&
        normalizeWalletAddress(requestedAssignee) === normalizeWalletAddress(user.walletAddress)
      );
      if (isSelfUserAssignment || isSelfWalletAssignment) {
        return res.status(400).json({ error: 'You cannot assign a task to yourself. Assign it to another worker.' });
      }
    }

    const finalHasWeb3Reward = typeof hasWeb3Reward === 'string'
      ? hasWeb3Reward === 'true' || hasWeb3Reward === '1'
      : Boolean(hasWeb3Reward);

    if (finalHasWeb3Reward) {
      if (!transactionHash || !blockchainTaskId || !rewardAmount) {
        return res.status(400).json({ error: 'Web3 tasks require a transaction hash, blockchain task ID, and reward amount.' });
      }
      if (!user.walletAddress) {
        return res.status(400).json({ error: 'Link a wallet to your account before creating an escrow task.' });
      }

      const verified = await verifyTaskManagerTransaction(
        transactionHash, 'TaskCreated', blockchainTaskId, user.walletAddress
      );
      const taskCreator = normalizeWalletAddress(String(verified.event.args[1]));
      const storedCreator = normalizeWalletAddress(String(user.walletAddress));
      if (taskCreator !== storedCreator || normalizeWalletAddress(String(verified.chainTask.creator)) !== storedCreator) {
        return res.status(403).json({ error: 'The on-chain task creator does not match your account wallet.' });
      }
      const escrowEvent = findTaskManagerEvent(
        verified.receipt, 'TaskRewardEscrowed', blockchainTaskId, verified.contractAddress
      );
      if (!escrowEvent) {
        return res.status(400).json({ error: 'TaskCreated was found, but the escrow deposit event is missing.' });
      }
      const escrowMatchesTask =
        BigInt(escrowEvent.args[2]) === BigInt(verified.chainTask.rewardAmount) &&
        BigInt(escrowEvent.args[3]) === BigInt(verified.chainTask.workerRewardAmount) &&
        BigInt(escrowEvent.args[4]) === BigInt(verified.chainTask.platformFeeAmount) &&
        BigInt(escrowEvent.args[5]) === BigInt(verified.chainTask.feeBps) &&
        normalizeWalletAddress(String(escrowEvent.args[6])) === normalizeWalletAddress(String(verified.chainTask.feeRecipient)) &&
        normalizeWalletAddress(String(escrowEvent.args[1])) === normalizeWalletAddress(String(verified.chainTask.rewardToken));
      if (!escrowMatchesTask) {
        return res.status(400).json({ error: 'Escrow event values do not match the on-chain task record.' });
      }
      if (![0, 1].includes(Number(verified.chainTask.status))) {
        return res.status(400).json({ error: 'The newly created on-chain task is not in an active state.' });
      }
    }

    const task = await prisma.task.create({
      data: {
        title,
        description: description || '',
        userId,
        completed: false,
        ...(dueDate && { dueDate: new Date(dueDate) }),
        ...(priority && { priority }),
        ...(assignee && { assignee }),
        ...(tags && Array.isArray(tags) && { tags }),
        ...(attachments && Array.isArray(attachments) && { attachments }),
        hasWeb3Reward: finalHasWeb3Reward,
        ...(blockchainTaskId && finalHasWeb3Reward && { blockchainTaskId: String(blockchainTaskId) }),
        ...(rewardAmount && finalHasWeb3Reward && { rewardAmount }),
        ...(rewardToken && finalHasWeb3Reward && { rewardToken }),
        ...(transactionHash && finalHasWeb3Reward && { transactionHash }),
      },
    });

    io.emit('task:created', { task: { ...task, createdBy: userId } });
    res.status(201).json(task);
  } catch (error: any) {
    console.error('Create task error:', error);
    res.status(400).json({ error: error.message || 'Could not verify/create task' });
  }
});

// PUT /api/tasks/:id - Update a task
app.put('/api/tasks/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const {
      title,
      description,
      completed,
      dueDate,
      priority,
      assignee,
      tags,
      attachments,
      userId // Required to verify ownership
    } = req.body;

    // Check if task exists
    const existingTask = await prisma.task.findUnique({
      where: { id },
    });

    if (!existingTask) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Validate ownership/permissions - only task creator can update
    if (!userId || existingTask.userId !== userId) {
      return res.status(403).json({ error: 'You do not have permission to update this task' });
    }

    // Validation
    if (title !== undefined && !title.trim()) {
      return res.status(400).json({ error: 'Title cannot be empty' });
    }

    // Validate priority if provided
    if (priority && !['Low', 'Medium', 'High'].includes(priority)) {
      return res.status(400).json({ error: 'Priority must be Low, Medium, or High' });
    }

    if (assignee !== undefined && assignee) {
      const creator = await prisma.user.findUnique({
        where: { id: existingTask.userId },
        select: { id: true, walletAddress: true },
      });
      const requestedAssignee = String(assignee).trim();
      const isSelfUserAssignment = requestedAssignee === existingTask.userId;
      const isSelfWalletAssignment = Boolean(
        creator?.walletAddress &&
        ethers.isAddress(requestedAssignee) &&
        normalizeWalletAddress(requestedAssignee) === normalizeWalletAddress(creator.walletAddress)
      );
      if (isSelfUserAssignment || isSelfWalletAssignment) {
        return res.status(400).json({ error: 'You cannot assign a task to yourself. Assign it to another worker.' });
      }
    }

    // Track changes for notifications
    const assigneeChanged = assignee !== undefined && assignee !== existingTask.assignee;
    const dueDateChanged = dueDate !== undefined && dueDate !== existingTask.dueDate;

    // Update task
    const task = await prisma.task.update({
      where: { id },
      data: {
        ...(title !== undefined && { title: title.trim() }),
        ...(description !== undefined && { description: description || '' }),
        ...(completed !== undefined && { completed }),
        ...(dueDate !== undefined && { dueDate: dueDate ? new Date(dueDate) : null }),
        ...(priority !== undefined && { priority }),
        ...(assignee !== undefined && { assignee: assignee || null }),
        ...(tags !== undefined && Array.isArray(tags) && { tags }),
        ...(attachments !== undefined && Array.isArray(attachments) && { attachments }),
      },
    });

    // TODO: If assignee changed: Send notifications
    if (assigneeChanged && assignee) {
      console.log(`Assignee changed for task ${id}. New assignee: ${assignee}`);
      // TODO: Implement notification system
    }

    // TODO: If due date changed: Update reminders
    if (dueDateChanged) {
      console.log(`Due date changed for task ${id}. New due date: ${dueDate}`);
      // TODO: Implement reminder system
    }

    // Emit WebSocket event: task:updated
    io.to(`task:${id}`).emit('task:updated', {
      task: {
        ...task,
        updatedBy: userId, // Track who updated the task
      }
    });

    res.status(200).json(task);
  } catch (error: any) {
    console.error('Update task error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// POST /api/tasks/:id/claim - Claim an open task
app.post('/api/tasks/:id/claim', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { userId, transactionHash } = req.body;
    if (!userId) return res.status(400).json({ error: 'User ID is required' });

    const existingTask = await prisma.task.findUnique({ where: { id }, include: { user: true } });
    if (!existingTask) return res.status(404).json({ error: 'Task not found' });
    if (existingTask.completed) return res.status(400).json({ error: 'Cannot claim a completed task' });

    // The original creator can never claim their own task, regardless of reward type.
    if (existingTask.userId === userId) {
      return res.status(403).json({ error: 'You cannot claim your own task. Another user must claim it.' });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    // A task may be pre-assigned by user ID or wallet address.
    const existingAssignee = existingTask.assignee ? String(existingTask.assignee) : null;
    const alreadyAssignedToRequester = Boolean(
      existingAssignee && (
        existingAssignee === userId ||
        (user.walletAddress && ethers.isAddress(existingAssignee) &&
          normalizeWalletAddress(existingAssignee) === normalizeWalletAddress(user.walletAddress))
      )
    );
    if (existingAssignee && !alreadyAssignedToRequester) {
      return res.status(409).json({ error: 'Task is already assigned to another user.' });
    }
    if (alreadyAssignedToRequester && !existingTask.hasWeb3Reward) {
      return res.status(200).json(existingTask);
    }

    if (existingTask.hasWeb3Reward) {
      if (!existingTask.blockchainTaskId || !transactionHash) {
        return res.status(400).json({ error: 'A wallet-signed claim transaction is required for Web3 tasks.' });
      }
      if (!user.walletAddress) return res.status(400).json({ error: 'Link a wallet before claiming a Web3 task.' });

      const verified = await verifyTaskManagerTransaction(
        transactionHash, 'TaskClaimed', existingTask.blockchainTaskId, user.walletAddress
      );

      // Expanded verification with named variables for clarity
      const chainTask = verified.chainTask as any;
      const userWallet = normalizeWalletAddress(user.walletAddress);
      const eventAssignee = normalizeWalletAddress(String(verified.event.args[1]));
      const chainAssignee = normalizeWalletAddress(String(chainTask.assignee));
      const chainStatus = Number(chainTask.status);

      if (
        eventAssignee !== userWallet ||
        chainAssignee !== eventAssignee ||
        chainStatus !== 1
      ) {
        return res.status(400).json({
          error: 'On-chain task claim does not match the claiming account.',
        });
      }
    }

    const task = await prisma.task.update({
      where: { id },
      data: { assignee: userId, ...(transactionHash && { transactionHash }) },
    });
    io.to(`task:${id}`).emit('task:claimed', { task: { ...task, claimedBy: userId } });
    res.status(200).json(task);
  } catch (error: any) {
    console.error('Claim task error:', error);
    res.status(400).json({ error: error.message || 'Could not verify task claim' });
  }
});

// PATCH /api/tasks/:id/complete - Complete a task
// For Web3 tasks, on-chain completion is authoritative. If the original
// frontend sync failed, transactionHash can be omitted: the server verifies
// the final TaskManager task state directly. It does not scan historical logs.
app.patch('/api/tasks/:id/complete', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { userId, transactionHash } = req.body;
    if (!userId) return res.status(400).json({ error: 'User ID is required' });

    const existingTask = await prisma.task.findUnique({ where: { id } });
    if (!existingTask) return res.status(404).json({ error: 'Task not found' });

    // The task creator is never allowed to claim completion, including regular
    // tasks which do not use a smart contract.
    if (existingTask.userId === userId) {
      return res.status(403).json({ error: 'You created this task. Only the assigned worker can complete it.' });
    }

    const completingUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!completingUser) return res.status(404).json({ error: 'User not found' });

    // For regular tasks the database assignment is authoritative. For Web3
    // tasks the wallet assignment is checked against the deployed contract below.
    if (!existingTask.hasWeb3Reward && existingTask.assignee !== userId) {
      return res.status(403).json({ error: 'Only the user assigned to this task can complete it. Claim the task first.' });
    }

    if (existingTask.assignee && existingTask.assignee !== userId && !existingTask.hasWeb3Reward) {
      return res.status(403).json({ error: 'This task is assigned to another user.' });
    }

    // Idempotent retry: only the assigned worker may receive a successful retry.
    if (existingTask.completed) {
      return res.status(200).json(existingTask);
    }

    let completionTxHash: string | null = null;
    let finalBadgeTokenId: string | null = null;
    let verifiedAssigneeUserId: string | null = null;

    if (existingTask.hasWeb3Reward) {
      if (!existingTask.blockchainTaskId) {
        return res.status(400).json({ error: 'This Web3 task has no blockchain task ID.' });
      }

      const user = completingUser;
      if (!user.walletAddress) {
        return res.status(400).json({ error: 'The completing account must have a linked wallet.' });
      }

      const normalizedUserWallet = normalizeWalletAddress(user.walletAddress);
      const { provider, contract, contractAddress } = getTaskManagerReadContract();
      const network = await provider.getNetwork();
      if (network.chainId !== 11155111n) {
        return res.status(503).json({
          error: `Backend RPC is connected to chain ${network.chainId.toString()}, not Sepolia (11155111).`,
        });
      }

      // Read the current task state directly. Do NOT scan historical logs from
      // block zero: Alchemy's free tier limits eth_getLogs to a 10-block range.
      // The TaskManager contract only reaches Completed/rewardReleased after
      // its completeTask() call has atomically paid worker + treasury and
      // emitted RewardDistributed + TaskCompleted.
      const chainTask = await contract.tasks(BigInt(existingTask.blockchainTaskId));
      // tasks() is Solidity's autogenerated mapping getter. Its ABI omits only
      // the dynamic title and description fields; named outputs below are stable.
      const onChainTaskId = BigInt(chainTask.id);
      const chainAssigneeAddress = String(chainTask.assignee);
      const chainAssignee = normalizeWalletAddress(chainAssigneeAddress);
      const chainStatus = Number(chainTask.status);
      const rewardAmount = BigInt(chainTask.rewardAmount);
      const platformFeeAmount = BigInt(chainTask.platformFeeAmount);
      const workerRewardAmount = BigInt(chainTask.workerRewardAmount);
      const feeBps = BigInt(chainTask.feeBps);
      const feeRecipient = normalizeWalletAddress(String(chainTask.feeRecipient));
      const rewardReleased = Boolean(chainTask.rewardReleased);

      if (onChainTaskId !== BigInt(existingTask.blockchainTaskId)) {
        return res.status(404).json({ error: 'The blockchain task ID does not exist in the configured TaskManager contract.' });
      }

      console.log('[Completion sync identity check]', {
        requestUserId: userId,
        databaseWallet: user.walletAddress,
        onChainAssignee: chainAssigneeAddress,
        normalizedDatabaseWallet: normalizedUserWallet,
        walletsMatch: chainAssignee === normalizedUserWallet,
      });

      if (chainAssignee !== normalizedUserWallet) {
        return res.status(403).json({
          error: 'The completed escrow belongs to a different wallet. Connect the wallet assigned to this task.',
        });
      }

      if (chainStatus !== 2 || !rewardReleased) {
        return res.status(409).json({
          error: 'The on-chain escrow is not in the completed and reward-released state.',
        });
      }

      // Validate the on-chain payout snapshot without an eth_getLogs history scan.
      const expectedFee = (rewardAmount * feeBps) / 10000n;
      const distributionStateMatches =
        rewardAmount === workerRewardAmount + platformFeeAmount &&
        platformFeeAmount === expectedFee &&
        feeRecipient !== normalizeWalletAddress(ethers.ZeroAddress);

      if (!distributionStateMatches) {
        return res.status(409).json({
          error: 'The completed escrow payout values do not match the stored on-chain fee snapshot.',
        });
      }

      // If the browser supplied the completion transaction hash, additionally
      // verify its receipt and TaskCompleted/RewardDistributed logs. Recovery
      // requests omit the hash and use the verified final contract state above.
      if (typeof transactionHash === 'string' && transactionHash.trim()) {
        const verified = await verifyTaskManagerTransaction(
          transactionHash.trim(),
          'TaskCompleted',
          existingTask.blockchainTaskId,
          user.walletAddress
        );

        const eventAssignee = normalizeWalletAddress(String(verified.event.args[1]));
        if (eventAssignee !== normalizedUserWallet) {
          return res.status(403).json({ error: 'The completion transaction does not belong to the assigned wallet.' });
        }

        const distributionEvent = findTaskManagerEvent(
          verified.receipt,
          'RewardDistributed',
          existingTask.blockchainTaskId,
          verified.contractAddress
        );

        const distributionMatchesTask = distributionEvent !== null &&
          normalizeWalletAddress(String(distributionEvent.args[1])) === chainAssignee &&
          normalizeWalletAddress(String(distributionEvent.args[2])) === feeRecipient &&
          normalizeWalletAddress(String(distributionEvent.args[3])) === normalizeWalletAddress(String(chainTask.rewardToken)) &&
          BigInt(distributionEvent.args[4]) === rewardAmount &&
          BigInt(distributionEvent.args[5]) === workerRewardAmount &&
          BigInt(distributionEvent.args[6]) === platformFeeAmount;

        if (!distributionMatchesTask) {
          return res.status(400).json({ error: 'Reward distribution event does not match the on-chain escrow amounts or fee snapshot.' });
        }

        completionTxHash = transactionHash.trim();
        finalBadgeTokenId = verified.event.args[3]?.toString() || null;
      }

      verifiedAssigneeUserId = userId;

      if (existingTask.assignee && existingTask.assignee !== userId) {
        console.warn('[Task completion sync] Repairing stale database assignee', {
          taskId: id,
          previousAssigneeUserId: existingTask.assignee,
          verifiedAssigneeUserId: userId,
          completionTxHash,
        });
      }
    }

    const completedAt = new Date();
    const task = await prisma.task.update({
      where: { id },
      data: {
        completed: true,
        completedAt,
        ...(verifiedAssigneeUserId && { assignee: verifiedAssigneeUserId }),
        ...(completionTxHash && { transactionHash: completionTxHash }),
        ...(finalBadgeTokenId && { badgeTokenId: finalBadgeTokenId }),
      },
    });

    const totalTasks = await prisma.task.count({ where: { userId: existingTask.userId } });
    const completedTasks = await prisma.task.count({
      where: { userId: existingTask.userId, completed: true },
    });
    const completionRate = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;
    const responseData = {
      ...task,
      stats: {
        totalTasks,
        completedTasks,
        completionRate: Math.round(completionRate * 100) / 100,
        allTasksCompleted: completedTasks === totalTasks && totalTasks > 0,
      },
      blockchainTxHash: completionTxHash,
      badgeTokenId: finalBadgeTokenId,
      completionSyncedFromChain: Boolean(completionTxHash),
    };

    io.to(`task:${id}`).emit('task:completed', {
      task: responseData,
      completedBy: userId,
    });

    return res.status(200).json(responseData);
  } catch (error: any) {
    console.error('Complete task sync error:', error);
    return res.status(400).json({
      error: error.message || 'Could not verify task completion',
    });
  }
});

// PATCH /api/tasks/:id/toggle - Toggle completion for regular tasks only.
// Only the assigned worker may complete or reopen their assigned task.
app.patch('/api/tasks/:id/toggle', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { userId } = req.body;

    if (!userId) return res.status(400).json({ error: 'User ID is required' });

    const existingTask = await prisma.task.findUnique({ where: { id } });
    if (!existingTask) return res.status(404).json({ error: 'Task not found' });

    if (existingTask.hasWeb3Reward) {
      return res.status(409).json({ error: 'Web3 escrow completion is controlled by the smart contract and cannot be toggled.' });
    }

    if (existingTask.userId === userId) {
      return res.status(403).json({ error: 'You created this task. Only the assigned worker can change its completion status.' });
    }

    if (existingTask.assignee !== userId) {
      return res.status(403).json({ error: 'Only the assigned worker can complete or reopen this task.' });
    }

    const nowCompleted = !existingTask.completed;
    const task = await prisma.task.update({
      where: { id },
      data: {
        completed: nowCompleted,
        completedAt: nowCompleted ? new Date() : null,
      },
    });

    io.to(`task:${id}`).emit(nowCompleted ? 'task:completed' : 'task:updated', {
      task,
      ...(nowCompleted ? { completedBy: userId } : { updatedBy: userId }),
    });

    return res.status(200).json(task);
  } catch (error: any) {
    console.error('Toggle task error:', error);
    return res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// DELETE /api/tasks/:id - Delete a task
app.delete('/api/tasks/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { userId } = req.body;
    if (!userId) return res.status(400).json({ error: 'User ID is required' });

    const existingTask = await prisma.task.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!existingTask) return res.status(404).json({ error: 'Task not found' });

    // My Tasks includes both tasks created by the user and tasks assigned to
    // the user. Assignment does not grant creator permissions: only the
    // original creator may edit, delete, cancel, or refund the task.
    if (existingTask.userId !== userId) {
      return res.status(403).json({ error: 'Only the task creator can delete or refund this task.' });
    }

    let refundTxHash: string | null = null;
    if (existingTask.hasWeb3Reward && existingTask.blockchainTaskId) {
      // The API only verifies final on-chain state. The creator signs cancelTask
      // or refundExpiredTask in the frontend wallet before calling this route.
      const creatorWallet = existingTask.user?.walletAddress;
      if (!creatorWallet) return res.status(400).json({ error: 'The creator account has no linked wallet.' });

      const { contract } = getTaskManagerReadContract();
      const chainTask = await contract.tasks(BigInt(existingTask.blockchainTaskId));
      if (normalizeWalletAddress(String(chainTask.creator)) !== normalizeWalletAddress(String(creatorWallet))) {
        return res.status(403).json({ error: 'The on-chain task creator does not match this account.' });
      }
      if (Number(chainTask.status) !== 3 || chainTask.rewardReleased !== true) {
        return res.status(409).json({
          error: 'Escrow has not been refunded yet. Connect the creator wallet and cancel an open task or refund it after its deadline first.',
        });
      }
    }

    if (existingTask.attachments && existingTask.attachments.length > 0) {
      console.log(`Deleting ${existingTask.attachments.length} attachments for task ${id}`);
    }

    await prisma.task.delete({ where: { id } });
    io.to(`task:${id}`).emit('task:deleted', { taskId: id, deletedBy: userId });
    res.status(200).json({ message: 'Task deleted successfully', refundTxHash });
  } catch (error: any) {
    console.error('Delete task error:', error);
    res.status(400).json({ error: error.message || 'Could not verify escrow refund' });
  }
});

// User profile routes
// GET /api/users/:userId/profile - Get user profile
app.get('/api/users/:userId/profile', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        bio: true,
        phone: true,
        location: true,
        website: true,
        role: true,
        company: true,
        avatarUrl: true,
        createdAt: true,
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.status(200).json({
      id: user.id,
      name: user.name,
      email: user.email || '',
      bio: user.bio || '',
      phone: user.phone || '',
      location: user.location || '',
      website: user.website || '',
      role: user.role || '',
      company: user.company || '',
      avatarUrl: user.avatarUrl || '',
      joinDate: user.createdAt.toISOString(),
      lastActive: user.createdAt.toISOString(),
    });
  } catch (error: any) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/users/:userId/profile - Update user profile
app.put('/api/users/:userId/profile', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const { name, email, bio, phone, location, website, role, company, avatarUrl } = req.body;

    const existingUser = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!existingUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(name !== undefined && { name }),
        ...(email !== undefined && { email }),
        ...(bio !== undefined && { bio }),
        ...(phone !== undefined && { phone }),
        ...(location !== undefined && { location }),
        ...(website !== undefined && { website }),
        ...(role !== undefined && { role }),
        ...(company !== undefined && { company }),
        ...(avatarUrl !== undefined && { avatarUrl }),
      },
      select: {
        id: true,
        name: true,
        email: true,
        bio: true,
        phone: true,
        location: true,
        website: true,
        role: true,
        company: true,
        avatarUrl: true,
        createdAt: true,
      },
    });

    res.status(200).json({
      id: updatedUser.id,
      name: updatedUser.name,
      email: updatedUser.email || '',
      bio: updatedUser.bio || '',
      phone: updatedUser.phone || '',
      location: updatedUser.location || '',
      website: updatedUser.website || '',
      role: updatedUser.role || '',
      company: updatedUser.company || '',
      avatarUrl: updatedUser.avatarUrl || '',
      joinDate: updatedUser.createdAt.toISOString(),
      lastActive: updatedUser.createdAt.toISOString(),
    });
  } catch (error: any) {
    console.error('Update profile error:', error);
    if (error.message && error.message.includes('too large')) {
      return res.status(413).json({ error: 'Image file is too large. Maximum size is 5MB.' });
    }
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// Error handling middleware
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Error:', err);

  if (err.name === 'PayloadTooLargeError' || err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload too large. Maximum size is 10MB. Please use a smaller image.' });
  }

  res.status(500).json({ error: err.message || 'Something went wrong!' });
});

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

httpServer.listen(PORT, () => {
  console.log(`Server is running at port ${PORT}`);
});