// src/services/contractService.ts
// Ethers v6 service for the RewardFlow TaskManager escrow contract.
import { ethers } from "ethers";
import { resolveActiveWalletProvider, ensureSepoliaNetwork } from "../utils/wallet";
import TaskManagerABI from "../../abis/TaskManager.json";
import TaskBadgeABI from "../../abis/TaskBadge.json";

const TASK_MANAGER_ADDRESS = import.meta.env.VITE_TASK_MANAGER_CONTRACT_ADDRESS as string | undefined;
const TASK_BADGE_ADDRESS = import.meta.env.VITE_TASK_BADGE_CONTRACT_ADDRESS as string | undefined;
const REWARD_TOKEN_ADDRESS = import.meta.env.VITE_REWARD_TOKEN_CONTRACT_ADDRESS as string | undefined;

// Minimal standard ERC-20 ABI. This allows the service to work with RFT or
// another compatible ERC-20 token, without depending on a stale token artifact.
const ERC20_ABI = [
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
];

const TASK_STATUS = ["Open", "Assigned", "Completed", "Cancelled"] as const;
const DEADLINE_BUFFER_SECONDS = 60;

export interface EscrowBreakdown {
  token: string;
  grossAmount: string;
  workerAmount: string;
  platformFee: string;
  feeBps: string;
  feeRecipient: string;
}

export class ContractService {
  private injectedProvider: any = null;
  private provider: ethers.BrowserProvider | null = null;
  private signer: ethers.JsonRpcSigner | null = null;
  private taskManager: ethers.Contract | null = null;
  private taskBadge: ethers.Contract | null = null;

  async connect(expectedWalletAddress?: string): Promise<void> {
    if (!TASK_MANAGER_ADDRESS || !ethers.isAddress(TASK_MANAGER_ADDRESS)) {
      throw new Error("A valid VITE_TASK_MANAGER_CONTRACT_ADDRESS is required.");
    }

    // Restore the exact wallet selected during authentication. The in-memory
    // provider is lost on browser refresh, so resolveActiveWalletProvider()
    // rediscovers the saved extension and matches its authorized account.
    const injected = await resolveActiveWalletProvider(expectedWalletAddress);

    if (!injected || typeof injected.request !== "function") {
      throw new Error("No selected EVM wallet is available. Reconnect your wallet before using escrow.");
    }

    // Clear stale contract instances before reconnecting or switching wallets.
    this.injectedProvider = null;
    this.provider = null;
    this.signer = null;
    this.taskManager = null;
    this.taskBadge = null;

    try {
      const accounts = await injected.request({ method: "eth_requestAccounts" });
      if (!Array.isArray(accounts) || typeof accounts[0] !== "string" || !ethers.isAddress(accounts[0])) {
        throw new Error("The selected wallet did not return an account. Unlock it and reconnect.");
      }

      const expectedAddress = expectedWalletAddress && ethers.isAddress(expectedWalletAddress)
        ? ethers.getAddress(expectedWalletAddress)
        : null;
      const accountList = accounts.filter((account: unknown): account is string =>
        typeof account === "string" && ethers.isAddress(account)
      );
      const selectedAccount = expectedAddress
        ? accountList.find((account: string) => ethers.getAddress(account).toLowerCase() === expectedAddress.toLowerCase())
        : accountList[0];

      if (!selectedAccount) {
        const firstAvailable = accountList[0] ? ethers.getAddress(accountList[0]) : "none";
        if (expectedAddress) {
          throw new Error(`The connected wallet account (${firstAvailable}) does not match the signed-in wallet (${expectedAddress}). Select the correct account in your wallet.`);
        }
        throw new Error("The selected wallet did not return a valid EVM account. Unlock it and reconnect.");
      }

      const connectedAddress = ethers.getAddress(selectedAccount);
      await ensureSepoliaNetwork(injected);

      this.injectedProvider = injected;
      this.provider = new ethers.BrowserProvider(injected as any, "any");

      const network = await this.provider.getNetwork();
      if (network.chainId !== 11155111n) {
        throw new Error(
          `The selected wallet is not connected to Sepolia. Current chain ID: ${network.chainId.toString()}.`
        );
      }

      this.signer = await this.provider.getSigner(selectedAccount);

      const managerCode = await this.provider.getCode(TASK_MANAGER_ADDRESS);
      if (!managerCode || managerCode === "0x") {
        throw new Error(
          `No TaskManager contract found at ${TASK_MANAGER_ADDRESS} on Sepolia. Check the network and address.`
        );
      }

      this.taskManager = new ethers.Contract(
        TASK_MANAGER_ADDRESS,
        TaskManagerABI as any,
        this.signer
      );

      if (TASK_BADGE_ADDRESS && ethers.isAddress(TASK_BADGE_ADDRESS)) {
        this.taskBadge = new ethers.Contract(
          TASK_BADGE_ADDRESS,
          TaskBadgeABI as any,
          this.signer
        );
      } else {
        this.taskBadge = null;
      }

      console.info(
        "[RewardFlow] Selected wallet provider connected on Sepolia (chain ID 11155111)."
      );
    } catch (error) {
      this.injectedProvider = null;
      this.provider = null;
      this.signer = null;
      this.taskManager = null;
      this.taskBadge = null;
      throw error;
    }
  }

  private requireConnected(): { provider: ethers.BrowserProvider; signer: ethers.JsonRpcSigner; manager: ethers.Contract } {
    if (!this.provider || !this.signer || !this.taskManager) {
      throw new Error("Wallet is not connected. Connect your wallet first.");
    }
    return { provider: this.provider, signer: this.signer, manager: this.taskManager };
  }

  private async validateDueDate(dueDate: number): Promise<void> {
    const { provider } = this.requireConnected();
    if (!Number.isSafeInteger(dueDate) || dueDate <= 0) {
      throw new Error("A valid Unix due-date timestamp is required.");
    }
    const latestBlock = await provider.getBlock("latest");
    const chainTimestamp = latestBlock?.timestamp ?? Math.floor(Date.now() / 1000);
    if (dueDate <= chainTimestamp + DEADLINE_BUFFER_SECONDS) {
      throw new Error(`Due date must be at least ${DEADLINE_BUFFER_SECONDS} seconds in the future.`);
    }
  }

  private parseReceiptEvent(receipt: ethers.TransactionReceipt, eventName: string): any | null {
    const { manager } = this.requireConnected();
    for (const log of receipt.logs) {
      try {
        const parsed = manager.interface.parseLog({ topics: [...log.topics], data: log.data });
        if (parsed?.name === eventName) return parsed;
      } catch {
        // Ignore logs emitted by other contracts (e.g. ERC-20 and TaskBadge).
      }
    }
    return null;
  }

  private getTaskIdFromReceipt(receipt: ethers.TransactionReceipt): string {
    const event = this.parseReceiptEvent(receipt, "TaskCreated");
    if (!event?.args?.[0]) {
      throw new Error("Task creation transaction succeeded, but the TaskCreated event was not found. Check the transaction before retrying.");
    }
    return event.args[0].toString();
  }

  private async getEscrowBreakdownFromReceipt(receipt: ethers.TransactionReceipt): Promise<EscrowBreakdown | null> {
    const event = this.parseReceiptEvent(receipt, "TaskRewardEscrowed");
    if (!event) return null;
    return {
      token: String(event.args[1]),
      grossAmount: event.args[2].toString(),
      workerAmount: event.args[3].toString(),
      platformFee: event.args[4].toString(),
      feeBps: event.args[5].toString(),
      feeRecipient: String(event.args[6]),
    };
  }

  async isConnected(): Promise<boolean> {
    if (!this.injectedProvider || !this.taskManager || !this.signer || !this.provider) return false;
    try {
      const chainId = String(await this.injectedProvider.request({ method: "eth_chainId" })).toLowerCase();
      if (chainId !== "0xaa36a7") return false;
      const accounts: string[] = await this.injectedProvider.request({ method: "eth_accounts" });
      const signerAddress = (await this.signer.getAddress()).toLowerCase();
      return accounts.some(account => account.toLowerCase() === signerAddress);
    } catch {
      return false;
    }
  }

  async getCurrentAddress(): Promise<string> {
    const { signer } = this.requireConnected();
    return ethers.getAddress(await signer.getAddress());
  }

  // ------------------------------------------------------------------
  // Create ETH-rewarded tasks. msg.value is deposited into contract escrow.
  // ------------------------------------------------------------------

  async createOpenTaskWithETH(title: string, description: string, dueDate: number, rewardAmount: string) {
    return this.createTaskWithETHInternal(title, description, ethers.ZeroAddress, dueDate, rewardAmount);
  }

  async createAssignedTaskWithETH(title: string, description: string, assignee: string, dueDate: number, rewardAmount: string) {
    let normalizedAssignee: string;
    try {
      normalizedAssignee = ethers.getAddress(assignee);
    } catch {
      throw new Error("Invalid assignee wallet address.");
    }
    if (normalizedAssignee === ethers.ZeroAddress) {
      throw new Error("Assignee cannot be the zero address. Use the open-task method instead.");
    }
    return this.createTaskWithETHInternal(title, description, normalizedAssignee, dueDate, rewardAmount);
  }

  // Backwards-compatible method used by existing Tasks.tsx.
  async createTaskWithETH(title: string, description: string, assignee: string, dueDate: number, rewardAmount: string) {
    if (!assignee || assignee === ethers.ZeroAddress) {
      return this.createOpenTaskWithETH(title, description, dueDate, rewardAmount);
    }
    return this.createAssignedTaskWithETH(title, description, assignee, dueDate, rewardAmount);
  }

  private async createTaskWithETHInternal(
    title: string,
    description: string,
    assignee: string,
    dueDate: number,
    rewardAmount: string
  ) {
    const { provider, signer, manager } = this.requireConnected();
    await this.validateDueDate(dueDate);
    if (!title.trim()) throw new Error("Task title is required.");

    let amount: bigint;
    try {
      amount = ethers.parseEther(rewardAmount.trim());
    } catch {
      throw new Error("Enter a valid ETH reward amount.");
    }
    if (amount <= 0n) throw new Error("ETH reward must be greater than zero.");

    const sender = await signer.getAddress();
    const balance = await provider.getBalance(sender);
    const estimatedGas = BigInt(await manager.createTaskWithETH.estimateGas(
      title.trim(), description ?? "", assignee, dueDate, { value: amount }
    ));
    const feeData = await provider.getFeeData();
    const gasPrice = BigInt(feeData.maxFeePerGas ?? feeData.gasPrice ?? 0n);
    const estimatedGasCost = gasPrice * estimatedGas;
    if (balance < amount + estimatedGasCost) {
      throw new Error(`Insufficient ETH. Reward: ${ethers.formatEther(amount)} ETH, available: ${ethers.formatEther(balance)} ETH, plus gas required.`);
    }

    const tx = await manager.createTaskWithETH(title.trim(), description ?? "", assignee, dueDate, { value: amount });
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error("ETH escrow transaction failed.");

    return {
      transactionHash: receipt.hash,
      taskId: this.getTaskIdFromReceipt(receipt),
      escrow: await this.getEscrowBreakdownFromReceipt(receipt),
      receipt,
    };
  }

  // ------------------------------------------------------------------
  // Create ERC-20 rewarded tasks. Approves and deposits tokens into escrow.
  // ------------------------------------------------------------------

  async createOpenTaskWithToken(title: string, description: string, rewardAmount: string, tokenAddress: string, dueDate: number) {
    return this.createTaskWithTokenInternal(title, description, ethers.ZeroAddress, rewardAmount, tokenAddress, dueDate);
  }

  async createAssignedTaskWithToken(title: string, description: string, assignee: string, rewardAmount: string, tokenAddress: string, dueDate: number) {
    let normalizedAssignee: string;
    try {
      normalizedAssignee = ethers.getAddress(assignee);
    } catch {
      throw new Error("Invalid assignee wallet address.");
    }
    if (normalizedAssignee === ethers.ZeroAddress) {
      throw new Error("Assignee cannot be the zero address. Use the open-task method instead.");
    }
    return this.createTaskWithTokenInternal(title, description, normalizedAssignee, rewardAmount, tokenAddress, dueDate);
  }

  // Backwards-compatible method used by existing Tasks.tsx.
  async createTaskWithToken(title: string, description: string, assignee: string, rewardAmount: string, tokenAddress: string, dueDate: number) {
    if (!assignee || assignee === ethers.ZeroAddress) {
      return this.createOpenTaskWithToken(title, description, rewardAmount, tokenAddress, dueDate);
    }
    return this.createAssignedTaskWithToken(title, description, assignee, rewardAmount, tokenAddress, dueDate);
  }

  private async createTaskWithTokenInternal(
    title: string,
    description: string,
    assignee: string,
    rewardAmount: string,
    tokenAddress: string,
    dueDate: number
  ) {
    const { provider, signer, manager } = this.requireConnected();
    await this.validateDueDate(dueDate);
    if (!title.trim()) throw new Error("Task title is required.");
    if (!ethers.isAddress(tokenAddress) || tokenAddress === ethers.ZeroAddress) {
      throw new Error("A valid ERC-20 token address is required.");
    }

    const normalizedTokenAddress = ethers.getAddress(tokenAddress);
    const code = await provider.getCode(normalizedTokenAddress);
    if (!code || code === "0x") throw new Error("No ERC-20 token contract exists at the supplied address.");

    const token = new ethers.Contract(normalizedTokenAddress, ERC20_ABI, signer);
    const decimalsValue = await token.decimals();
    const decimals = Number(decimalsValue);
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
      throw new Error(`Unsupported ERC-20 decimals value: ${decimalsValue.toString()}`);
    }

    let amount: bigint;
    try {
      amount = ethers.parseUnits(rewardAmount.trim(), decimals);
    } catch {
      throw new Error(`Enter a valid token reward amount (${decimals} decimal places supported).`);
    }
    if (amount <= 0n) throw new Error("Token reward must be greater than zero.");

    const owner = await signer.getAddress();
    const balance: bigint = await token.balanceOf(owner);
    if (balance < amount) {
      throw new Error(`Insufficient token balance. Required: ${rewardAmount} tokens.`);
    }

    // Approve only the required amount. Reset a smaller non-zero allowance first
    // for tokens that enforce the approve-to-zero pattern.
    const managerAddress = TASK_MANAGER_ADDRESS;
    if (!managerAddress || !ethers.isAddress(managerAddress)) {
      throw new Error("TaskManager contract address is not configured correctly.");
    }
    const currentAllowance: bigint = await token.allowance(owner, managerAddress);
    if (currentAllowance < amount) {
      if (currentAllowance > 0n) {
        const resetTx = await token.approve(managerAddress, 0n);
        const resetReceipt = await resetTx.wait();
        if (!resetReceipt || resetReceipt.status !== 1) throw new Error("Could not reset the previous token allowance.");
      }
      const approveTx = await token.approve(managerAddress, amount);
      const approveReceipt = await approveTx.wait();
      if (!approveReceipt || approveReceipt.status !== 1) throw new Error("Token approval failed.");
    }

    // The TaskManager transfers the approved tokens directly into escrow.
    const tx = await manager.createTaskWithToken(
      title.trim(),
      description ?? "",
      assignee,
      amount,
      normalizedTokenAddress,
      dueDate
    );
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error("Token escrow transaction failed.");

    return {
      transactionHash: receipt.hash,
      taskId: this.getTaskIdFromReceipt(receipt),
      escrow: await this.getEscrowBreakdownFromReceipt(receipt),
      receipt,
    };
  }

  // ------------------------------------------------------------------
  // Claim and complete. Completion triggers on-chain worker + treasury payouts.
  // ------------------------------------------------------------------

  async claimTask(taskId: number | string) {
    const { manager, signer, provider } = this.requireConnected();
    const task = await manager.getTask(taskId);
    const status = Number(task.status);
    if (status !== 0) throw new Error(`Task is ${TASK_STATUS[status] ?? "unknown"}; only open tasks can be claimed.`);
    const currentAddress = ethers.getAddress(await signer.getAddress());
    if (ethers.getAddress(task.creator) === currentAddress) throw new Error("You cannot claim your own task.");
    const block = await provider.getBlock("latest");
    const now = block?.timestamp ?? Math.floor(Date.now() / 1000);
    if (Number(task.dueDate) < now) throw new Error("Task deadline has passed.");

    const tx = await manager.claimTask(taskId);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error("Claim transaction failed.");
    return { transactionHash: receipt.hash, receipt };
  }

  async completeTask(taskId: number | string) {
    const { manager, signer, provider } = this.requireConnected();
    const task = await manager.getTask(taskId);
    const status = Number(task.status);
    if (status !== 1) throw new Error(`Task is ${TASK_STATUS[status] ?? "unknown"}; only assigned tasks can be completed.`);

    const currentAddress = ethers.getAddress(await signer.getAddress());
    const assignee = ethers.getAddress(task.assignee);
    if (assignee === ethers.ZeroAddress) throw new Error("This task has no assignee. Claim it before completing it.");
    if (assignee !== currentAddress) throw new Error(`Only the assigned worker can complete this task. Assignee: ${assignee}`);

    const block = await provider.getBlock("latest");
    const now = block?.timestamp ?? Math.floor(Date.now() / 1000);
    if (Number(task.dueDate) < now) throw new Error("Task deadline has passed.");
    if (task.rewardReleased) throw new Error("The escrow reward has already been released.");

    const tx = await manager.completeTask(taskId);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error("Task completion and escrow payout failed.");

    const completedEvent = this.parseReceiptEvent(receipt, "TaskCompleted");
    const distributedEvent = this.parseReceiptEvent(receipt, "RewardDistributed");
    const badgeTokenId = completedEvent?.args?.[3]?.toString() ?? null;

    return {
      transactionHash: receipt.hash,
      receipt,
      badgeTokenId,
      distribution: distributedEvent ? {
        taskId: distributedEvent.args[0].toString(),
        assignee: String(distributedEvent.args[1]),
        feeRecipient: String(distributedEvent.args[2]),
        token: String(distributedEvent.args[3]),
        grossAmount: distributedEvent.args[4].toString(),
        workerAmount: distributedEvent.args[5].toString(),
        platformFee: distributedEvent.args[6].toString(),
      } : null,
    };
  }

  // ------------------------------------------------------------------
  // Refund operations. cancelTask only works while Open; expired refund also
  // supports Assigned tasks after the deadline, as enforced by the contract.
  // ------------------------------------------------------------------

  async cancelTask(taskId: number | string) {
    const { manager, signer } = this.requireConnected();
    const task = await manager.getTask(taskId);
    if (ethers.getAddress(task.creator) !== ethers.getAddress(await signer.getAddress())) {
      throw new Error("Only the task creator can cancel this task.");
    }
    if (Number(task.status) !== 0) throw new Error("Only an open, unclaimed task can be cancelled. Use expired refund after the deadline for assigned tasks.");
    const tx = await manager.cancelTask(taskId);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error("Task cancellation/refund failed.");
    return { transactionHash: receipt.hash, receipt };
  }

  async refundExpiredTask(taskId: number | string) {
    const { manager, signer, provider } = this.requireConnected();
    const task = await manager.getTask(taskId);
    if (ethers.getAddress(task.creator) !== ethers.getAddress(await signer.getAddress())) {
      throw new Error("Only the task creator can reclaim this escrow.");
    }
    const status = Number(task.status);
    if (status !== 0 && status !== 1) throw new Error(`Cannot refund a task in ${TASK_STATUS[status] ?? "unknown"} status.`);
    const block = await provider.getBlock("latest");
    const now = block?.timestamp ?? Math.floor(Date.now() / 1000);
    if (now <= Number(task.dueDate)) throw new Error("The task deadline has not passed yet.");

    const tx = await manager.refundExpiredTask(taskId);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error("Expired escrow refund failed.");
    return { transactionHash: receipt.hash, receipt };
  }

  // ------------------------------------------------------------------
  // Read helpers
  // ------------------------------------------------------------------

  async getTask(taskId: number | string) {
    const { manager } = this.requireConnected();
    return manager.getTask(taskId);
  }

  async getAllOpenTasks() {
    const { manager } = this.requireConnected();
    return manager.getAllOpenTasks();
  }

  async getUserCreatedTasks(userAddress: string) {
    const { manager } = this.requireConnected();
    if (!ethers.isAddress(userAddress)) throw new Error("Invalid wallet address.");
    return manager.getUserCreatedTasks(ethers.getAddress(userAddress));
  }

  async getUserAssignedTasks(userAddress: string) {
    const { manager } = this.requireConnected();
    if (!ethers.isAddress(userAddress)) throw new Error("Invalid wallet address.");
    return manager.getUserAssignedTasks(ethers.getAddress(userAddress));
  }

  async getUserTasks(userAddress: string) {
    const [created, assigned] = await Promise.all([
      this.getUserCreatedTasks(userAddress),
      this.getUserAssignedTasks(userAddress),
    ]);
    const ids = [...created, ...assigned].map((id: bigint) => id.toString());
    return [...new Set(ids)].map((id) => BigInt(id));
  }

  async getPlatformFeeBps(): Promise<string> {
    const { manager } = this.requireConnected();
    return (await manager.platformFeeBps()).toString();
  }

  async getPlatformTreasury(): Promise<string> {
    const { manager } = this.requireConnected();
    return ethers.getAddress(await manager.platformTreasury());
  }

  async getTaskEscrowBreakdown(taskId: number | string) {
    const task = await this.getTask(taskId);
    return {
      grossAmount: task.rewardAmount.toString(),
      platformFee: task.platformFeeAmount.toString(),
      workerAmount: task.workerRewardAmount.toString(),
      feeBps: task.feeBps.toString(),
      feeRecipient: ethers.getAddress(task.feeRecipient),
      rewardToken: ethers.getAddress(task.rewardToken),
      rewardReleased: Boolean(task.rewardReleased),
    };
  }

  async setPlatformTreasury(newTreasury: string) {
    const { manager } = this.requireConnected();
    if (!ethers.isAddress(newTreasury) || newTreasury === ethers.ZeroAddress) throw new Error("Invalid treasury address.");
    const tx = await manager.setPlatformTreasury(ethers.getAddress(newTreasury));
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error("Treasury update failed.");
    return { transactionHash: receipt.hash, receipt };
  }

  async setPlatformFeeBps(newFeeBps: number) {
    const { manager } = this.requireConnected();
    if (!Number.isInteger(newFeeBps) || newFeeBps < 0 || newFeeBps > 1000) {
      throw new Error("Platform fee must be between 0 and 1000 basis points (0%–10%).");
    }
    const tx = await manager.setPlatformFeeBps(newFeeBps);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error("Platform fee update failed.");
    return { transactionHash: receipt.hash, receipt };
  }

  async getBadgeForTask(taskId: number | string) {
    if (!this.taskBadge) throw new Error("TaskBadge contract is not configured.");
    try {
      return await this.taskBadge.getBadgeForTask(taskId);
    } catch {
      return null;
    }
  }

  async hasBadgeForTask(taskId: number | string): Promise<boolean> {
    if (!this.taskBadge) return false;
    try {
      return Boolean(await this.taskBadge.hasBadgeForTask(taskId));
    } catch {
      return false;
    }
  }

  async getBalance(): Promise<string> {
    const { provider, signer } = this.requireConnected();
    return ethers.formatEther(await provider.getBalance(await signer.getAddress()));
  }

  async getTokenBalance(tokenAddress: string = REWARD_TOKEN_ADDRESS ?? ""): Promise<string> {
    const { signer, provider } = this.requireConnected();
    if (!tokenAddress || !ethers.isAddress(tokenAddress)) {
      throw new Error("A valid reward token address is not configured.");
    }
    const code = await provider.getCode(tokenAddress);
    if (!code || code === "0x") throw new Error("No token contract found at the configured address.");
    const token = new ethers.Contract(tokenAddress, ERC20_ABI, provider);
    const [balance, decimals] = await Promise.all([
      token.balanceOf(await signer.getAddress()),
      token.decimals(),
    ]);
    return ethers.formatUnits(balance, Number(decimals));
  }
}

export const contractService = new ContractService();
