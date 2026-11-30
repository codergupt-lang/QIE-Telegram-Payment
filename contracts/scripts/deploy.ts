import { ethers, network } from "hardhat";
import fs from "node:fs";
import path from "node:path";

/**
 * Deploys ClaimEscrow + PayRouter, wires them together and sets token limits.
 *
 * Env:
 *   CLAIM_SIGNER_ADDRESS   address of the bot key that signs claim approvals (required)
 *   ESCROW_OWNER_ADDRESS   owner of ClaimEscrow (defaults to deployer; use a multisig/cold wallet on mainnet)
 *   CLAIM_WINDOW_DAYS      default 14
 *   TOKEN_LIMITS           JSON: [{"token":"native"|"0x..","maxPerDeposit":"100","dailyClaimLimit":"1000","decimals":18}]
 */
async function main() {
  const [deployer] = await ethers.getSigners();
  const signer = process.env.CLAIM_SIGNER_ADDRESS;
  if (!signer) throw new Error("CLAIM_SIGNER_ADDRESS is required");
  const owner = process.env.ESCROW_OWNER_ADDRESS ?? deployer.address;
  const windowDays = Number(process.env.CLAIM_WINDOW_DAYS ?? 14);
  const limits: { token: string; maxPerDeposit: string; dailyClaimLimit: string; decimals: number }[] = JSON.parse(
    process.env.TOKEN_LIMITS ?? '[{"token":"native","maxPerDeposit":"100","dailyClaimLimit":"1000","decimals":18}]',
  );

  console.log(`Deploying to ${network.name} from ${deployer.address}`);
  const escrow = await ethers.deployContract("ClaimEscrow", [deployer.address, signer, windowDays * 24 * 60 * 60]);
  await escrow.waitForDeployment();
  const router = await ethers.deployContract("PayRouter", [await escrow.getAddress()]);
  await router.waitForDeployment();
  await (await escrow.setRouter(await router.getAddress())).wait();

  for (const l of limits) {
    const token = l.token === "native" ? ethers.ZeroAddress : l.token;
    await (
      await escrow.setTokenLimits(
        token,
        ethers.parseUnits(l.maxPerDeposit, l.decimals),
        ethers.parseUnits(l.dailyClaimLimit, l.decimals),
      )
    ).wait();
    console.log(`  limits ${l.token}: ${l.maxPerDeposit} per deposit, ${l.dailyClaimLimit} per day`);
  }

  if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
    // Ownable2Step: the new owner must call acceptOwnership().
    await (await escrow.transferOwnership(owner)).wait();
    console.log(`  ownership transfer started to ${owner} (must call acceptOwnership)`);
  }

  const out = {
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    payRouter: await router.getAddress(),
    claimEscrow: await escrow.getAddress(),
    deployedAt: new Date().toISOString(),
  };
  const file = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log(out);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
