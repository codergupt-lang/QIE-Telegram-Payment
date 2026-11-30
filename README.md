# QIEPay

Send crypto to anyone in a Telegram group by their **QIE ID** (`alex.qie`) or **@handle**, without leaving the chat and without the bot ever holding funds. If the person you're paying doesn't have a QIE ID yet, the payment becomes their reason to get one.

```
/pay alex.qie 10 QIE dinner      pay a QIE ID
/pay @rahul 5 USDT               pay an @handle (escrow if they haven't linked a QIE ID)
/tip 2                           reply to a message to tip its author
/split 1200 @a @b @c goa villa   split a bill; the card ticks people off as they pay
/request 50 USDT tickets         a card anyone in the group can pay
/link  /me  /stats  /help
```

## What makes it different: the trust layer

Every payment card shows the recipient's **verified status** (QIE Pass) and **QIE reputation score** before anyone signs. Payments to names with a low score or community flags get a warning, and the Mini App makes the payer confirm explicitly. A Telegram account can only be linked to a name after **signing with the wallet that owns it**, so nobody can claim to be `alex.qie` in a group without proof.

## How it works

```
 Telegram group ──/pay──▶ Bot (grammY) ──posts card──▶ Telegram group
                              │                              │ tap Pay
                              │                              ▼
                              │                   Mini App (Next.js + wagmi)
                              │                   looks up the name, shows trust,
                              │                   user signs in their own wallet
                              │                              │
                              ▼                              ▼
   Postgres ◀── Event listener ◀── PayRouter / ClaimEscrow on QIE mainnet
   (links, cards)  polls eth_getLogs, checks each event against its card,
                   edits the card to "Paid ✓"
```

### Smart contracts (`contracts/`)

- **PayRouter**: every payment goes through it. It forwards native QIE or ERC-20 tokens straight to the recipient in the same transaction and emits `PaymentRouted(ref, from, to, token, amount, kind, splitId, depositId, name, memo)`. `ref` ties the transaction to the Telegram card, so all volume can be checked on the explorer. It has no owner and never keeps a balance. Splits use `splitId`, so there's no third contract.
- **ClaimEscrow**: holds payments to @handles that haven't linked a QIE ID.
  - Releases a deposit only with an EIP-712 approval signed by the bot. The bot signs only after verifying the claimant's Telegram identity from the Mini App's signed `initData`, and only to a wallet that owns a QIE ID linked to that account.
  - The sender can always refund after 14 days. Refunds can't be paused.
  - Per-token **cap per deposit** and **daily claim limit**: if the bot's signing key leaked, losses are capped at one day's limit while the owner pauses claims and rotates the key.
  - The owner can't move deposited funds.
  - Anyone can submit a claim (funds still go to the signed recipient), so the bot **relays claims and new users need no gas**.

### Off-chain (`apps/`, `packages/`)

- `apps/server`: one Node service. It runs the grammY bot (long polling), the Mini App API, the event listener, and serves the Mini App.
  - Postgres keys links on Telegram's numeric user id, not the @handle, because handles change.
  - QIE's public RPCs don't support `eth_subscribe`, so the listener polls `eth_getLogs`. The Mini App also reports each tx hash, so cards update within seconds.
- `apps/miniapp`: Telegram Mini App (Next.js static export, viem/wagmi). Wallets connect through injected/EIP-6963 (QIE Wallet, MetaMask) or WalletConnect. An **Open in browser** fallback carries a short-lived session for wallets that live in a browser.
- `packages/shared`: chain and token config, command parser, EIP-712 types, Telegram `initData` verification, contract ABIs.

External services:
- QIE reputation API (`reputation.qie.digital`): trust score, tier, community-flag penalty, QIE Pass status.
- QIE's public domain API (`sdk-live.qie.digital`): `name.qie` ⇄ wallet lookups.

### Currencies (QIE mainnet, chain 1990)

| Symbol | Contract | Decimals |
|---|---|---|
| QIE | native coin | 18 |
| USDT | `0xCB7bBC584475dce754a918ccD92FF6E0211f3CEE` (bridged wUSDT.eth) | 6 |
| USDC | `0x0e93FAcc0a2cfD418403f3AD3EEfB5C8b2dfAec7` (bridged wUSDC.eth) | 6 |
| QUSDC | `0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5` | 6 |

## Live on QIE mainnet

| Contract | Address |
|---|---|
| PayRouter | [`0x329209F875F018Af6C23D96E1D04C2A4CB8a08fA`](https://mainnet.qie.digital/address/0x329209F875F018Af6C23D96E1D04C2A4CB8a08fA) |
| ClaimEscrow | [`0x540F5f6dA4feFE5473124dfbe44C67aD1D2bBC1C`](https://mainnet.qie.digital/address/0x540F5f6dA4feFE5473124dfbe44C67aD1D2bBC1C) |

Both are source-verified on the explorer. Deployed at block 12289582; details in `contracts/deployments/qieMainnet.json`. Escrow limits: QIE 500 per payment / 5,000 claimed per day; USDT, USDC and QUSDC 100 / 1,000.

## Deploying

### 1. Telegram

1. In @BotFather, create the bot (you already have its token).
2. Run `/setprivacy` → **Disable**, so the bot can learn which numeric user id belongs to which @handle in groups.
3. After step 3 below, run `/newapp` for the bot. Set the Web App URL to your Railway URL and pick a short name (e.g. `pay`); that's `MINIAPP_SHORT_NAME`. Group cards open the Mini App through `t.me/<bot>/<short name>`, because Telegram doesn't allow Mini App buttons in groups.

### 2. Keys

- **Deployer**: a temporary wallet with a little QIE. Deploying both contracts costs well under 0.01 QIE.
- **Claim signer / relayer**: a new, dedicated wallet. Its private key goes into Railway as `CLAIM_SIGNER_PRIVATE_KEY`. Keep about 1 QIE in it to pay gas for relayed claims (each costs under 0.0001 QIE).
- **Escrow owner**: your own wallet. It can pause claims, rotate the signer and change limits, but it can't touch funds.

### 3. Contracts on QIE mainnet

```bash
pnpm install
cd contracts
cp .env.example .env   # fill in DEPLOYER_PRIVATE_KEY, CLAIM_SIGNER_ADDRESS, ESCROW_OWNER_ADDRESS
pnpm build
npx hardhat run scripts/deploy.ts --network qieMainnet
```

The script prints the addresses and writes `contracts/deployments/qieMainnet.json`. Note the block number of the deployment for `START_BLOCK`. Then:

- Verify the contracts so judges can read the source on the explorer:
  ```bash
  npx hardhat verify --network qieMainnet <ClaimEscrow> <deployer address> <claim signer address> 1209600
  npx hardhat verify --network qieMainnet <PayRouter> <ClaimEscrow>
  ```
- From the escrow owner wallet, call `acceptOwnership()` on ClaimEscrow (explorer → Write contract).

### 4. Railway

1. New project → **Deploy from GitHub repo** → this repo. Railway uses `Dockerfile` and `railway.json` (one replica, because the bot uses long polling).
2. Add a **Postgres** database to the project. Its `DATABASE_URL` is shared with the service.
3. Generate a public domain for the service. That domain is `PUBLIC_URL`.
4. Set the variables below. Tables are created automatically on start.

| Variable | Value |
|---|---|
| `BOT_TOKEN` | from @BotFather |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `PUBLIC_URL` | `https://<your-service>.up.railway.app` |
| `MINIAPP_SHORT_NAME` | short name from `/newapp` |
| `CHAIN_ID` | `1990` |
| `PAY_ROUTER_ADDRESS`, `CLAIM_ESCROW_ADDRESS` | from the deploy |
| `START_BLOCK` | the deployment block |
| `CLAIM_SIGNER_PRIVATE_KEY` | the claim signer's private key |
| `REPUTATION_API_KEY` | QIE reputation API key |
| `WALLETCONNECT_PROJECT_ID` | from dashboard.reown.com |
| optional | `RPC_URL`, `LOW_TRUST_SCORE` (30), `CLAIM_WINDOW_DAYS` (14), `POLL_INTERVAL_MS` (4000), `ESCROW_TOKENS` (`QIE,USDT,USDC,QUSDC`) |

## Metrics

`/stats` in Telegram and `<PUBLIC_URL>/stats` show:
- linked QIE IDs, and how many joined by claiming a payment
- payment count, paying wallets and volume per token
- active groups
- escrow claim rate

Payment numbers come from contract events, so anyone can check them on [the explorer](https://mainnet.qie.digital).

## Development

Requires Node 22, pnpm 10 and Postgres.

```bash
pnpm install
pnpm --filter @qiepay/contracts test      # contract tests (Hardhat)
pnpm --filter @qiepay/shared test         # parser, initData, EIP-712
pnpm --filter @qiepay/server test         # end to end: local chain + Postgres + bot + listener
```

The server's end-to-end test starts its own Hardhat node and needs a Postgres database at `TEST_DATABASE_URL` (default `postgres://qiepay:qiepay@localhost/qiepay_test`). Its schema is reset on each run.

To run locally: start `npx hardhat node`, deploy with `--network localhost`, then build the Mini App and start the server with `CHAIN_ID=31337`, `RPC_URL=http://127.0.0.1:8545` and `BOT_ENABLED=false` to skip Telegram. See `apps/server/.env.example`.

## Notes and limits

- The QIE ID lookups use QIE's public domain API, which isn't formally documented. If it changes, `apps/server/src/identity.ts` is the only place to update.
- USDT and USDC on QIE are bridged tokens (wUSDT.eth, wUSDC.eth), not issued by Tether or Circle.
- Free QIE IDs are issued through the QIE Wallet app; dapps can't mint them. The claim flow sends new users there, then they link the ID.
- WalletConnect support in QIE Wallet isn't confirmed. MetaMask Mobile works with chain 1990 over WalletConnect; QIE Wallet users can use **Open in browser** / **Copy link** to open the page in QIE Wallet's browser.
