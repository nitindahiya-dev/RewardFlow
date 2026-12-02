import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { createPortal } from 'react-dom';
import { ethers } from 'ethers';
import {
  PageContainer,
  Card,
  Button,
  useToast,
} from '../components/common';
import { useAppSelector } from '../store/hooks';
import { contractService } from '../services/contractService';
import { API_ENDPOINTS } from '../config/api';

const TasksContainer = styled(PageContainer)`
  padding: ${({ theme }) => theme.spacing.md};

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    padding: ${({ theme }) => theme.spacing.xl};
  }
`;

const TasksHeader = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.md};
  margin-bottom: ${({ theme }) => theme.spacing.xl};

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    gap: 0;
  }
`;

const PageTitle = styled.h1`
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  background: ${({ theme }) => theme.gradients.primary};
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  margin: 0;

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    font-size: ${({ theme }) => theme.fontSize.xxl};
  }
`;

const InfoBanner = styled.div`
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%);
  border: 1px solid rgba(99, 102, 241, 0.2);
  border-radius: ${({ theme }) => theme.borderRadius.md};
  padding: ${({ theme }) => theme.spacing.md};
  margin-bottom: ${({ theme }) => theme.spacing.xl};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.md};

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    padding: ${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.lg};
  }
`;

const InfoText = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.text};
  font-size: ${({ theme }) => theme.fontSize.md};
`;

const TasksGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing.lg};
  margin-top: ${({ theme }) => theme.spacing.xl};

  @media (min-width: ${({ theme }) => theme.breakpoints.mobile}) {
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  }
`;

const TaskCard = styled(Card)`
  cursor: pointer;
  transition: all 0.3s ease;
  
  &:hover {
    transform: translateY(-4px);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 3px;
  }
`;

const TaskHeader = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.sm};
  margin-bottom: ${({ theme }) => theme.spacing.md};

  @media (min-width: ${({ theme }) => theme.breakpoints.mobile}) {
    flex-direction: row;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0;
  }
`;

const TaskTitle = styled.h3`
  font-size: ${({ theme }) => theme.fontSize.lg};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme }) => theme.colors.text};
  margin: 0;
  flex: 1;
`;

const RewardBadge = styled.div`
  background: ${({ theme }) => theme.gradients.primary};
  color: white;
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  white-space: nowrap;
  align-self: flex-start;

  @media (min-width: ${({ theme }) => theme.breakpoints.mobile}) {
    margin-left: ${({ theme }) => theme.spacing.md};
  }
`;

const TaskDescription = styled.p`
  color: ${({ theme }) => theme.colors.textLight};
  font-size: ${({ theme }) => theme.fontSize.md};
  margin: 0 0 ${({ theme }) => theme.spacing.md} 0;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;

const TaskMeta = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.sm};
  margin-bottom: ${({ theme }) => theme.spacing.md};
`;

const TaskMetaRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.colors.textLight};
`;

const TaskDate = styled.span`
  color: ${({ theme }) => theme.colors.textLight};
`;

const PriorityBadge = styled.span<{ priority: string }>`
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  text-transform: uppercase;
  ${({ priority, theme }) => {
    switch (priority) {
      case 'High':
        return `background: rgba(239, 68, 68, 0.2); color: ${theme.colors.danger};`;
      case 'Medium':
        return `background: rgba(251, 191, 36, 0.2); color: #f59e0b;`;
      case 'Low':
        return `background: rgba(34, 197, 94, 0.2); color: #10b981;`;
      default:
        return `background: rgba(99, 102, 241, 0.2); color: ${theme.colors.primary};`;
    }
  }}
`;

const CreatorInfo = styled.div`
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.colors.textLight};
  margin-bottom: ${({ theme }) => theme.spacing.md};
`;

const TaskActions = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.sm};
  margin-top: ${({ theme }) => theme.spacing.md};

  @media (min-width: ${({ theme }) => theme.breakpoints.mobile}) {
    flex-direction: row;
    gap: ${({ theme }) => theme.spacing.sm};
  }
`;

const ButtonGroup = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing.sm};
  flex-wrap: wrap;
`;

const EmptyState = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing.xxl} ${({ theme }) => theme.spacing.xl};
  color: ${({ theme }) => theme.colors.textLight};
`;

const EmptyStateTitle = styled.h2`
  font-size: ${({ theme }) => theme.fontSize.xl};
  margin-bottom: ${({ theme }) => theme.spacing.md};
  color: ${({ theme }) => theme.colors.text};
`;

const LoadingMessage = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing.xxl} ${({ theme }) => theme.spacing.xl};
  color: ${({ theme }) => theme.colors.textLight};
  font-size: ${({ theme }) => theme.fontSize.lg};
`;

const ErrorMessage = styled.div`
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.3);
  color: ${({ theme }) => theme.colors.danger};
  padding: ${({ theme }) => theme.spacing.md};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  margin-bottom: ${({ theme }) => theme.spacing.xl};
`;


const DetailsOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 2147482000;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: 24px;
  background: rgba(7, 4, 12, 0.78);
  backdrop-filter: blur(9px);
  -webkit-backdrop-filter: blur(9px);
  animation: taskDetailsFadeIn 160ms ease-out;

  @keyframes taskDetailsFadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  @media (max-width: 600px) {
    align-items: flex-end;
    padding: 10px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const DetailsDialog = styled.section`
  display: flex;
  flex-direction: column;
  width: min(100%, 720px);
  max-height: min(820px, calc(100dvh - 48px));
  min-height: 280px;
  overflow: hidden;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: 22px;
  background:
    radial-gradient(circle at 100% 0%, rgba(151, 64, 190, 0.16), transparent 38%),
    ${({ theme }) => theme.colors.surface};
  box-shadow: 0 30px 100px rgba(0, 0, 0, 0.62);
  animation: taskDetailsSlideUp 180ms ease-out;

  @keyframes taskDetailsSlideUp {
    from { opacity: 0; transform: translateY(12px) scale(0.99); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  @media (max-width: 600px) {
    max-height: calc(100dvh - 20px);
    min-height: 260px;
    border-radius: 19px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const DetailsHeader = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing.lg};
  padding: 24px 28px 20px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};
  background: rgba(18, 12, 25, 0.72);

  @media (max-width: 600px) {
    padding: 20px 18px 16px;
  }
`;

const DetailsHeaderContent = styled.div`
  min-width: 0;
`;

const DetailsEyebrow = styled.div`
  margin-bottom: 8px;
  color: ${({ theme }) => theme.colors.primary};
  font-size: 10px;
  font-weight: 750;
  text-transform: uppercase;
  letter-spacing: 0.12em;
`;

const DetailsTitle = styled.h2`
  margin: 0;
  color: ${({ theme }) => theme.colors.text};
  font-size: clamp(20px, 3vw, 26px);
  line-height: 1.25;
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  overflow-wrap: anywhere;
`;

const DetailsSubtitle = styled.p`
  margin: 7px 0 0;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 12px;
  line-height: 1.5;
`;

const CloseDetailsButton = styled.button`
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex: 0 0 36px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: 10px;
  background: ${({ theme }) => theme.colors.surfaceLight};
  color: ${({ theme }) => theme.colors.textSecondary};
  cursor: pointer;
  transition: all 140ms ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text};
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) => theme.colors.surfaceHover};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`;

const DetailsBody = styled.div`
  min-height: 0;
  overflow-y: auto;
  padding: 24px 28px;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: ${({ theme }) => theme.colors.primary} transparent;

  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-thumb {
    border-radius: 99px;
    background: ${({ theme }) => theme.colors.primary}99;
  }

  @media (max-width: 600px) {
    padding: 18px;
  }
`;

const DetailsHero = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(150px, 210px);
  gap: 14px;
  margin-bottom: 24px;

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
`;

const DetailsHighlight = styled.div`
  padding: 17px 18px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: 14px;
  background: ${({ theme }) => theme.colors.surfaceLight};
`;

const HighlightLabel = styled.div`
  margin-bottom: 7px;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.09em;
`;

const HighlightValue = styled.div`
  color: ${({ theme }) => theme.colors.text};
  font-size: 20px;
  line-height: 1.25;
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  overflow-wrap: anywhere;
`;

const HighlightCaption = styled.div`
  margin-top: 5px;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 11px;
  line-height: 1.4;
`;

const DetailsSection = styled.section`
  margin-top: 22px;
`;

const DetailsSectionTitle = styled.h3`
  margin: 0 0 12px;
  color: ${({ theme }) => theme.colors.text};
  font-size: 13px;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
`;

const FullDescription = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.textLight};
  font-size: 13px;
  line-height: 1.75;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`;

const DetailsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 440px) {
    grid-template-columns: 1fr;
  }
`;

const DetailItem = styled.div`
  min-width: 0;
  padding: 13px 14px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.025);
`;

const DetailLabel = styled.div`
  margin-bottom: 6px;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
`;

const DetailValue = styled.div`
  color: ${({ theme }) => theme.colors.text};
  font-size: 12px;
  line-height: 1.5;
  font-weight: 600;
  overflow-wrap: anywhere;
`;

const TagsList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const TagChip = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 6px 10px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: 999px;
  color: ${({ theme }) => theme.colors.textLight};
  background: ${({ theme }) => theme.colors.surfaceLight};
  font-size: 11px;
`;

const ChainInfo = styled.div`
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 14px 15px;
  border: 1px solid rgba(139, 92, 246, 0.28);
  border-radius: 12px;
  background: rgba(99, 102, 241, 0.07);
`;

const ChainInfoRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 14px;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 11px;

  strong {
    color: ${({ theme }) => theme.colors.text};
    font-weight: 600;
    text-align: right;
    overflow-wrap: anywhere;
  }
`;

const DetailsFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
  padding: 16px 28px 20px;
  border-top: 1px solid ${({ theme }) => theme.colors.border};
  background: rgba(18, 12, 25, 0.72);

  @media (max-width: 600px) {
    padding: 14px 18px max(16px, env(safe-area-inset-bottom));
  }

  @media (max-width: 420px) {
    display: grid;
    grid-template-columns: 1fr;
  }
`;

const DetailsFooterButton = styled(Button)`
  min-width: 130px;
`;

interface PublicTask {
  id: string;
  title: string;
  description: string;
  rewardAmount: number;
  rewardToken: string | null;
  hasWeb3Reward: boolean;
  blockchainTaskId?: string | null;
  dueDate: string | null;
  createdAt: string;
  completed: boolean;
  priority: string;
  tags: string[];
  creatorName: string;
  creatorId: string;
  // For regular tasks, this is the assigned RewardFlow user ID. For legacy
  // Web3 records it may be empty until the claim sync reaches the backend.
  // Optional fields are rendered only when the API provides them.
  transactionHash?: string | null;
  assignee?: string | null;
  attachments?: string[] | null;
}

export const PublicTasks = () => {
  const [tasks, setTasks] = useState<PublicTask[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [claimingTaskId, setClaimingTaskId] = useState<string | null>(null);
  const [claimStates, setClaimStates] = useState<Record<string, 'own' | 'open' | 'mine' | 'other'>>({});
  const [selectedTask, setSelectedTask] = useState<PublicTask | null>(null);
  
  const { isAuthenticated, user } = useAppSelector((state) => state.auth);
  const navigate = useNavigate();
  const { showToast } = useToast();

  // Determine who may act on a task. For non-Web3 tasks the backend's
  // creatorId/assignee fields are authoritative. For Web3 tasks, fall back to
  // the contract when the database claim sync has not populated assignee yet.
  const checkTaskClaimStatus = async (
    task: PublicTask
  ): Promise<'own' | 'open' | 'mine' | 'other'> => {
    if (isAuthenticated && user?.id && task.creatorId === user.id) {
      return 'own';
    }

    const walletAddress = (user as any)?.walletAddress as string | undefined;
    const assignedToCurrentUser = Boolean(
      user?.id && task.assignee && (
        task.assignee === user.id ||
        (walletAddress && ethers.isAddress(task.assignee) &&
          ethers.getAddress(task.assignee) === ethers.getAddress(walletAddress))
      )
    );

    if (assignedToCurrentUser) return 'mine';
    if (task.assignee) return 'other';

    if (!task.hasWeb3Reward || !task.blockchainTaskId) {
      return 'open';
    }

    // Visitors without a connected wallet can browse, but cannot determine
    // which account owns an existing on-chain assignment.
    if (!isAuthenticated || !walletAddress) return 'open';

    try {
      await contractService.connect(walletAddress);
      const blockchainTaskId = Number(task.blockchainTaskId);
      if (!Number.isSafeInteger(blockchainTaskId) || blockchainTaskId <= 0) return 'other';

      const blockchainTask = await contractService.getTask(blockchainTaskId);
      const status = Number(blockchainTask.status);
      const assignee = String(blockchainTask.assignee || ethers.ZeroAddress);

      if (status === 0 && assignee === ethers.ZeroAddress) return 'open';
      if (status === 1 && assignee !== ethers.ZeroAddress) {
        return ethers.getAddress(assignee) === ethers.getAddress(walletAddress) ? 'mine' : 'other';
      }
      return 'other';
    } catch (error) {
      console.warn('Could not check blockchain task status:', error);
      // Fail closed for an escrow task if its current claim status cannot be
      // verified. This prevents the UI from inviting duplicate claims.
      return 'other';
    }
  };

  const refreshTaskClaimStates = async (taskList: PublicTask[]) => {
    const next: Record<string, 'own' | 'open' | 'mine' | 'other'> = {};
    for (const task of taskList) {
      next[task.id] = await checkTaskClaimStatus(task);
    }
    setClaimStates(next);
  };

  const getTaskActionState = (task: PublicTask): 'own' | 'open' | 'mine' | 'other' | 'login' => {
    if (!isAuthenticated || !user?.id) return 'login';
    if (task.creatorId === user.id) return 'own';

    const walletAddress = (user as any)?.walletAddress as string | undefined;
    if (task.assignee) {
      if (task.assignee === user.id) return 'mine';
      if (walletAddress && ethers.isAddress(task.assignee) &&
          ethers.getAddress(task.assignee) === ethers.getAddress(walletAddress)) return 'mine';
      return 'other';
    }

    return claimStates[task.id] || (task.hasWeb3Reward ? 'other' : 'open');
  };

  // Fetch public tasks and check claim status
  useEffect(() => {
    const fetchPublicTasks = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const response = await fetch(API_ENDPOINTS.TASKS.PUBLIC);
        
        if (!response.ok) {
          throw new Error('Failed to fetch tasks');
        }
        
        const data = await response.json();
        setTasks(data);

        await refreshTaskClaimStates(data);
      } catch (err: any) {
        setError(err.message || 'Failed to load tasks');
        showToast('Failed to load tasks', 'error');
      } finally {
        setIsLoading(false);
      }
    };

    fetchPublicTasks();
  }, [showToast, user?.id, isAuthenticated, (user as any)?.walletAddress]);

  useEffect(() => {
    if (!selectedTask) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedTask(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedTask]);

  const formatDate = (dateString: string | null): string => {
    if (!dateString) return 'No due date';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatReward = (task: PublicTask): string => {
    if (task.hasWeb3Reward) {
      return task.rewardToken
        ? `${task.rewardAmount} ERC-20`
        : `${task.rewardAmount} ETH`;
    }
    if (task.rewardToken) {
      return `${task.rewardAmount} Tokens`;
    }
    return 'No reward';
  };

  const formatDateTime = (dateString: string | null): string => {
    if (!dateString) return 'Not available';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return 'Not available';
    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  // Public task details are viewable without logging in. Authentication is
  // required only when the user tries to claim or complete a task.
  const handleTaskClick = (task: PublicTask) => {
    setSelectedTask(task);
  };

  const handleClaimTask = async (task: PublicTask) => {
    if (!isAuthenticated) {
      showToast('Please login to claim tasks', 'info');
      navigate('/login', { state: { from: { pathname: '/tasks' } } });
      return;
    }

    if (!user?.id) {
      showToast('User information not available', 'error');
      return;
    }

    if (task.creatorId === user.id) {
      showToast('You created this task. Another user must claim it.', 'error');
      return;
    }

    const taskActionState = getTaskActionState(task);
    if (taskActionState === 'mine') {
      showToast('You have already claimed this task.', 'info');
      return;
    }
    if (taskActionState !== 'open') {
      showToast('This task is not available for claiming.', 'warning');
      return;
    }

    try {
      setClaimingTaskId(task.id);

      // Check if task has Web3 reward
      if (task.hasWeb3Reward) {
        // Validate blockchainTaskId
        if (!task.blockchainTaskId) {
          showToast('This task does not have a blockchain task ID. Cannot claim via blockchain.', 'error');
          return;
        }
        
        // Claim via smart contract
        try {
          await contractService.connect((user as any)?.walletAddress);
          
          const blockchainTaskId = typeof task.blockchainTaskId === 'string' 
            ? parseInt(task.blockchainTaskId) 
            : task.blockchainTaskId;
          
          if (isNaN(blockchainTaskId) || blockchainTaskId <= 0) {
            throw new Error(`Invalid blockchain task ID: ${task.blockchainTaskId}`);
          }
          
          // First, check task status to provide better feedback
          try {
            const taskDetails = await contractService.getTask(blockchainTaskId);
            // Convert BigInt status to number for comparison
            const status = Number(taskDetails.status);
            const statusNames = ['Open', 'Assigned', 'Completed', 'Cancelled'];
            
            // Task must be Open (status 0) to be claimable
            if (status !== 0) {
              const statusName = statusNames[status] || 'Unknown';
              showToast(`Cannot claim task: Status is ${statusName}. Only Open tasks can be claimed.`, 'error');
              return;
            }
            
            // Check if task already has an assignee
            const assignee = taskDetails.assignee;
            if (assignee && assignee !== ethers.ZeroAddress) {
              showToast(`Task is already assigned to ${assignee}. Cannot claim.`, 'error');
              return;
            }
            
            // Check if deadline has passed
            const currentTimestamp = Math.floor(Date.now() / 1000);
            const dueDate = Number(taskDetails.dueDate);
            if (dueDate && dueDate < currentTimestamp) {
              showToast(`Task deadline has passed. Cannot claim.`, 'error');
              return;
            }
          } catch (checkError: any) {
            console.warn('Could not check task status:', checkError);
            // Continue with claim attempt anyway - the contract will validate
          }
          
          const result = await contractService.claimTask(blockchainTaskId);
          
          showToast('Task claimed successfully on blockchain!', 'success');
          
          // Mark the task as assigned to the connected worker locally.
          setClaimStates((previous) => ({ ...previous, [task.id]: 'mine' }));
          
          // Also update backend
          const backendResponse = await fetch(API_ENDPOINTS.TASKS.CLAIM(task.id), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              userId: user.id,
              transactionHash: result.transactionHash,
            }),
          });

          if (!backendResponse.ok) {
            const contentType = backendResponse.headers.get('content-type');
            if (contentType && contentType.includes('application/json')) {
              const errorData = await backendResponse.json();
              throw new Error(errorData.error || 'Failed to update backend');
            } else {
              throw new Error('Failed to update backend');
            }
          }

          // Refresh tasks
          const response = await fetch(API_ENDPOINTS.TASKS.PUBLIC);
          if (response.ok) {
            const data = await response.json();
            setTasks(data);
            await refreshTaskClaimStates(data);
          }
        } catch (contractError: any) {
          console.error('Contract claim error:', contractError);
          showToast(`Failed to claim task: ${contractError.message}`, 'error');
        }
      } else {
        // Claim via API only
        const response = await fetch(API_ENDPOINTS.TASKS.CLAIM(task.id), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            userId: user.id,
          }),
        });

        if (!response.ok) {
          const contentType = response.headers.get('content-type');
          if (contentType && contentType.includes('application/json')) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Failed to claim task');
          } else {
            const text = await response.text();
            throw new Error(`Failed to claim task: ${response.status} ${response.statusText}`);
          }
        }

        await response.json();
        showToast('Task claimed successfully!', 'success');
        setClaimStates((previous) => ({ ...previous, [task.id]: 'mine' }));

        // Refresh tasks and assignment state.
        const response2 = await fetch(API_ENDPOINTS.TASKS.PUBLIC);
        if (response2.ok) {
          const data = await response2.json();
          setTasks(data);
          await refreshTaskClaimStates(data);
        }
      }
    } catch (err: any) {
      console.error('Claim task error:', err);
      showToast(err.message || 'Failed to claim task', 'error');
    } finally {
      setClaimingTaskId(null);
    }
  };

  const handleCompleteTask = async (task: PublicTask) => {
    if (!isAuthenticated) {
      showToast('Please login to complete tasks', 'info');
      navigate('/login', { state: { from: { pathname: '/tasks' } } });
      return;
    }

    if (!user?.id) {
      showToast('User information not available', 'error');
      return;
    }

    if (task.creatorId === user.id) {
      showToast('You created this task. Only another assigned worker can complete it.', 'error');
      return;
    }

    if (getTaskActionState(task) !== 'mine') {
      showToast('Only the user assigned to this task can complete it. Claim the task first.', 'error');
      return;
    }

    try {
      // Check if task has Web3 reward
      if (task.hasWeb3Reward && task.blockchainTaskId) {
        // Complete via smart contract
        try {
          await contractService.connect((user as any)?.walletAddress);
          
          const blockchainTaskId = typeof task.blockchainTaskId === 'string' 
            ? parseInt(task.blockchainTaskId) 
            : task.blockchainTaskId;
          
          if (isNaN(blockchainTaskId) || blockchainTaskId <= 0) {
            throw new Error(`Invalid blockchain task ID: ${task.blockchainTaskId}`);
          }
          
          // Get current user's wallet address
          const currentWalletAddress = await contractService.getCurrentAddress();
          
          // Fetch task from blockchain to verify assignee and status
          const blockchainTask = await contractService.getTask(blockchainTaskId);
          const blockchainAssignee = blockchainTask.assignee;
          // Convert BigInt status to number for comparison
          const blockchainStatus = Number(blockchainTask.status);
          
          // Check task status (0 = Open, 1 = Assigned, 2 = Completed, 3 = Cancelled)
          if (blockchainStatus === 0) {
            showToast('This task is open and has no assignee. Please claim it first before completing.', 'warning');
            return;
          }
          if (blockchainStatus === 2) {
            showToast('This task has already been completed on the blockchain.', 'info');
            return;
          }
          if (blockchainStatus === 3) {
            showToast('This task has been cancelled and cannot be completed.', 'error');
            return;
          }
          
          // Check if task has an assignee
          if (!blockchainAssignee || blockchainAssignee === ethers.ZeroAddress) {
            showToast('This task has no assignee on the blockchain. Please claim it first before completing.', 'warning');
            return;
          }
          
          // Normalize addresses for comparison (case-insensitive)
          const normalizedAssignee = ethers.getAddress(blockchainAssignee);
          const normalizedCurrentAddress = ethers.getAddress(currentWalletAddress);
          
          // Check if current user is the assignee
          if (normalizedAssignee.toLowerCase() !== normalizedCurrentAddress.toLowerCase()) {
            showToast(`Only the assignee can complete this task. Task assignee: ${normalizedAssignee}`, 'error');
            return;
          }
          
          const result = await contractService.completeTask(blockchainTaskId);
          
          let message = 'Task completed! Reward released!';
          if (result.badgeTokenId) {
            message += ` Badge minted! Token ID: ${result.badgeTokenId}`;
          }
          
          showToast(message, 'success');
          
          // Also update backend
          const backendResponse = await fetch(API_ENDPOINTS.TASKS.COMPLETE(task.id), {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              userId: user.id,
              transactionHash: result.receipt.hash,
              badgeTokenId: result.badgeTokenId,
            }),
          });

          if (!backendResponse.ok) {
            const contentType = backendResponse.headers.get('content-type');
            if (contentType && contentType.includes('application/json')) {
              const errorData = await backendResponse.json();
              throw new Error(errorData.error || 'Failed to update backend');
            } else {
              throw new Error('Failed to update backend');
            }
          }

          // Refresh tasks
          const response = await fetch(API_ENDPOINTS.TASKS.PUBLIC);
          if (response.ok) {
            const data = await response.json();
            setTasks(data);
            await refreshTaskClaimStates(data);
          }
        } catch (contractError: any) {
          console.error('Contract complete error:', contractError);
          showToast(`Failed to complete task: ${contractError.message}`, 'error');
        }
      } else {
        // Complete via API only
        const response = await fetch(API_ENDPOINTS.TASKS.COMPLETE(task.id), {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            userId: user.id,
          }),
        });

        if (!response.ok) {
          const contentType = response.headers.get('content-type');
          if (contentType && contentType.includes('application/json')) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Failed to complete task');
          } else {
            const text = await response.text();
            throw new Error(`Failed to complete task: ${response.status} ${response.statusText}`);
          }
        }

        await response.json();
        showToast('Task completed successfully!', 'success');
        
        // Refresh tasks and their claim states.
        const response2 = await fetch(API_ENDPOINTS.TASKS.PUBLIC);
        if (response2.ok) {
          const data = await response2.json();
          setTasks(data);
          await refreshTaskClaimStates(data);
        }
      }
    } catch (err: any) {
      console.error('Complete task error:', err);
      showToast(err.message || 'Failed to complete task', 'error');
    }
  };

  if (isLoading) {
    return (
      <TasksContainer>
        <LoadingMessage>Loading tasks...</LoadingMessage>
      </TasksContainer>
    );
  }

  if (error) {
    return (
      <TasksContainer>
        <ErrorMessage>{error}</ErrorMessage>
      </TasksContainer>
    );
  }

  return (
    <TasksContainer>
      <TasksHeader>
        <PageTitle>Available Tasks</PageTitle>
        {/* {isAuthenticated && (
          <Button onClick={() => navigate('/my-tasks')}>
            My Tasks
          </Button>
        )} */}
      </TasksHeader>

      {!isAuthenticated && (
        <InfoBanner>
          <InfoText>
            💡 Want to complete tasks and earn rewards? Login or Sign Up to get started!
          </InfoText>
          <ButtonGroup>
            <Button variant="outline" onClick={() => navigate('/login')}>
              Login
            </Button>
            <Button onClick={() => navigate('/signup')}>
              Sign Up
            </Button>
          </ButtonGroup>
        </InfoBanner>
      )}

      {tasks.length === 0 ? (
        <EmptyState>
          <EmptyStateTitle>No tasks available</EmptyStateTitle>
          <p>Check back later for new tasks!</p>
        </EmptyState>
      ) : (
        <TasksGrid>
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              onClick={() => handleTaskClick(task)}
              role="button"
              tabIndex={0}
              aria-label={`View details for ${task.title}`}
              onKeyDown={(event: React.KeyboardEvent) => {
                if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  handleTaskClick(task);
                }
              }}
            >
              <TaskHeader>
                <TaskTitle>{task.title}</TaskTitle>
                {task.hasWeb3Reward && task.rewardAmount > 0 && (
                  <RewardBadge>{formatReward(task)}</RewardBadge>
                )}
              </TaskHeader>
              
              <TaskDescription>{task.description}</TaskDescription>
              
              <TaskMeta>
                <TaskMetaRow>
                  <span>Due Date:</span>
                  <TaskDate>{formatDate(task.dueDate)}</TaskDate>
                </TaskMetaRow>
                <TaskMetaRow>
                  <span>Priority:</span>
                  <PriorityBadge priority={task.priority}>{task.priority}</PriorityBadge>
                </TaskMetaRow>
                <TaskMetaRow>
                  <span>Created by:</span>
                  <span>{task.creatorName}</span>
                </TaskMetaRow>
              </TaskMeta>

              <CreatorInfo>
                Created {new Date(task.createdAt).toLocaleDateString()}
              </CreatorInfo>

              <TaskActions onClick={(e) => e.stopPropagation()}>
                {getTaskActionState(task) === 'login' ? (
                  <Button
                    fullWidth
                    variant="primary"
                    onClick={() => {
                      showToast('Please login to claim tasks', 'info');
                      navigate('/login', { state: { from: { pathname: '/tasks' } } });
                    }}
                  >
                    Login to continue
                  </Button>
                ) : getTaskActionState(task) === 'own' ? (
                  <Button variant="outline" disabled>Your task</Button>
                ) : getTaskActionState(task) === 'mine' ? (
                  <Button
                    variant="secondary"
                    onClick={() => handleCompleteTask(task)}
                  >
                    Complete task
                  </Button>
                ) : getTaskActionState(task) === 'other' ? (
                  <Button variant="outline" disabled>Already assigned</Button>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => handleClaimTask(task)}
                    disabled={claimingTaskId === task.id}
                  >
                    {claimingTaskId === task.id ? 'Claiming...' : 'Claim task'}
                  </Button>
                )}
              </TaskActions>
            </TaskCard>
          ))}
        </TasksGrid>
      )}

      {selectedTask && createPortal(
        <DetailsOverlay
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedTask(null);
          }}
        >
          <DetailsDialog
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-details-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <DetailsHeader>
              <DetailsHeaderContent>
                <DetailsEyebrow>Task details</DetailsEyebrow>
                <DetailsTitle id="task-details-title">{selectedTask.title}</DetailsTitle>
                <DetailsSubtitle>
                  Task #{selectedTask.id} · Created by {selectedTask.creatorName || 'Anonymous'}
                </DetailsSubtitle>
              </DetailsHeaderContent>
              <CloseDetailsButton
                type="button"
                aria-label="Close task details"
                onClick={() => setSelectedTask(null)}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </CloseDetailsButton>
            </DetailsHeader>

            <DetailsBody>
              <DetailsHero>
                <DetailsHighlight>
                  <HighlightLabel>Reward</HighlightLabel>
                  <HighlightValue>{formatReward(selectedTask)}</HighlightValue>
                  <HighlightCaption>
                    {selectedTask.hasWeb3Reward
                      ? (selectedTask.rewardToken ? 'ERC-20 escrow reward' : 'Sepolia ETH escrow reward')
                      : selectedTask.rewardToken ? 'Platform token reward' : 'No crypto reward attached'}
                  </HighlightCaption>
                </DetailsHighlight>
                <DetailsHighlight>
                  <HighlightLabel>Deadline</HighlightLabel>
                  <HighlightValue>{selectedTask.dueDate ? formatDate(selectedTask.dueDate) : 'No deadline'}</HighlightValue>
                  <HighlightCaption>
                    {selectedTask.dueDate ? formatDateTime(selectedTask.dueDate) : 'No due date was provided'}
                  </HighlightCaption>
                </DetailsHighlight>
              </DetailsHero>

              <DetailsSection>
                <DetailsSectionTitle>Description</DetailsSectionTitle>
                <FullDescription>
                  {selectedTask.description?.trim() || 'No description was provided for this task.'}
                </FullDescription>
              </DetailsSection>

              <DetailsSection>
                <DetailsSectionTitle>Task information</DetailsSectionTitle>
                <DetailsGrid>
                  <DetailItem>
                    <DetailLabel>Priority</DetailLabel>
                    <DetailValue>
                      <PriorityBadge priority={selectedTask.priority || 'Medium'}>
                        {selectedTask.priority || 'Not specified'}
                      </PriorityBadge>
                    </DetailValue>
                  </DetailItem>
                  <DetailItem>
                    <DetailLabel>Status</DetailLabel>
                    <DetailValue>
                      {selectedTask.completed
                        ? 'Completed'
                        : getTaskActionState(selectedTask) === 'own'
                          ? 'Your task'
                          : getTaskActionState(selectedTask) === 'mine'
                            ? 'Assigned to you'
                            : getTaskActionState(selectedTask) === 'other'
                              ? 'Already assigned'
                              : 'Available'}
                    </DetailValue>
                  </DetailItem>
                  <DetailItem>
                    <DetailLabel>Created by</DetailLabel>
                    <DetailValue>{selectedTask.creatorName || 'Anonymous'}</DetailValue>
                  </DetailItem>
                  <DetailItem>
                    <DetailLabel>Created on</DetailLabel>
                    <DetailValue>{formatDateTime(selectedTask.createdAt)}</DetailValue>
                  </DetailItem>
                  <DetailItem>
                    <DetailLabel>Due date</DetailLabel>
                    <DetailValue>{selectedTask.dueDate ? formatDateTime(selectedTask.dueDate) : 'No deadline'}</DetailValue>
                  </DetailItem>
                  <DetailItem>
                    <DetailLabel>Reward type</DetailLabel>
                    <DetailValue>
                      {selectedTask.hasWeb3Reward
                        ? (selectedTask.rewardToken ? 'On-chain · ERC-20' : 'On-chain · ETH')
                        : selectedTask.rewardToken ? 'Platform token' : 'No crypto reward'}
                    </DetailValue>
                  </DetailItem>
                  <DetailItem>
                    <DetailLabel>Task ID</DetailLabel>
                    <DetailValue>{selectedTask.id}</DetailValue>
                  </DetailItem>
                  {selectedTask.blockchainTaskId && (
                    <DetailItem>
                      <DetailLabel>Blockchain task ID</DetailLabel>
                      <DetailValue>{selectedTask.blockchainTaskId}</DetailValue>
                    </DetailItem>
                  )}
                </DetailsGrid>
              </DetailsSection>

              {selectedTask.tags?.length > 0 && (
                <DetailsSection>
                  <DetailsSectionTitle>Tags</DetailsSectionTitle>
                  <TagsList>
                    {selectedTask.tags.map((tag, index) => (
                      <TagChip key={`${tag}-${index}`}>{tag}</TagChip>
                    ))}
                  </TagsList>
                </DetailsSection>
              )}

              {selectedTask.hasWeb3Reward && (
                <DetailsSection>
                  <DetailsSectionTitle>Blockchain reward details</DetailsSectionTitle>
                  <ChainInfo>
                    <ChainInfoRow>
                      <span>Network</span>
                      <strong>Sepolia testnet</strong>
                    </ChainInfoRow>
                    <ChainInfoRow>
                      <span>Reward asset</span>
                      <strong>{selectedTask.rewardToken ? 'ERC-20 token' : 'Native ETH'}</strong>
                    </ChainInfoRow>
                    {selectedTask.rewardToken && (
                      <ChainInfoRow>
                        <span>Token address</span>
                        <strong>{selectedTask.rewardToken}</strong>
                      </ChainInfoRow>
                    )}
                    <ChainInfoRow>
                      <span>Blockchain task ID</span>
                      <strong>{selectedTask.blockchainTaskId || 'Not available'}</strong>
                    </ChainInfoRow>
                    {selectedTask.transactionHash && (
                      <ChainInfoRow>
                        <span>Creation transaction</span>
                        <strong>{selectedTask.transactionHash}</strong>
                      </ChainInfoRow>
                    )}
                    <HighlightCaption>
                      The reward is managed by the RewardFlow escrow contract. Wallet transactions require an EVM wallet connected to Sepolia.
                    </HighlightCaption>
                  </ChainInfo>
                </DetailsSection>
              )}
            </DetailsBody>

            <DetailsFooter>
              {getTaskActionState(selectedTask) === 'login' ? (
                <DetailsFooterButton
                  onClick={() => {
                    setSelectedTask(null);
                    navigate('/login', { state: { from: { pathname: '/tasks' } } });
                  }}
                >
                  Login to claim
                </DetailsFooterButton>
              ) : getTaskActionState(selectedTask) === 'own' ? (
                <DetailsFooterButton variant="outline" disabled>Your task</DetailsFooterButton>
              ) : getTaskActionState(selectedTask) === 'mine' ? (
                <DetailsFooterButton
                  variant="secondary"
                  onClick={() => void handleCompleteTask(selectedTask)}
                >
                  Complete task
                </DetailsFooterButton>
              ) : getTaskActionState(selectedTask) === 'other' ? (
                <DetailsFooterButton variant="outline" disabled>Already assigned</DetailsFooterButton>
              ) : (
                <DetailsFooterButton
                  variant="outline"
                  onClick={() => void handleClaimTask(selectedTask)}
                  disabled={claimingTaskId === selectedTask.id}
                >
                  {claimingTaskId === selectedTask.id ? 'Claiming…' : 'Claim task'}
                </DetailsFooterButton>
              )}
            </DetailsFooter>
          </DetailsDialog>
        </DetailsOverlay>,
        document.body
      )}
    </TasksContainer>
  );
};
