require('dotenv').config();
const hre = require('hardhat');
async function main() {
  const address = process.env.TASK_MANAGER_CONTRACT_ADDRESS || process.env.VITE_TASK_MANAGER_CONTRACT_ADDRESS;
  if (!address || !hre.ethers.isAddress(address)) throw new Error('Set the TaskManager address in root or backend .env.');
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId !== 11155111n) throw new Error(`Expected Sepolia 11155111, got ${network.chainId.toString()}.`);
  const code = await hre.ethers.provider.getCode(address);
  if (!code || code === '0x') throw new Error(`No contract deployed at ${address}.`);
  const artifact = await hre.artifacts.readArtifact('TaskManager');
  const contract = new hre.ethers.Contract(address, artifact.abi, hre.ethers.provider);
  const [owner, treasury, feeBps, totalTasks] = await Promise.all([
    contract.owner(), contract.platformTreasury(), contract.platformFeeBps(), contract.getTotalTasks(),
  ]);
  console.log('TaskManager deployment verified');
  console.log(JSON.stringify({chainId: network.chainId.toString(), address, owner, treasury,
    feeBps: feeBps.toString(), feePercent: `${Number(feeBps) / 100}%`, totalTasks: totalTasks.toString()}, null, 2));
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
