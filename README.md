# YOALS

**The safety layer for onchain agents on Elysium** (Kinetiq's Layer 2 for Hyperliquid).

Before an AI agent or a trader buys a token or sends money, YOALS checks the token and caps the spending.
Live at [yoalsagent.com](https://yoalsagent.com).

| Product | What it does | Status |
|---|---|---|
| **Check** | A 0–100 safety score for any token: a simulated buy, sell and transfer through the token's pool (including Montra, Ascend and Eleos launchpad hooks), owner powers, upgradeable code, holders, first-block bundles and launch snipers, and copies of USDC, WHYPE or HYPE | Live on mainnet |
| **Wallet Scan** | Every token in a wallet, checked, and every token approval that is still open, with a Revoke button | Live on mainnet |
| **Launches** | The newest launches on Montra, Ascend and Eleos, each with a quick check | Live on mainnet |
| **Swap** | Buy and sell through Uniswap v3 and v4 with HYPE or USDC, with a YOALS Check before every buy | Live on mainnet |
| **Guard** | A smart-contract wallet an agent can use but cannot empty: daily and per-trade limits, approved recipients and contracts only, withdrawals only to the owner | Live on mainnet |
| **API & MCP** | The same check for agents, over HTTP or MCP | Live |

**$YOALS** is the YOALS token on Elysium, launched on Montra. The only official contract address is the one on [yoalsagent.com/token](https://yoalsagent.com/token) (read from [`web/deployments/yoals-token.json`](web/deployments/yoals-token.json)). Until an address is shown there, any token calling itself $YOALS is not ours.

The contracts are not audited by an outside firm.

## Network

| | Mainnet | Testnet |
|---|---|---|
| Chain ID | 99901 | 99801 |
| RPC | `https://rpc.elysium.kinetiq.xyz` | `https://testnet-rpc.elysium.kinetiq.xyz` |
| Explorer | <https://elysium.kinetiq.xyz> | <https://elysium.kinetiq.xyz/testnet-explorer> |
| Gas | HYPE (wrapped: WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81`) | test HYPE |
| Dollar token | USDC `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` | |

Elysium's public RPC limits requests per second, so [`web/rpc.js`](web/rpc.js) paces calls and retries when it is rate-limited. Its `eth_getLogs` limit is a result count (10,000), not a block range, so a wallet's or a token's whole history usually comes back in one request.

## Check

Source: [`web/check.js`](web/check.js) and [`web/check-holders.js`](web/check-holders.js). Everything runs in the visitor's browser against the public RPC; nothing is signed or sent.

- Pools are found from `Initialize` events on Uniswap's v4 PoolManager (plain pools, and Montra and Ascend launches through their hooks) and Eleos's own v4-style PoolManager, and from Uniswap v3. Pool state is read with `extsload`.
- Buys and sells are simulated with `eth_call` and state overrides through the real pool and its hook, using the probe contracts in [`contracts/tools/`](contracts/tools) (never deployed). When a launchpad hook holds the liquidity itself as a bonding curve (Montra), `ProbeV4.roundTrip` buys and sells in one simulated call and reports the round-trip cost.

## Swap

[`web/swap.js`](web/swap.js) quotes Uniswap v3 and the token's Uniswap v4 pools (including Montra and Ascend launch pools) and builds the transactions the user signs. YOALS only routes the order: no fee, and funds never touch YOALS. Pools on Eleos's own PoolManager are not reachable through Uniswap's router.

## API & MCP for agents

Both run as Netlify Functions from this repository. Free to use, limited to 20 requests per minute per IP, results cached for 2 minutes.

| | Endpoint | Source |
|---|---|---|
| HTTP API | `GET https://yoalsagent.com/api/check?token=0x...&net=mainnet` | [`netlify/functions/check.js`](netlify/functions/check.js) |
| MCP server | `POST https://yoalsagent.com/mcp`, tool `yoals_check_token` with `{ "token": "0x...", "network": "mainnet" }` | [`netlify/functions/mcp.js`](netlify/functions/mcp.js) |
| Check engine (shared by both) | runs the same checks as the website | [`netlify/functions/lib/engine.js`](netlify/functions/lib/engine.js), [`web/check.js`](web/check.js) |
| Rate limit and cache | | [`netlify/functions/lib/limits.js`](netlify/functions/lib/limits.js) |
| Check counter for the Stats page | `GET https://yoalsagent.com/api/count` (totals only) | [`netlify/functions/count.js`](netlify/functions/count.js) |
| Share links and card images | `/s` and `/og` | [`netlify/functions/share.js`](netlify/functions/share.js), [`netlify/functions/og.js`](netlify/functions/og.js) |

Try it:

```bash
curl "https://yoalsagent.com/api/check?token=0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65&net=mainnet"
```

The response includes `score` (0–100), `verdict`, `safeToBuy`, `buyTaxPct`, `sellTaxPct`, `liquidityUsd`, `launchpad`, `copycat`, `upgradeable`, `owner` and `findings`. A ready-made agent skill is in [`web/skill.md`](web/skill.md).

## Contracts

| Contract | Source |
|---|---|
| YoalsGuardFactory (Guard wallets) | [`contracts/guard/YoalsGuardFactory.sol`](contracts/guard/YoalsGuardFactory.sol) |
| YoalsGuard (one per agent, made by the factory) | [`contracts/guard/YoalsGuard.sol`](contracts/guard/YoalsGuard.sol) |
| Probes for simulated trades (never deployed) | [`contracts/tools/`](contracts/tools) |

Deployed addresses are kept in [`web/deployments/`](web/deployments) and listed on [yoalsagent.com/contracts](https://yoalsagent.com/contracts).

The Guard factory on Elysium is [`0xd5697345Dc1da6A83042c3F9d7714E497E8fA5EA`](https://repo.sourcify.dev/99901/0xd5697345Dc1da6A83042c3F9d7714E497E8fA5EA), verified on Sourcify.

## Repository

| Folder | Contents |
|---|---|
| `contracts/` | Solidity contracts: Guard wallets and factory, and the probes used to simulate trades |
| `test/` | Hardhat tests, including fuzz tests for Guard |
| `web/` | The website (static HTML, CSS and JavaScript) |
| `netlify/functions/` | The Check API, the MCP server, and share-card images |
| `scripts/` | Build helpers and contract verification |

Deployment and keeper scripts are kept private because they handle wallet keys.

## Run it

```bash
npm install
npm test        # compile and run the contract tests
npm run web     # serve the website locally
```

## Security

Found a problem? Please do not open a public issue for anything that could put funds at risk. Report it privately from this repository's **Security** tab (**Report a vulnerability**). See [SECURITY.md](SECURITY.md).

## License

MIT, see [LICENSE](LICENSE).
