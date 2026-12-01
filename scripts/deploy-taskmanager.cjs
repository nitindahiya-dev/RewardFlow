const hre = require('hardhat');

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) throw new Error('No deployer wallet configured. Set DEPLOYER_PRIVATE_KEY in your shell.');

  console.log('Deploying TaskManager with:', await deployer.getAddress());
  const factory = await hre.ethers.getContractFactory('TaskManager');
  const manager = await factory.deploy();
  await manager.waitForDeployment();
  const managerAddress = await manager.getAddress();
  console.log('TaskManager deployed:', managerAddress);

  const configuredTreasury = process.env.PLATFORM_TREASURY;
  if (configuredTreasury && hre.ethers.isAddress(configuredTreasury)) {
    const currentTreasury = await manager.platformTreasury();
    if (currentTreasury.toLowerCase() !== configuredTreasury.toLowerCase()) {
      const tx = await manager.setPlatformTreasury(configuredTreasury);
      await tx.wait();
      console.log('Platform treasury set:', configuredTreasury);
    }
  }

  const badgeAddress = process.env.TASK_BADGE_CONTRACT_ADDRESS;
  if (badgeAddress) {
    if (!hre.ethers.isAddress(badgeAddress)) throw new Error('TASK_BADGE_CONTRACT_ADDRESS is invalid.');
    const badge = new hre.ethers.Contract(
      badgeAddress,
      ['function setTaskManager(address taskManagerAddress) external'],
      deployer
    );
    const badgeTx = await badge.setTaskManager(managerAddress);
    await badgeTx.wait();
    const managerTx = await manager.setTaskBadgeContract(badgeAddress);
    await managerTx.wait();
    console.log('TaskBadge linked in both directions:', badgeAddress);
  }

  console.log('\nDeployment summary');
  console.log(JSON.stringify({
    network: (await hre.ethers.provider.getNetwork()).name,
    chainId: (await hre.ethers.provider.getNetwork()).chainId.toString(),
    deployer: await deployer.getAddress(),
    taskManager: managerAddress,
    platformTreasury: await manager.platformTreasury(),
    platformFeeBps: (await manager.platformFeeBps()).toString(),
    taskBadge: badgeAddress || null,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
