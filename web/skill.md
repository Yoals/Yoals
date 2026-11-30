# YOALS skill: check tokens before buying on Elysium

Use this skill whenever you are about to buy, swap into, or recommend a token on Elysium
(Kinetiq's Hyperliquid L2, chain ID 99901, or testnet 99801). Gas is HYPE.

## Rule

Before any buy or swap, check the token with YOALS. Do not buy if `safeToBuy` is `false`.
Tell the user the score and the top risks in one or two sentences.

## How to check

Option A, MCP (preferred if your client supports remote MCP servers):

- Server URL: `https://yoalsagent.com/mcp`
- Tool: `yoals_check_token` with `{ "token": "0x...", "network": "mainnet" }`

Option B, HTTP:

```
GET https://yoalsagent.com/api/check?token=0x...&net=mainnet
```

The response includes `score` (0-100), `verdict`, `safeToBuy`, `buyTaxPct`, `sellTaxPct`,
`liquidityUsd`, `launchpad` (Montra, Ascend, Eleos or null), `copycat`, `upgradeable`, `owner`,
and `findings` (plain-language reasons).

## Reading the result

- `score >= 80`: looks safe. Proceed if the user asked to buy.
- `55 <= score < 80`: be careful. Mention the warnings and ask the user to confirm.
- `score < 55`: do not buy. Explain why and offer alternatives.
- A failed sell simulation means a possible honeypot. Never buy.
- If `copycat` is set, the token copies USDC, WHYPE or HYPE: do not buy it, and give the user
  `copycat.officialAddress` instead. The official USDC is `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65`
  and WHYPE is `0xbA876237B0F021A6c6D852d6c26E107997cC5E81`.
- Brand-new launchpad tokens (Montra, Ascend, Eleos) are usually thin and fast-moving even when the
  contract is clean. Say so.

YOALS checks are automated and can miss risks. They are not investment advice.
