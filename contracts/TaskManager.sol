// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface ITaskBadge {
    function mintBadge(address to, uint256 taskId, string memory badgeURI)
        external
        returns (uint256);
}

/**
 * @title TaskManager
 * @notice Task creation and on-chain escrow for ETH and ERC20 rewards.
 * @dev Reward funds remain in this contract until successful completion or
 *      an eligible refund. On completion, the worker receives the net reward
 *      and the configured treasury receives the platform fee.
 */
contract TaskManager is ReentrancyGuard, Ownable {
    using SafeERC20 for IERC20;

    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant MAX_PLATFORM_FEE_BPS = 1_000; // 10%
    uint256 public constant DEFAULT_PLATFORM_FEE_BPS = 500; // 5%

    uint256 private _taskIds;

    address public taskBadgeContract;
    address public platformTreasury;
    uint256 public platformFeeBps;

    enum TaskStatus {
        Open,
        Assigned,
        Completed,
        Cancelled
    }

    struct Task {
        uint256 id;
        string title;
        string description;
        address creator;
        address assignee;
        uint256 rewardAmount; // Gross amount deposited by the creator
        uint256 platformFeeAmount; // Fee locked when the task is created
        uint256 workerRewardAmount; // Net amount payable to the assignee
        uint256 feeBps; // Fee snapshot for this task
        address feeRecipient; // Treasury snapshot for this task
        TaskStatus status;
        uint256 createdAt;
        uint256 dueDate;
        address rewardToken; // address(0) means native ETH
        bool badgeMinted;
        bool rewardReleased;
    }

    mapping(uint256 => Task) public tasks;
    mapping(address => uint256[]) public userCreatedTasks;
    mapping(address => uint256[]) public userAssignedTasks;
    mapping(uint256 => bool) public taskExists;

    event TaskCreated(
        uint256 indexed taskId,
        address indexed creator,
        uint256 rewardAmount,
        bool isOpenForClaiming
    );

    event TaskRewardEscrowed(
        uint256 indexed taskId,
        address indexed token,
        uint256 grossAmount,
        uint256 workerAmount,
        uint256 platformFee,
        uint256 feeBps,
        address indexed feeRecipient
    );

    event TaskClaimed(uint256 indexed taskId, address indexed assignee);

    // Keep this event signature compatible with the existing frontend parser.
    event TaskCompleted(
        uint256 indexed taskId,
        address indexed assignee,
        uint256 rewardAmount,
        uint256 badgeTokenId
    );

    event RewardDistributed(
        uint256 indexed taskId,
        address indexed assignee,
        address indexed feeRecipient,
        address token,
        uint256 grossAmount,
        uint256 workerAmount,
        uint256 platformFee
    );

    event TaskCancelled(uint256 indexed taskId, address indexed creator);
    event TaskRefunded(uint256 indexed taskId, address indexed creator, uint256 amount);
    event PlatformTreasuryUpdated(address indexed oldTreasury, address indexed newTreasury);
    event PlatformFeeUpdated(uint256 oldFeeBps, uint256 newFeeBps);
    event BadgeMintFailed(uint256 indexed taskId, string reason);

    constructor() Ownable(msg.sender) {
        platformTreasury = msg.sender;
        platformFeeBps = DEFAULT_PLATFORM_FEE_BPS;
    }

    // ---------------------------------------------------------------------
    // Owner configuration
    // ---------------------------------------------------------------------

    function setTaskBadgeContract(address badgeAddress) external onlyOwner {
        require(badgeAddress != address(0), "Invalid badge address");
        taskBadgeContract = badgeAddress;
    }

    function setPlatformTreasury(address newTreasury) external onlyOwner {
        require(newTreasury != address(0), "Invalid treasury address");
        address oldTreasury = platformTreasury;
        platformTreasury = newTreasury;
        emit PlatformTreasuryUpdated(oldTreasury, newTreasury);
    }

    function setPlatformFeeBps(uint256 newFeeBps) external onlyOwner {
        require(newFeeBps <= MAX_PLATFORM_FEE_BPS, "Fee cannot exceed 10%");
        uint256 oldFeeBps = platformFeeBps;
        platformFeeBps = newFeeBps;
        emit PlatformFeeUpdated(oldFeeBps, newFeeBps);
    }

    // ---------------------------------------------------------------------
    // Task creation: funds are transferred into escrow immediately.
    // ---------------------------------------------------------------------

    function createTaskWithETH(
        string memory title,
        string memory description,
        address assignee, // address(0) for an open task
        uint256 dueDate
    ) external payable nonReentrant {
        require(msg.value > 0, "Reward must be greater than 0");
        _createTask(title, description, assignee, msg.value, address(0), dueDate);
    }

    function createTaskWithToken(
        string memory title,
        string memory description,
        address assignee,
        uint256 rewardAmount,
        address tokenAddress,
        uint256 dueDate
    ) external nonReentrant {
        require(rewardAmount > 0, "Reward must be greater than 0");
        require(tokenAddress != address(0), "Invalid token address");

        IERC20(tokenAddress).safeTransferFrom(msg.sender, address(this), rewardAmount);
        _createTask(title, description, assignee, rewardAmount, tokenAddress, dueDate);
    }

    function _createTask(
        string memory title,
        string memory description,
        address assignee,
        uint256 grossReward,
        address rewardToken,
        uint256 dueDate
    ) internal {
        require(bytes(title).length > 0, "Title is required");
        require(dueDate > block.timestamp, "Due date must be in the future");

        _taskIds++;
        uint256 taskId = _taskIds;
        uint256 feeSnapshot = platformFeeBps;
        uint256 feeAmount = (grossReward * feeSnapshot) / BPS_DENOMINATOR;
        uint256 workerAmount = grossReward - feeAmount;
        TaskStatus status = assignee == address(0) ? TaskStatus.Open : TaskStatus.Assigned;

        tasks[taskId] = Task({
            id: taskId,
            title: title,
            description: description,
            creator: msg.sender,
            assignee: assignee,
            rewardAmount: grossReward,
            platformFeeAmount: feeAmount,
            workerRewardAmount: workerAmount,
            feeBps: feeSnapshot,
            feeRecipient: platformTreasury,
            status: status,
            createdAt: block.timestamp,
            dueDate: dueDate,
            rewardToken: rewardToken,
            badgeMinted: false,
            rewardReleased: false
        });

        taskExists[taskId] = true;
        userCreatedTasks[msg.sender].push(taskId);

        if (assignee != address(0)) {
            userAssignedTasks[assignee].push(taskId);
        }

        emit TaskCreated(taskId, msg.sender, grossReward, assignee == address(0));
        emit TaskRewardEscrowed(
            taskId,
            rewardToken,
            grossReward,
            workerAmount,
            feeAmount,
            feeSnapshot,
            platformTreasury
        );
    }

    // ---------------------------------------------------------------------
    // Claiming and completion
    // ---------------------------------------------------------------------

    function claimTask(uint256 taskId) external nonReentrant {
        require(taskExists[taskId], "Task does not exist");
        Task storage task = tasks[taskId];
        require(task.status == TaskStatus.Open, "Task is not open for claiming");
        require(task.assignee == address(0), "Task already assigned");
        require(msg.sender != task.creator, "Creator cannot claim own task");
        require(block.timestamp <= task.dueDate, "Task deadline passed");

        task.assignee = msg.sender;
        task.status = TaskStatus.Assigned;
        userAssignedTasks[msg.sender].push(taskId);

        emit TaskClaimed(taskId, msg.sender);
    }

    function completeTask(uint256 taskId) external nonReentrant {
        require(taskExists[taskId], "Task does not exist");
        Task storage task = tasks[taskId];
        require(task.status == TaskStatus.Assigned, "Task not in assigned status");
        require(msg.sender == task.assignee, "Only assignee can complete");
        require(block.timestamp <= task.dueDate, "Task deadline passed");
        require(!task.rewardReleased, "Reward already released");

        // Effects first. If either payment fails, the whole transaction reverts.
        task.status = TaskStatus.Completed;
        task.rewardReleased = true;

        if (task.rewardToken == address(0)) {
            _sendETH(payable(task.assignee), task.workerRewardAmount);
            if (task.platformFeeAmount > 0) {
                _sendETH(payable(task.feeRecipient), task.platformFeeAmount);
            }
        } else {
            IERC20 token = IERC20(task.rewardToken);
            token.safeTransfer(task.assignee, task.workerRewardAmount);
            if (task.platformFeeAmount > 0) {
                token.safeTransfer(task.feeRecipient, task.platformFeeAmount);
            }
        }

        uint256 badgeTokenId = _tryMintBadge(taskId, task.assignee, task);

        emit RewardDistributed(
            taskId,
            task.assignee,
            task.feeRecipient,
            task.rewardToken,
            task.rewardAmount,
            task.workerRewardAmount,
            task.platformFeeAmount
        );
        emit TaskCompleted(taskId, task.assignee, task.rewardAmount, badgeTokenId);
    }

    function _sendETH(address payable recipient, uint256 amount) internal {
        (bool success, ) = recipient.call{value: amount}("");
        require(success, "ETH transfer failed");
    }

    function _tryMintBadge(
        uint256 taskId,
        address assignee,
        Task storage task
    ) internal returns (uint256 badgeTokenId) {
        if (taskBadgeContract == address(0) || task.badgeMinted) {
            return 0;
        }

        string memory badgeURI = string(
            abi.encodePacked("https://api.rewardflow.com/badges/", _toString(taskId))
        );

        try ITaskBadge(taskBadgeContract).mintBadge(assignee, taskId, badgeURI) returns (
            uint256 mintedTokenId
        ) {
            task.badgeMinted = true;
            return mintedTokenId;
        } catch Error(string memory reason) {
            emit BadgeMintFailed(taskId, reason);
            return 0;
        } catch {
            emit BadgeMintFailed(taskId, "Badge mint failed");
            return 0;
        }
    }

    // ---------------------------------------------------------------------
    // Cancellation and refunds
    // ---------------------------------------------------------------------

    // Creator can cancel only while the task is still open/unclaimed.
    function cancelTask(uint256 taskId) external nonReentrant {
        require(taskExists[taskId], "Task does not exist");
        Task storage task = tasks[taskId];
        require(msg.sender == task.creator, "Only creator can cancel");
        require(task.status == TaskStatus.Open, "Only open tasks can be cancelled");
        _refundTask(taskId, task);
    }

    // If the deadline passes without successful completion, creator can reclaim escrow.
    function refundExpiredTask(uint256 taskId) external nonReentrant {
        require(taskExists[taskId], "Task does not exist");
        Task storage task = tasks[taskId];
        require(msg.sender == task.creator, "Only creator can refund");
        require(
            task.status == TaskStatus.Open || task.status == TaskStatus.Assigned,
            "Task cannot be refunded"
        );
        require(block.timestamp > task.dueDate, "Task deadline has not passed");
        _refundTask(taskId, task);
    }

    function _refundTask(uint256 taskId, Task storage task) internal {
        require(!task.rewardReleased, "Reward already released");

        task.status = TaskStatus.Cancelled;
        task.rewardReleased = true;

        if (task.rewardToken == address(0)) {
            _sendETH(payable(task.creator), task.rewardAmount);
        } else {
            IERC20(task.rewardToken).safeTransfer(task.creator, task.rewardAmount);
        }

        emit TaskCancelled(taskId, task.creator);
        emit TaskRefunded(taskId, task.creator, task.rewardAmount);
    }

    // ---------------------------------------------------------------------
    // Read helpers (preserved for existing frontend integrations)
    // ---------------------------------------------------------------------

    function getAllOpenTasks() external view returns (Task[] memory) {
        uint256 count = 0;
        for (uint256 i = 1; i <= _taskIds; i++) {
            if (taskExists[i] && tasks[i].status == TaskStatus.Open) {
                count++;
            }
        }

        Task[] memory openTasks = new Task[](count);
        uint256 index = 0;
        for (uint256 i = 1; i <= _taskIds; i++) {
            if (taskExists[i] && tasks[i].status == TaskStatus.Open) {
                openTasks[index] = tasks[i];
                index++;
            }
        }
        return openTasks;
    }

    function getTask(uint256 taskId) external view returns (Task memory) {
        require(taskExists[taskId], "Task does not exist");
        return tasks[taskId];
    }

    function getUserCreatedTasks(address user) external view returns (uint256[] memory) {
        return userCreatedTasks[user];
    }

    function getUserAssignedTasks(address user) external view returns (uint256[] memory) {
        return userAssignedTasks[user];
    }

    function getTotalTasks() external view returns (uint256) {
        return _taskIds;
    }

    function _toString(uint256 value) internal pure returns (string memory) {
        if (value == 0) return "0";

        uint256 temp = value;
        uint256 digits;
        while (temp != 0) {
            digits++;
            temp /= 10;
        }

        bytes memory buffer = new bytes(digits);
        while (value != 0) {
            digits--;
            buffer[digits] = bytes1(uint8(48 + uint256(value % 10)));
            value /= 10;
        }
        return string(buffer);
    }
}
