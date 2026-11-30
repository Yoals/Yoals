/* YOALS Swap engine (window.YoalsSwap): quotes and builds swaps that run on Uniswap v3 and v4 on
 * Elysium. YOALS only routes the order: liquidity comes from Uniswap pools (including launchpad pools
 * that Montra and Ascend open on Uniswap's v4 PoolManager), the user signs every transaction in their
 * own wallet, and YOALS never holds funds or charges a fee.
 *
 * Contract addresses are Uniswap's Elysium (99901) deployment, as added to Uniswap's SDK
 * (github.com/Uniswap/sdks pull request 782), each checked to have code on chain 99901.
 * Pools on Eleos's own PoolManager cannot be reached through Uniswap's router; trade those on Eleos.
 */
(function (root) {
  "use strict";
  const { ethers } = root;

  const A = {
    WHYPE: "0xbA876237B0F021A6c6D852d6c26E107997cC5E81",
    USDC: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65",
    v3Factory: "0x1707327F626496A7b5b3872e7E4d2879Df7d7a9f",
    v3Quoter: "0x204FAca1764B154221e35c0d20aBb3c525710498", // QuoterV2
    swapRouter02: "0x2d01411773c8C24805306E89A41F7855C3c4Fe65",
    universalRouter: "0x1B341FDD55d56F8E08409A2C25DDFad93Eb03C1a", // 2.2.0
    v4Quoter: "0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5",
    poolManager: "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1",
    permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
  };
  const HYPE = ethers.ZeroAddress; // native HYPE, Elysium's gas token
  const FEES = [100, 500, 3000, 10000];
  // Launchpad hooks on Uniswap's v4 PoolManager (labels only).
  const PADS = { "0x6b1216a40b65c83e9c9e18a562c446697b8cf8ec": "Montra", "0xe0def4221b9840a610d4e7d55812a79a6431a8ec": "Ascend" };

  const I = {
    v3Quoter: new ethers.Interface(["function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160,uint32,uint256)"]),
    router02: new ethers.Interface([
      "function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) payable returns (uint256)",
      "function unwrapWETH9(uint256 amountMinimum,address recipient) payable",
      "function multicall(uint256 deadline,bytes[] data) payable returns (bytes[])",
    ]),
    v4Quoter: new ethers.Interface(["function quoteExactInputSingle(((address,address,uint24,int24,address) poolKey,bool zeroForOne,uint128 exactAmount,bytes hookData)) returns (uint256 amountOut,uint256 gasEstimate)"]),
    init: new ethers.Interface(["event Initialize(bytes32 indexed id, address indexed currency0, address indexed currency1, uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick)"]),
    ur: new ethers.Interface(["function execute(bytes commands,bytes[] inputs,uint256 deadline) payable"]),
    erc20: new ethers.Interface([
      "function allowance(address,address) view returns (uint256)",
      "function approve(address,uint256) returns (bool)",
      "function balanceOf(address) view returns (uint256)",
      "function decimals() view returns (uint8)",
      "function symbol() view returns (string)",
    ]),
    permit2: new ethers.Interface([
      "function allowance(address user,address token,address spender) view returns (uint160 amount,uint48 expiration,uint48 nonce)",
      "function approve(address token,address spender,uint160 amount,uint48 expiration)",
    ]),
  };
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const lc = (a) => String(a).toLowerCase();

  async function call(p, to, iface, fn, args) {
    const data = iface.encodeFunctionData(fn, args);
    const r = await p.call({ to, data });
    return iface.decodeFunctionResult(fn, r);
  }

  // Every Uniswap v4 pool the token is in, from the PoolManager's Initialize events. On Elysium the RPC
  // limits logs by result count, not block range, so one request per side covers the whole chain.
  const poolCache = {};
  async function v4Pools(p, token) {
    if (poolCache[lc(token)]) return poolCache[lc(token)];
    const topic = I.init.getEvent("Initialize").topicHash, t = ethers.zeroPadValue(token, 32);
    const get = (topics) => p.getLogs({ address: A.poolManager, topics, fromBlock: 0, toBlock: "latest" }).catch(() => []);
    const logs = [...(await get([topic, null, t])), ...(await get([topic, null, null, t]))];
    const pools = logs.map((l) => { const a = I.init.parseLog(l).args; return { key: [a.currency0, a.currency1, Number(a.fee), Number(a.tickSpacing), a.hooks], block: l.blockNumber }; });
    pools.sort((a, b) => b.block - a.block);
    return (poolCache[lc(token)] = pools);
  }

  /**
   * Best route for selling `amountIn` of `tokenIn` for `tokenOut` (HYPE is address(0)).
   * One side must be HYPE or USDC. Tries Uniswap v3 (all fee tiers) and the token's v4 pools.
   */
  async function quote(p, tokenIn, tokenOut, amountIn) {
    const routes = [];
    // ---- v3: HYPE is traded as WHYPE
    const v3In = tokenIn === HYPE ? A.WHYPE : tokenIn;
    const v3Out = tokenOut === HYPE ? A.WHYPE : tokenOut;
    for (const fee of FEES) {
      try {
        const [out] = await call(p, A.v3Quoter, I.v3Quoter, "quoteExactInputSingle", [[v3In, v3Out, amountIn, fee, 0]]);
        if (out > 0n) routes.push({ venue: "v3", fee, amountOut: out, label: `Uniswap v3 · ${fee / 10000}% pool` });
      } catch (_) {}
    }
    // ---- v4: the token's own pools paired with the quote side (HYPE, or WHYPE/USDC)
    const token = [tokenIn, tokenOut].find((t) => t !== HYPE && lc(t) !== lc(A.USDC) && lc(t) !== lc(A.WHYPE)) || tokenOut;
    const quoteSide = token === tokenIn ? tokenOut : tokenIn; // HYPE or USDC
    const pools = await v4Pools(p, token);
    // Hookless and launchpad pools first, then the newest; at most 12 quotes (each counts against the RPC limit).
    const rank = (k) => (k[4] === HYPE || PADS[lc(k[4])] ? 0 : 1);
    const cands = pools
      .filter(({ key }) => {
        const other = lc(key[0]) === lc(token) ? key[1] : key[0];
        return quoteSide === HYPE ? other === HYPE : lc(other) === lc(quoteSide);
      })
      .sort((a, b) => rank(a.key) - rank(b.key) || b.block - a.block)
      .slice(0, 12);
    for (const { key } of cands) {
      const zeroForOne = lc(key[0]) === lc(tokenIn);
      try {
        const [out] = await call(p, A.v4Quoter, I.v4Quoter, "quoteExactInputSingle", [[key, zeroForOne, amountIn, "0x"]]);
        if (out > 0n) {
          const pad = PADS[lc(key[4])];
          const q = quoteSide === HYPE ? "HYPE" : "USDC";
          routes.push({ venue: "v4", key, zeroForOne, amountOut: out, inCur: tokenIn, outCur: tokenOut, label: pad ? `${pad} pool (Uniswap v4) · ${q}` : `Uniswap v4 · ${q} pool${key[4] !== HYPE ? " with hook" : ""}` });
        }
      } catch (_) {}
    }
    routes.sort((a, b) => (b.amountOut > a.amountOut ? 1 : b.amountOut < a.amountOut ? -1 : 0));
    return routes;
  }

  /**
   * Transactions the user signs, in order: approvals first (if needed), then the swap.
   * Each item is { label, to, data, value }.
   */
  async function build(p, user, route, tokenIn, tokenOut, amountIn, minOut, deadlineSec = 1200) {
    const deadline = Math.floor(Date.now() / 1000) + deadlineSec;
    const txs = [];
    if (route.venue === "v3") {
      const v3In = tokenIn === HYPE ? A.WHYPE : tokenIn;
      const v3Out = tokenOut === HYPE ? A.WHYPE : tokenOut;
      if (tokenIn !== HYPE) {
        const [allow] = await call(p, tokenIn, I.erc20, "allowance", [user, A.swapRouter02]);
        if (allow < amountIn) txs.push({ label: "Approve token for Uniswap", to: tokenIn, data: I.erc20.encodeFunctionData("approve", [A.swapRouter02, amountIn]), value: 0n });
      }
      const ADDRESS_THIS = "0x0000000000000000000000000000000000000002";
      const swap = I.router02.encodeFunctionData("exactInputSingle", [[v3In, v3Out, route.fee, tokenOut === HYPE ? ADDRESS_THIS : user, amountIn, minOut, 0]]);
      const calls = [swap];
      if (tokenOut === HYPE) calls.push(I.router02.encodeFunctionData("unwrapWETH9", [minOut, user]));
      txs.push({ label: "Swap on Uniswap v3", to: A.swapRouter02, data: I.router02.encodeFunctionData("multicall", [deadline, calls]), value: tokenIn === HYPE ? amountIn : 0n });
      return txs;
    }
    // ---- v4 through the Universal Router: V4_SWAP with SWAP_EXACT_IN_SINGLE, SETTLE_ALL, TAKE_ALL
    if (route.inCur !== HYPE) {
      const [allow] = await call(p, route.inCur, I.erc20, "allowance", [user, A.permit2]);
      if (allow < amountIn) txs.push({ label: "Approve token for Permit2", to: route.inCur, data: I.erc20.encodeFunctionData("approve", [A.permit2, amountIn]), value: 0n });
      const [pAmt, pExp] = await call(p, A.permit2, I.permit2, "allowance", [user, route.inCur, A.universalRouter]);
      if (pAmt < amountIn || Number(pExp) < deadline) {
        txs.push({ label: "Allow the Uniswap router", to: A.permit2, data: I.permit2.encodeFunctionData("approve", [route.inCur, A.universalRouter, amountIn, deadline + 3600]), value: 0n });
      }
    }
    const actions = "0x060c0f";
    const params = [
      coder.encode(["tuple(tuple(address,address,uint24,int24,address),bool,uint128,uint128,bytes)"], [[route.key, route.zeroForOne, amountIn, minOut, "0x"]]),
      coder.encode(["address", "uint256"], [route.inCur, amountIn]),
      coder.encode(["address", "uint256"], [route.outCur, minOut]),
    ];
    const input = coder.encode(["bytes", "bytes[]"], [actions, params]);
    txs.push({ label: "Swap on Uniswap v4", to: A.universalRouter, data: I.ur.encodeFunctionData("execute", ["0x10", [input], deadline]), value: route.inCur === HYPE ? amountIn : 0n });
    return txs;
  }

  // ETH is kept as an alias of HYPE so older callers keep working.
  root.YoalsSwap = { A, HYPE, ETH: HYPE, quote, build, I };
})(typeof window !== "undefined" ? window : globalThis);
