import "@nomicfoundation/hardhat-toolbox";
import "dotenv/config";
import path from "node:path";
import { subtask } from "hardhat/config";
import { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } from "hardhat/builtin-tasks/task-names";
import type { HardhatUserConfig } from "hardhat/config";

const SOLC_VERSION = "0.8.28";

// Use the solc-js build from node_modules instead of downloading a native compiler,
// so compilation works offline and behind restrictive proxies.
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args: { solcVersion: string }, _hre, runSuper) => {
  if (args.solcVersion !== SOLC_VERSION) return runSuper();
  const compilerPath = path.join(__dirname, "node_modules", "solc", "soljson.js");
  return { compilerPath, isSolcJs: true, version: args.solcVersion, longVersion: "0.8.28+commit.7893614a" };
});

const accounts = process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [];

const config: HardhatUserConfig = {
  solidity: {
    version: SOLC_VERSION,
    settings: {
      optimizer: { enabled: true, runs: 500 },
      // Conservative target in case the chain does not support newer opcodes (PUSH0, MCOPY, TSTORE).
      evmVersion: "paris",
    },
  },
  networks: {
    qieMainnet: {
      url: process.env.QIE_RPC_URL ?? "https://rpc5mainnet.qie.digital",
      chainId: 1990,
      accounts,
    },
    qieTestnet: {
      url: process.env.QIE_TESTNET_RPC_URL ?? "https://rpc5testnet.qie.digital",
      chainId: 1983,
      accounts,
    },
  },
  // Contract verification on QIE's Blockscout explorers (no API key needed).
  etherscan: {
    apiKey: { qieMainnet: "blockscout", qieTestnet: "blockscout" },
    customChains: [
      {
        network: "qieMainnet",
        chainId: 1990,
        urls: { apiURL: "https://mainnet.qie.digital/api", browserURL: "https://mainnet.qie.digital" },
      },
      {
        network: "qieTestnet",
        chainId: 1983,
        urls: { apiURL: "https://testnet.qie.digital/api", browserURL: "https://testnet.qie.digital" },
      },
    ],
  },
  sourcify: { enabled: false },
};

export default config;
