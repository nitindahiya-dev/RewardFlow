const fs = require('node:fs');
const path = require('node:path');

const artifactPath = path.resolve('artifacts/contracts/TaskManager.sol/TaskManager.json');
const outputPath = path.resolve('abis/TaskManager.json');

if (!fs.existsSync(artifactPath)) {
  console.error(`Hardhat artifact not found: ${artifactPath}`);
  console.error('Run npx hardhat compile from the project root first.');
  process.exit(1);
}

const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
if (!Array.isArray(artifact.abi)) {
  throw new Error('TaskManager artifact does not contain an ABI array.');
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(artifact.abi, null, 2)}\n`);
console.log(`Exported TaskManager ABI to ${outputPath}`);
