/* YOALS Wallet Scan (window.YoalsWalletScan). Reads, for one wallet on Elysium mainnet, straight from the
 * chain's public RPC (no explorer, no indexer):
 *   · tokens(address)    → every ERC-20 it holds: each token that ever sent it a Transfer, with the
 *                          balance it holds right now
 *   · approvals(address) → every ERC-20 approval it ever gave, with the allowance that is still open now
 *   · spender(address)   → what is known about an approved address: contract or wallet, upgradeable or
 *                          not, and its name when it is a well-known Elysium contract
 * Elysium's RPC limits eth_getLogs by result count (10,000), not by block range, so a wallet's whole
 * history usually comes back in one request. Nothing is signed and nothing is sent: these are reads.
 * Revoking is a separate transaction the wallet owner sends from the page.
 */
(function (root) {
  "use strict";
  const { ethers } = root;

  const CHAIN = 99901;
  const EXPLORER = "https://elysium.kinetiq.xyz";
  const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
  const TRANSFER = ethers.id("Transfer(address,address,uint256)");
  const APPROVAL = ethers.id("Approval(address,address,uint256)");
  const SLOT_IMPL = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
  const SLOT_BEACON = "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50";
  const MAX_TOKENS = 400; // tokens read per wallet (airdrop spam can be huge)
  const UNLIMITED = 2n ** 255n; // the usual "max" approvals are 2^256-1; anything this large is effectively unlimited

  // Well-known spenders on Elysium (Kinetiq's contract list and Uniswap's Elysium deployment, checked on-chain).
  const KNOWN_SPENDERS = {
    "0x000000000022d473030f116ddee9f6b43ac78ba3": "Permit2 (Uniswap)",
    "0x1b341fdd55d56f8e08409a2c25ddfad93eb03c1a": "Uniswap Universal Router",
    "0xa13f7611115752deb2b13813bdde16a5073e4b45": "Uniswap Universal Router (2.1.2)",
    "0x2d01411773c8c24805306e89a41f7855c3c4fe65": "Uniswap SwapRouter02",
    "0xe783de89a7f0408687f051e3e6d0beb62719ebad": "Uniswap v2 Router",
    "0xf025e0fe9e331a0ef05c2ad3c4e9c64b625cda6f": "Uniswap v3 Positions",
    "0x1d1c51b9d07fd27d36412a2b66cc23d19eb3e518": "Uniswap v4 Positions",
    "0xe2e105d3f7209a9da11f83ccf3e7398a753823f1": "Uniswap v4 PoolManager",
    "0x61ebbc3a29f1970af2ce862ba9c5364832e14d17": "Elysium bridge (Gateway router)",
    "0x5dc84e4cb0f9082246e92a5585c5395592b1af1f": "Elysium bridge (ERC-20 gateway)",
    "0xb916e67307ad52955d37b6c123cf1a79c10855b6": "Elysium bridge (WHYPE gateway)",
    "0x38d3ef3a06d18fa3286fb5deafe611be725fcd15": "Montra launcher",
    "0x63f6a8a8d0257c0363251a50cde8a8b1046e4d19": "Ascend launcher",
    "0x9c73d179b2911e89a4edc47cfd78765990bc6761": "Eleos launcher",
    "0x5c54a7293d96b11a29a0256ee8dfdbc3059637da": "Eleos PoolManager",
  };

  const MC = new ethers.Interface(["function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[])"]);
  const ERC20 = new ethers.Interface([
    "function allowance(address owner, address spender) view returns (uint256)",
    "function balanceOf(address) view returns (uint256)",
    "function symbol() view returns (string)",
    "function name() view returns (string)",
    "function decimals() view returns (uint8)",
    "function approve(address spender, uint256 amount) returns (bool)",
  ]);

  const provider = () => root.YoalsRPC.provider(CHAIN);

  // Many view calls in batches through Multicall3. Each result is decoded, or null if that call failed.
  async function multi(p, calls, size = 200) {
    const out = [];
    for (let i = 0; i < calls.length; i += size) {
      const chunk = calls.slice(i, i + size);
      const data = MC.encodeFunctionData("aggregate3", [chunk.map((c) => ({ target: c.to, allowFailure: true, callData: ERC20.encodeFunctionData(c.fn, c.args || []) }))]);
      const res = MC.decodeFunctionResult("aggregate3", await p.call({ to: MULTICALL3, data }))[0];
      res.forEach((r, k) => {
        if (!r.success || r.returnData === "0x") return out.push(null);
        try { out.push(ERC20.decodeFunctionResult(chunk[k].fn, r.returnData)[0]); } catch (_) { out.push(null); }
      });
    }
    return out;
  }

  // Logs for one filter over the whole chain: one request, split only if the RPC refuses it as too large.
  async function allLogs(p, filter) {
    try {
      const logs = await p.getLogs({ ...filter, fromBlock: 0, toBlock: "latest" });
      return { logs, complete: true };
    } catch (_) {
      const logs = await root.YoalsRPC.getLogsAdaptive(p, filter, 0, await p.getBlockNumber(), 40);
      return { logs, complete: logs.complete !== false };
    }
  }

  /** Every ERC-20 the wallet holds, largest balance in dollars first (where a price is known). */
  async function tokens(address, opts = {}) {
    const p = provider();
    const { logs } = await allLogs(p, { topics: [TRANSFER, null, ethers.zeroPadValue(address, 32)] });
    // ERC-20 Transfer has 3 topics; ERC-721 has the token id as a 4th one.
    const seen = new Map(); // token -> last block it arrived in
    for (const l of logs) if (l.topics.length === 3) seen.set(l.address, Math.max(seen.get(l.address) || 0, l.blockNumber));
    const cands = [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([a]) => ethers.getAddress(a));
    const truncated = cands.length > MAX_TOKENS;
    const list = cands.slice(0, MAX_TOKENS);
    const res = await multi(p, list.flatMap((a) => [
      { to: a, fn: "balanceOf", args: [address] }, { to: a, fn: "symbol" }, { to: a, fn: "name" }, { to: a, fn: "decimals" },
    ]));
    const prices = opts.prices || {};
    const out = [];
    list.forEach((a, i) => {
      const bal = res[i * 4], dec = res[i * 4 + 3];
      if (bal == null || bal === 0n) return;
      const decimals = dec == null ? 18 : Number(dec);
      const amount = Number(ethers.formatUnits(bal, decimals));
      const px = prices[a.toLowerCase()];
      out.push({ address: a, name: res[i * 4 + 2] || "", symbol: res[i * 4 + 1] || "?", decimals, raw: bal, amount, usd: px != null ? amount * px : null, holders: 0, flagged: null });
    });
    out.sort((x, y) => (y.usd || 0) - (x.usd || 0));
    return { list: out, truncated };
  }

  /** Every token approval the wallet gave that is still open. */
  async function approvals(address, held = []) {
    const p = provider();
    const { logs, complete } = await allLogs(p, { topics: [APPROVAL, ethers.zeroPadValue(address, 32)] });
    const pairs = new Map(); // token:spender -> { token, spender, lastBlock, tx }
    for (const l of logs) {
      // ERC-20 Approval has 3 topics and the amount in data; ERC-721 has the token id as a 4th topic.
      if (l.topics.length !== 3 || !l.data || l.data.length !== 66) continue;
      const token = ethers.getAddress(l.address);
      const spender = ethers.getAddress(ethers.dataSlice(l.topics[2], 12));
      const key = token + ":" + spender;
      const prev = pairs.get(key);
      if (!prev || l.blockNumber >= prev.lastBlock) pairs.set(key, { token, spender, lastBlock: l.blockNumber, lastTime: null, tx: l.transactionHash });
    }
    const list = [...pairs.values()];
    if (!list.length) return { list: [], complete, scanned: logs.length, fromChain: true };

    // What is still approved right now, plus symbol, decimals and balance for tokens not already known.
    const known = new Map(held.map((t) => [t.address, t]));
    const tokensNeeded = [...new Set(list.map((x) => x.token))].filter((a) => !known.has(a));
    const [allow, meta] = await Promise.all([
      multi(p, list.map((x) => ({ to: x.token, fn: "allowance", args: [address, x.spender] }))),
      multi(p, tokensNeeded.flatMap((a) => [{ to: a, fn: "symbol" }, { to: a, fn: "decimals" }, { to: a, fn: "balanceOf", args: [address] }])),
    ]);
    tokensNeeded.forEach((a, i) => {
      const dec = meta[i * 3 + 1], bal = meta[i * 3 + 2];
      known.set(a, { address: a, symbol: meta[i * 3] || "?", decimals: dec == null ? 18 : Number(dec), raw: bal == null ? 0n : bal, usd: null });
    });

    const open = [];
    list.forEach((x, i) => {
      const a = allow[i];
      if (a == null || a === 0n) return; // revoked, used up, or the token does not answer
      const t = known.get(x.token);
      open.push({
        ...x,
        allowance: a,
        unlimited: a >= UNLIMITED || (t && t.raw > 0n && a >= t.raw * 10n ** 9n),
        symbol: t ? t.symbol : "?",
        decimals: t ? t.decimals : 18,
        balance: t ? t.raw : 0n,
        usd: t ? t.usd : null,
      });
    });
    // When each approval was given (block timestamps), for the newest 60 only, to keep it quick.
    const blocks = [...new Set(open.map((o) => o.lastBlock))].sort((a, b) => b - a).slice(0, 60);
    const times = new Map();
    await Promise.all(blocks.map(async (b) => { try { const blk = await p.getBlock(b); if (blk) times.set(b, blk.timestamp * 1000); } catch (_) {} }));
    for (const o of open) o.lastTime = times.get(o.lastBlock) || null;
    return { list: open, complete, scanned: logs.length, fromChain: true };
  }

  /** What is known about one address: contract or wallet, upgradeable, and its name if well known. */
  async function spender(address) {
    const p = provider();
    const name = KNOWN_SPENDERS[address.toLowerCase()] || null;
    try {
      const [code, impl, beacon] = await Promise.all([p.getCode(address), p.getStorage(address, SLOT_IMPL).catch(() => "0x"), p.getStorage(address, SLOT_BEACON).catch(() => "0x")]);
      const isContract = code !== "0x";
      const big = (v) => { try { return BigInt(v || "0x0") !== 0n; } catch (_) { return false; } };
      // Elysium's explorer has no public API, so source verification cannot be read here: null = unknown.
      return { isContract, verified: null, name, scam: false, proxy: isContract && (big(impl) || big(beacon)), known: !!name };
    } catch (_) {
      return { isContract: null, verified: null, name, scam: false, proxy: false, known: !!name };
    }
  }

  /** Calldata for approve(spender, 0): the revoke transaction the owner sends to the token. */
  const revokeData = (spenderAddr) => ERC20.encodeFunctionData("approve", [spenderAddr, 0n]);

  root.YoalsWalletScan = { tokens, approvals, spender, revokeData, UNLIMITED, EXPLORER, CHAIN };
})(typeof window !== "undefined" ? window : globalThis);
