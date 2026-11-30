import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox/network-helpers";

const DAY = 24 * 60 * 60;
const CLAIM_WINDOW = 14 * DAY;
const NATIVE = ethers.ZeroAddress;
const ref = ethers.id("chat:-100123:card:1");
const recipientRef = ethers.id("tg:rahul");

const KIND = { PAY: 0, TIP: 1, SPLIT: 2, REQUEST: 3, ESCROW: 4 };

async function deploy() {
  const [owner, signer, alice, bob, rahul, stranger] = await ethers.getSigners();
  const escrow = await ethers.deployContract("ClaimEscrow", [owner.address, signer.address, CLAIM_WINDOW]);
  const router = await ethers.deployContract("PayRouter", [await escrow.getAddress()]);
  await escrow.setRouter(await router.getAddress());

  const usdt = await ethers.deployContract("MockUSDT");
  const fee = await ethers.deployContract("FeeToken");
  await usdt.mint(alice.address, 1_000_000_000n); // 1000 USDT
  await fee.mint(alice.address, ethers.parseEther("1000"));

  await escrow.setTokenLimits(NATIVE, ethers.parseEther("100"), ethers.parseEther("500"));
  await escrow.setTokenLimits(await usdt.getAddress(), 100_000_000n, 150_000_000n); // 100 / 150 USDT
  await escrow.setTokenLimits(await fee.getAddress(), ethers.parseEther("100"), ethers.parseEther("500"));

  return { owner, signer, alice, bob, rahul, stranger, escrow, router, usdt, fee };
}

function payment(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    to: ethers.ZeroAddress,
    token: NATIVE,
    amount: 0n,
    ref,
    splitId: ethers.ZeroHash,
    kind: KIND.PAY,
    name: "alex.qie",
    memo: "dinner",
    ...overrides,
  };
}

async function signClaim(
  escrow: Awaited<ReturnType<typeof deploy>>["escrow"],
  signer: Awaited<ReturnType<typeof deploy>>["signer"],
  depositId: bigint,
  recipient: string,
  deadline: bigint,
) {
  const { chainId } = await ethers.provider.getNetwork();
  return signer.signTypedData(
    { name: "QIEPay ClaimEscrow", version: "1", chainId, verifyingContract: await escrow.getAddress() },
    { Claim: [
      { name: "depositId", type: "uint256" },
      { name: "recipient", type: "address" },
      { name: "deadline", type: "uint256" },
    ] },
    { depositId, recipient, deadline },
  );
}

describe("PayRouter.pay", () => {
  it("forwards native QIE and logs the payment", async () => {
    const { router, alice, bob } = await loadFixture(deploy);
    const amount = ethers.parseEther("10");
    const p = payment({ to: bob.address, amount });
    const tx = router.connect(alice).pay(p, { value: amount });
    await expect(tx)
      .to.emit(router, "PaymentRouted")
      .withArgs(ref, alice.address, bob.address, NATIVE, amount, KIND.PAY, ethers.ZeroHash, 0, "alex.qie", "dinner");
    await expect(tx).to.changeEtherBalances([alice, bob, router], [-amount, amount, 0]);
  });

  it("forwards ERC-20 and logs split id", async () => {
    const { router, alice, bob, usdt } = await loadFixture(deploy);
    const splitId = ethers.id("split:7");
    await usdt.connect(alice).approve(await router.getAddress(), 5_000_000n);
    const p = payment({ to: bob.address, token: await usdt.getAddress(), amount: 5_000_000n, kind: KIND.SPLIT, splitId });
    const tx = router.connect(alice).pay(p);
    await expect(tx)
      .to.emit(router, "PaymentRouted")
      .withArgs(ref, alice.address, bob.address, await usdt.getAddress(), 5_000_000n, KIND.SPLIT, splitId, 0, "alex.qie", "dinner");
    await expect(tx).to.changeTokenBalances(usdt, [alice, bob], [-5_000_000n, 5_000_000n]);
  });

  it("rejects bad input", async () => {
    const { router, alice, bob, usdt } = await loadFixture(deploy);
    const one = ethers.parseEther("1");
    await expect(router.connect(alice).pay(payment({ to: bob.address, amount: one }), { value: 1n }))
      .to.be.revertedWithCustomError(router, "BadValue");
    await expect(router.connect(alice).pay(payment({ to: bob.address, amount: 0n })))
      .to.be.revertedWithCustomError(router, "ZeroAmount");
    await expect(router.connect(alice).pay(payment({ amount: one }), { value: one }))
      .to.be.revertedWithCustomError(router, "ZeroAddress");
    await expect(router.connect(alice).pay(payment({ to: bob.address, amount: one, kind: KIND.ESCROW }), { value: one }))
      .to.be.revertedWithCustomError(router, "BadKind");
    await expect(router.connect(alice).pay(payment({ to: bob.address, amount: one, memo: "x".repeat(141) }), { value: one }))
      .to.be.revertedWithCustomError(router, "TooLong");
    await expect(
      router.connect(alice).pay(payment({ to: bob.address, token: await usdt.getAddress(), amount: 1n }), { value: 1n }),
    ).to.be.revertedWithCustomError(router, "BadValue");
  });

  it("reverts when the native recipient rejects funds", async () => {
    const { router, alice } = await loadFixture(deploy);
    const bad = await ethers.deployContract("RevertingReceiver");
    const one = ethers.parseEther("1");
    await expect(router.connect(alice).pay(payment({ to: await bad.getAddress(), amount: one }), { value: one }))
      .to.be.revertedWithCustomError(router, "NativeTransferFailed");
  });
});

describe("PayRouter.payToHandle + ClaimEscrow", () => {
  async function escrowNative(amount = ethers.parseEther("5")) {
    const f = await loadFixture(deploy);
    const hp = { token: NATIVE, amount, ref, recipientRef, handle: "@rahul", memo: "welcome" };
    await expect(f.router.connect(f.alice).payToHandle(hp, { value: amount }))
      .to.emit(f.router, "PaymentRouted")
      .withArgs(ref, f.alice.address, await f.escrow.getAddress(), NATIVE, amount, KIND.ESCROW, ethers.ZeroHash, 1, "@rahul", "welcome")
      .and.to.emit(f.escrow, "Deposited");
    return { ...f, amount, depositId: 1n };
  }

  it("records a deposit with a 14 day expiry", async () => {
    const { escrow, alice, amount } = await escrowNative();
    const d = await escrow.getDeposit(1);
    expect(d.sender).to.equal(alice.address);
    expect(d.amount).to.equal(amount);
    expect(d.status).to.equal(1n);
    expect(d.recipientRef).to.equal(recipientRef);
    expect(d.expiry).to.equal(BigInt(await time.latest()) + BigInt(CLAIM_WINDOW));
  });

  it("only the router can create deposits", async () => {
    const { escrow, alice } = await loadFixture(deploy);
    await expect(escrow.connect(alice).depositNative(alice.address, recipientRef, { value: 1n }))
      .to.be.revertedWithCustomError(escrow, "NotRouter");
  });

  it("releases funds with a valid bot signature, once", async () => {
    const { escrow, signer, rahul, stranger, amount, depositId } = await escrowNative();
    const deadline = BigInt(await time.latest()) + 600n;
    const sig = await signClaim(escrow, signer, depositId, rahul.address, deadline);
    // anyone can relay the claim; funds still go to rahul
    const tx = escrow.connect(stranger).claim(depositId, rahul.address, deadline, sig);
    await expect(tx)
      .to.emit(escrow, "Claimed").withArgs(depositId, rahul.address, NATIVE, amount);
    await expect(tx).to.changeEtherBalances([rahul, escrow], [amount, -amount]);
    await expect(escrow.claim(depositId, rahul.address, deadline, sig))
      .to.be.revertedWithCustomError(escrow, "NotOpen");
  });

  it("rejects signatures from others, for other recipients, or expired", async () => {
    const { escrow, signer, rahul, stranger, depositId } = await escrowNative();
    const deadline = BigInt(await time.latest()) + 600n;
    const forged = await signClaim(escrow, stranger, depositId, stranger.address, deadline);
    await expect(escrow.claim(depositId, stranger.address, deadline, forged))
      .to.be.revertedWithCustomError(escrow, "InvalidSignature");
    const good = await signClaim(escrow, signer, depositId, rahul.address, deadline);
    await expect(escrow.claim(depositId, stranger.address, deadline, good))
      .to.be.revertedWithCustomError(escrow, "InvalidSignature");
    await time.increase(601);
    await expect(escrow.claim(depositId, rahul.address, deadline, good))
      .to.be.revertedWithCustomError(escrow, "SignatureExpired");
  });

  it("lets the sender refund only after expiry, even when paused", async () => {
    const { escrow, owner, alice, stranger, amount, depositId } = await escrowNative();
    await expect(escrow.connect(alice).refund(depositId)).to.be.revertedWithCustomError(escrow, "NotExpired");
    await time.increase(CLAIM_WINDOW);
    await escrow.connect(owner).pause();
    await expect(escrow.connect(stranger).refund(depositId)).to.be.revertedWithCustomError(escrow, "NotSender");
    const tx = escrow.connect(alice).refund(depositId);
    await expect(tx)
      .to.emit(escrow, "Refunded").withArgs(depositId, alice.address, NATIVE, amount);
    await expect(tx).to.changeEtherBalances([alice, escrow], [amount, -amount]);
    await expect(escrow.connect(alice).refund(depositId)).to.be.revertedWithCustomError(escrow, "NotOpen");
  });

  it("cannot claim a refunded deposit, and claims are blocked while paused", async () => {
    const { escrow, owner, signer, alice, rahul, depositId } = await escrowNative();
    const deadline = BigInt(await time.latest()) + BigInt(CLAIM_WINDOW) + 600n;
    const sig = await signClaim(escrow, signer, depositId, rahul.address, deadline);
    await escrow.connect(owner).pause();
    await expect(escrow.claim(depositId, rahul.address, deadline, sig)).to.be.revertedWithCustomError(escrow, "EnforcedPause");
    await escrow.connect(owner).unpause();
    await time.increase(CLAIM_WINDOW);
    await escrow.connect(alice).refund(depositId);
    await expect(escrow.claim(depositId, rahul.address, deadline, sig)).to.be.revertedWithCustomError(escrow, "NotOpen");
  });

  it("enforces per-deposit caps and the token allowlist", async () => {
    const { router, escrow, alice, usdt } = await loadFixture(deploy);
    const tooMuch = ethers.parseEther("101");
    await expect(router.connect(alice).payToHandle(
      { token: NATIVE, amount: tooMuch, ref, recipientRef, handle: "@rahul", memo: "" }, { value: tooMuch },
    )).to.be.revertedWithCustomError(escrow, "AboveDepositCap");

    const other = await ethers.deployContract("MockUSDT");
    await other.mint(alice.address, 10n);
    await other.connect(alice).approve(await router.getAddress(), 10n);
    await expect(router.connect(alice).payToHandle(
      { token: await other.getAddress(), amount: 10n, ref, recipientRef, handle: "@rahul", memo: "" },
    )).to.be.revertedWithCustomError(escrow, "TokenNotAccepted");
    expect(await usdt.balanceOf(await escrow.getAddress())).to.equal(0n);
  });

  it("caps total claims per token per day (limits a leaked signer key)", async () => {
    const { router, escrow, signer, alice, rahul, usdt } = await loadFixture(deploy);
    const token = await usdt.getAddress();
    await usdt.connect(alice).approve(await router.getAddress(), 300_000_000n);
    for (let i = 0; i < 3; i++) {
      await router.connect(alice).payToHandle({ token, amount: 60_000_000n, ref, recipientRef, handle: "@rahul", memo: "" });
    }
    const deadline = BigInt(await time.latest()) + 3n * BigInt(DAY);
    for (const id of [1n, 2n]) {
      await escrow.claim(id, rahul.address, deadline, await signClaim(escrow, signer, id, rahul.address, deadline));
    }
    const sig3 = await signClaim(escrow, signer, 3n, rahul.address, deadline);
    await expect(escrow.claim(3n, rahul.address, deadline, sig3))
      .to.be.revertedWithCustomError(escrow, "DailyClaimLimitReached");
    await time.increase(DAY);
    await expect(escrow.claim(3n, rahul.address, deadline, sig3)).to.emit(escrow, "Claimed");
    expect(await usdt.balanceOf(rahul.address)).to.equal(180_000_000n);
  });

  it("records the amount actually received for fee-on-transfer tokens", async () => {
    const { router, escrow, alice, fee } = await loadFixture(deploy);
    const amount = ethers.parseEther("10");
    await fee.connect(alice).approve(await router.getAddress(), amount);
    await router.connect(alice).payToHandle({ token: await fee.getAddress(), amount, ref, recipientRef, handle: "@rahul", memo: "" });
    const d = await escrow.getDeposit(1);
    expect(d.amount).to.equal(ethers.parseEther("9.9"));
    expect(await fee.balanceOf(await escrow.getAddress())).to.equal(d.amount);
  });

  it("restricts admin functions to the owner and wires the router once", async () => {
    const { escrow, stranger, router } = await loadFixture(deploy);
    await expect(escrow.connect(stranger).setClaimSigner(stranger.address))
      .to.be.revertedWithCustomError(escrow, "OwnableUnauthorizedAccount");
    await expect(escrow.connect(stranger).setTokenLimits(NATIVE, 1, 1))
      .to.be.revertedWithCustomError(escrow, "OwnableUnauthorizedAccount");
    await expect(escrow.connect(stranger).pause()).to.be.revertedWithCustomError(escrow, "OwnableUnauthorizedAccount");
    await expect(escrow.setRouter(await router.getAddress())).to.be.revertedWithCustomError(escrow, "RouterAlreadySet");
  });

  it("a rotated signer invalidates old approvals", async () => {
    const { escrow, owner, signer, stranger, rahul, depositId } = await escrowNative();
    const deadline = BigInt(await time.latest()) + 600n;
    const sig = await signClaim(escrow, signer, depositId, rahul.address, deadline);
    await escrow.connect(owner).setClaimSigner(stranger.address);
    await expect(escrow.claim(depositId, rahul.address, deadline, sig)).to.be.revertedWithCustomError(escrow, "InvalidSignature");
  });
});
