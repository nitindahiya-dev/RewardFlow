const { ethers, network } = require("hardhat");
const assert = require("node:assert/strict");

const ZERO_ADDRESS = ethers.ZeroAddress;
const ONE_ETH = ethers.parseEther("1");
const NINETY_FIVE_PERCENT = ethers.parseEther("0.95");
const FIVE_PERCENT = ethers.parseEther("0.05");

async function expectRevert(action, expectedText) {
  let caught;

  try {
    const result = await action();
    if (result && typeof result.wait === "function") {
      await result.wait();
    }
  } catch (error) {
    caught = error;
  }

  assert.ok(caught, `Expected transaction to revert with: ${expectedText}`);
  const message = [caught.shortMessage, caught.reason, caught.message]
    .filter(Boolean)
    .join(" | ");
  assert.ok(
    message.includes(expectedText),
    `Expected revert containing "${expectedText}", got: ${message}`
  );
}

async function futureDeadline(seconds = 3600) {
  const block = await ethers.provider.getBlock("latest");
  return block.timestamp + seconds;
}

async function createOpenEthTask(manager, creator, amount = ONE_ETH) {
  const deadline = await futureDeadline();
  await manager.connect(creator).createTaskWithETH(
    "Test task",
    "Escrow integration test",
    ZERO_ADDRESS,
    deadline,
    { value: amount }
  );
  return deadline;
}

describe("TaskManager escrow", function () {
  let manager;
  let owner;
  let creator;
  let worker;
  let stranger;
  let treasury;

  beforeEach(async function () {
    [owner, creator, worker, stranger, treasury] = await ethers.getSigners();
    const TaskManager = await ethers.getContractFactory("TaskManager");
    manager = await TaskManager.deploy();
    await manager.waitForDeployment();
  });

  it("escrows ETH on creation and snapshots the default 5% fee", async function () {
    await createOpenEthTask(manager, creator);

    assert.equal(await ethers.provider.getBalance(manager.target), ONE_ETH);

    const task = await manager.tasks(1n);
    assert.equal(task.creator, creator.address);
    assert.equal(task.rewardAmount, ONE_ETH);
    assert.equal(task.platformFeeAmount, FIVE_PERCENT);
    assert.equal(task.workerRewardAmount, NINETY_FIVE_PERCENT);
    assert.equal(task.feeBps, 500n);
    assert.equal(task.feeRecipient, owner.address);
    assert.equal(task.status, 0n); // Open
    assert.equal(task.rewardReleased, false);
  });

  it("lets another user claim and pays 95% to the worker and 5% to the treasury", async function () {
    await createOpenEthTask(manager, creator);
    await manager.connect(worker).claimTask(1n);

    const taskAfterClaim = await manager.tasks(1n);
    assert.equal(taskAfterClaim.status, 1n); // Assigned
    assert.equal(taskAfterClaim.assignee, worker.address);

    const workerBefore = await ethers.provider.getBalance(worker.address);
    const treasuryBefore = await ethers.provider.getBalance(owner.address);

    const tx = await manager.connect(worker).completeTask(1n);
    const receipt = await tx.wait();
    const workerAfter = await ethers.provider.getBalance(worker.address);
    const treasuryAfter = await ethers.provider.getBalance(owner.address);
    const workerGasCost = receipt.gasUsed * receipt.gasPrice;

    assert.equal(workerAfter - workerBefore + workerGasCost, NINETY_FIVE_PERCENT);
    assert.equal(treasuryAfter - treasuryBefore, FIVE_PERCENT);
    assert.equal(await ethers.provider.getBalance(manager.target), 0n);

    const completedTask = await manager.tasks(1n);
    assert.equal(completedTask.status, 2n); // Completed
    assert.equal(completedTask.rewardReleased, true);
  });

  it("blocks the creator from claiming and blocks a non-assignee from completing", async function () {
    await createOpenEthTask(manager, creator);

    await expectRevert(
      () => manager.connect(creator).claimTask(1n),
      "Creator cannot claim own task"
    );

    await manager.connect(worker).claimTask(1n);

    await expectRevert(
      () => manager.connect(stranger).completeTask(1n),
      "Only assignee can complete"
    );

    const task = await manager.tasks(1n);
    assert.equal(task.status, 1n); // Still Assigned
    assert.equal(await ethers.provider.getBalance(manager.target), ONE_ETH);
  });

  it("refunds the full ETH reward when the creator cancels an open task", async function () {
    await createOpenEthTask(manager, creator);

    const creatorBefore = await ethers.provider.getBalance(creator.address);
    const tx = await manager.connect(creator).cancelTask(1n);
    const receipt = await tx.wait();
    const creatorAfter = await ethers.provider.getBalance(creator.address);
    const creatorGasCost = receipt.gasUsed * receipt.gasPrice;

    assert.equal(creatorAfter - creatorBefore + creatorGasCost, ONE_ETH);
    assert.equal(await ethers.provider.getBalance(manager.target), 0n);

    const task = await manager.tasks(1n);
    assert.equal(task.status, 3n); // Cancelled
    assert.equal(task.rewardReleased, true);
  });

  it("only allows an assigned task to be refunded by its creator after the deadline", async function () {
    const deadline = await futureDeadline(120);
    await manager.connect(creator).createTaskWithETH(
      "Assigned task",
      "Wait for expiry",
      worker.address,
      deadline,
      { value: ONE_ETH }
    );

    await expectRevert(
      () => manager.connect(creator).refundExpiredTask(1n),
      "Task deadline has not passed"
    );
    await expectRevert(
      () => manager.connect(stranger).refundExpiredTask(1n),
      "Only creator can refund"
    );
    await expectRevert(
      () => manager.connect(creator).cancelTask(1n),
      "Only open tasks can be cancelled"
    );

    await network.provider.send("evm_setNextBlockTimestamp", [deadline + 1]);
    await network.provider.send("evm_mine");

    const creatorBefore = await ethers.provider.getBalance(creator.address);
    const tx = await manager.connect(creator).refundExpiredTask(1n);
    const receipt = await tx.wait();
    const creatorAfter = await ethers.provider.getBalance(creator.address);
    const creatorGasCost = receipt.gasUsed * receipt.gasPrice;

    assert.equal(creatorAfter - creatorBefore + creatorGasCost, ONE_ETH);
    assert.equal(await ethers.provider.getBalance(manager.target), 0n);

    const task = await manager.tasks(1n);
    assert.equal(task.status, 3n); // Cancelled
    assert.equal(task.rewardReleased, true);
  });

  it("allows only the owner to configure fees and keeps each task's fee snapshot", async function () {
    await expectRevert(
      () => manager.connect(stranger).setPlatformFeeBps(100),
      "OwnableUnauthorizedAccount"
    );
    await expectRevert(
      () => manager.connect(owner).setPlatformFeeBps(1001),
      "Fee cannot exceed 10%"
    );

    await manager.connect(owner).setPlatformTreasury(treasury.address);
    await manager.connect(owner).setPlatformFeeBps(1000); // 10%
    await createOpenEthTask(manager, creator);

    // Later configuration changes must not alter an already-created task.
    await manager.connect(owner).setPlatformFeeBps(100);
    const task = await manager.tasks(1n);

    assert.equal(task.feeBps, 1000n);
    assert.equal(task.platformFeeAmount, ethers.parseEther("0.1"));
    assert.equal(task.workerRewardAmount, ethers.parseEther("0.9"));
    assert.equal(task.feeRecipient, treasury.address);
  });

  it("escrows and distributes ERC20 rewards using the same 95% / 5% split", async function () {
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const token = await MockERC20.deploy();
    await token.waitForDeployment();

    const tokenReward = ethers.parseUnits("1000", 18);
    const workerReward = ethers.parseUnits("950", 18);
    const fee = ethers.parseUnits("50", 18);

    await token.mint(creator.address, tokenReward);
    await token.connect(creator).approve(manager.target, tokenReward);

    await manager.connect(creator).createTaskWithToken(
      "Token task",
      "ERC20 escrow test",
      ZERO_ADDRESS,
      tokenReward,
      token.target,
      await futureDeadline()
    );

    assert.equal(await token.balanceOf(manager.target), tokenReward);
    await manager.connect(worker).claimTask(1n);
    await manager.connect(worker).completeTask(1n);

    assert.equal(await token.balanceOf(worker.address), workerReward);
    assert.equal(await token.balanceOf(owner.address), fee);
    assert.equal(await token.balanceOf(manager.target), 0n);

    const task = await manager.tasks(1n);
    assert.equal(task.status, 2n); // Completed
    assert.equal(task.rewardReleased, true);
  });

  it("refunds the full ERC20 reward on cancellation without charging a fee", async function () {
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const token = await MockERC20.deploy();
    await token.waitForDeployment();

    const tokenReward = ethers.parseUnits("1000", 18);
    await token.mint(creator.address, tokenReward);
    await token.connect(creator).approve(manager.target, tokenReward);

    await manager.connect(creator).createTaskWithToken(
      "Refund token task",
      "ERC20 refund test",
      ZERO_ADDRESS,
      tokenReward,
      token.target,
      await futureDeadline()
    );

    assert.equal(await token.balanceOf(manager.target), tokenReward);
    await manager.connect(creator).cancelTask(1n);

    assert.equal(await token.balanceOf(creator.address), tokenReward);
    assert.equal(await token.balanceOf(manager.target), 0n);
    assert.equal((await manager.tasks(1n)).status, 3n); // Cancelled
  });
});
