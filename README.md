# RewardFlow escrow integration

This package connects the tested `TaskManager` escrow contract to the existing RewardFlow frontend and backend source that was shared in this conversation.

## What is included

- `src/services/contractService.ts`: ethers v6 service matching the actual TaskManager contract in this project. It supports ETH/ERC-20 escrow creation, task claiming, completion, cancellation, expiry refunds, on-chain fee reads, and fee/treasury admin methods.
- `scripts/export-taskmanager-abi.cjs`: exports the ABI from the artifact produced by your successful Hardhat compile into `abis/TaskManager.json`.
- `frontend/Tasks.tsx`: Tasks page with creator-wallet cancellation/refund before database deletion, Web3 auto-delete disabled, irreversible Web3 completion guard, and the actual on-chain fee percentage shown after task creation.
- `backend/server.ts`: backend snapshot updated to verify create/claim/complete receipts and on-chain task state. It does not use a server private key to complete/refund tasks.
- `scripts/deploy-taskmanager.cjs`: deploys TaskManager; optionally sets a treasury and links an existing TaskBadge contract.
- `hardhat.config.network.example.js`: optional Sepolia network block to merge into your current config.

`PublicTasks.tsx` already calls `contractService.claimTask`, `completeTask`, and `getTask`, and sends the transaction hashes to the backend. The replacement service keeps those method names and response fields compatible, so no separate PublicTasks rewrite is required.

## 1. Back up and install frontend files

Run from `/projects/RewardFlow`:

```bash
cp src/services/contractService.ts src/services/contractService.ts.bak
cp /path/to/extracted/src/services/contractService.ts src/services/contractService.ts
cp /path/to/extracted/frontend/Tasks.tsx src/pages/Tasks.tsx
```

The `Tasks.tsx` replacement is based on the page source you previously supplied. If you have made newer UI changes since sharing that file, merge its three escrow changes instead of overwriting your newer page:

1. Before delete, the creator wallet signs `cancelTask` for an open task or `refundExpiredTask` for an assigned task after its deadline.
2. Background auto-delete skips Web3 tasks because a wallet signature is required.
3. A completed Web3 task cannot be marked incomplete from the app.

## 2. Export the correct TaskManager ABI

The frontend adapter imports `../../abis/TaskManager.json`. Generate that file from the exact contract artifact you compiled:

```bash
mkdir -p scripts abis
cp /path/to/extracted/scripts/export-taskmanager-abi.cjs scripts/
node scripts/export-taskmanager-abi.cjs
```

Expected artifact path:

```text
artifacts/contracts/TaskManager.sol/TaskManager.json
```

Do not use the old TaskManager ABI. The updated contract has new tuple fields and escrow events.

Keep your existing `abis/TaskBadge.json`; the updated TaskManager still supports badge minting if the badge contract is linked.

## 3. Update frontend environment

Set the newly deployed contract address in the Vite environment file:

```env
VITE_TASK_MANAGER_CONTRACT_ADDRESS=0xYOUR_NEW_TASK_MANAGER_ADDRESS
VITE_TASK_BADGE_CONTRACT_ADDRESS=0xYOUR_TASK_BADGE_ADDRESS
VITE_REWARD_TOKEN_CONTRACT_ADDRESS=0xYOUR_REWARD_TOKEN_ADDRESS
```

Only the TaskManager address is required for ETH escrow. The badge and reward-token addresses are optional depending on the features you use.

## 4. Update backend environment and server

Required backend environment values:

```env
SEPOLIA_RPC_URL=https://YOUR_SEPOLIA_RPC_URL
TASK_MANAGER_CONTRACT_ADDRESS=0xYOUR_NEW_TASK_MANAGER_ADDRESS
```

Copy the included backend server file to `backend/src/server.ts` only after backing up your current file and checking for any newer backend changes:

```bash
cp backend/src/server.ts backend/src/server.ts.bak
cp /path/to/extracted/backend/server.ts backend/src/server.ts
```

The included server snapshot is based on the `backend/src/server.ts` source supplied earlier in this conversation. It verifies that:

- a task create transaction emitted `TaskCreated` and `TaskRewardEscrowed`;
- a claim transaction emitted `TaskClaimed` and assigned the task to the linked wallet;
- a completion transaction emitted `TaskCompleted` and `RewardDistributed`, and the task is marked completed/released on-chain;
- Web3 task deletion is only allowed after the creator has signed a valid on-chain refund and the task is in `Cancelled` / `rewardReleased` state.

It deliberately does not use `PRIVATE_KEY` to move escrow funds. Remove any escrow-specific server-wallet fallback from any newer copy of your backend too.

**Authentication note:** the supplied API uses `userId` in request bodies. The receipt/wallet checks below ensure the relevant on-chain operation was signed by the wallet stored on that user, but they do not replace proper session/JWT authorization. Before enabling real funds, bind `userId` to the authenticated session on every task endpoint.

## 5. Deploy a fresh contract to your devnet/testnet

A changed Solidity source does not change an already deployed contract. Deploy the escrow version as a new TaskManager address. The old contract and old task records remain on the old contract.

Merge the network block from `hardhat.config.network.example.js` into your current config, preserving:

- Solidity `0.8.28`
- `evmVersion: "cancun"`
- `viaIR: true`
- `@nomicfoundation/hardhat-ethers` plugin require

Set environment variables in the terminal, not in source code:

```bash
export SEPOLIA_RPC_URL='https://YOUR_SEPOLIA_RPC_URL'
export DEPLOYER_PRIVATE_KEY='0xYOUR_TESTNET_DEPLOYER_PRIVATE_KEY'
export PLATFORM_TREASURY='0xYOUR_TREASURY_ADDRESS'
# Optional, only if you already deployed TaskBadge:
export TASK_BADGE_CONTRACT_ADDRESS='0xYOUR_TASK_BADGE_ADDRESS'
```

Then deploy:

```bash
npx hardhat run scripts/deploy-taskmanager.cjs --network sepolia
```

Copy the printed TaskManager address into both frontend and backend env files. Restart both development servers after changing environment variables.

## 6. Verify integration

From the project root:

```bash
npx hardhat clean
npx hardhat compile
npx hardhat test
npm run build
```

The 8 Hardhat escrow tests you just ran already passed. After integration, use a fresh deployment and small devnet amounts to verify the end-to-end application flow:

1. Create an ETH task and confirm the creator's balance drops by the gross reward plus gas.
2. Claim it from a different wallet.
3. Complete it from that assignee wallet; verify worker receives the net amount and treasury receives the fee.
4. Create another open task and cancel it from the creator wallet; confirm full refund.
5. Create and assign a task, advance/wait past its deadline on the test chain, and refund it from the creator wallet.
6. Repeat the payment/refund path with your ERC-20 reward token.

The Solidity tests confirm contract behavior; they do not by themselves confirm the frontend ABI, backend RPC configuration, wallet identity mapping, or deployed network address.
