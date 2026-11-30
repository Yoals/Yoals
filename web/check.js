/* YOALS Check engine: read-only safety checks for an ERC-20 token on Elysium (Kinetiq's Hyperliquid L2).
 * Everything runs in the visitor's browser against the public RPC. Nothing is signed or sent.
 *
 *   1. Token basics (name, symbol, decimals, supply)
 *   2. Upgradeable proxy (EIP-1967 slots)
 *   3. Owner and whether ownership is renounced
 *   4. Risky owner functions found in the bytecode (mint, blacklist, fees, trading switch, limits)
 *   5. Supply held by the owner, burned, and in the liquidity pool
 *   6. Liquidity: Uniswap v3 pools, and Uniswap v4 pools (including launchpad pools with a hook,
 *      such as Montra and Ascend, and Eleos's own v4 PoolManager)
 *   7. Simulated buy, sell and wallet transfer (eth_call + state override) to measure taxes
 *      and catch honeypots. v4 trades go through the real pool and its hook.
 */
(function () {
  "use strict";
  const { ethers } = window;

  const NET = {
    mainnet: {
      name: "Elysium",
      chainId: 99901,
      rpc: "https://rpc.elysium.kinetiq.xyz",
      explorer: "https://elysium.kinetiq.xyz",
      native: "HYPE",
      factory: "0x1707327F626496A7b5b3872e7E4d2879Df7d7a9f", // Uniswap v3
      // Uniswap v4 and v4-style PoolManagers. Launchpads open a v4 pool with their own hook for every launch.
      v4: {
        managers: [
          { address: "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1", name: "Uniswap v4" },
          { address: "0x5c54a7293d96b11a29a0256ee8dfdbc3059637da", name: "Eleos" },
        ],
      },
      // Launchpad hooks seen on Elysium (Bitquery's launchpad docs, checked against Initialize events, 30 Nov 2026).
      launchpads: {
        "0x6b1216a40b65c83e9c9e18a562c446697b8cf8ec": "Montra",
        "0xe0def4221b9840a610d4e7d55812a79a6431a8ec": "Ascend",
        "0x8680965555dcea2a4c0ed3a29e59a8aa424e6acc": "Eleos",
      },
      quotes: {
        WHYPE: "0xbA876237B0F021A6c6D852d6c26E107997cC5E81",
        USDC: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65",
      },
      // The HYPE/USDC pool used for the HYPE price: the deepest hookless v4 pool (about $270K near the price on 30 Nov 2026).
      hypeUsdPool: { pm: "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1", key: ["0x0000000000000000000000000000000000000000", "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65", 3000, 60, "0x0000000000000000000000000000000000000000"] },
      examples: [
        ["USDC", "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65"],
        ["WHYPE", "0xbA876237B0F021A6c6D852d6c26E107997cC5E81"],
      ],
    },
    testnet: {
      name: "Elysium Testnet",
      chainId: 99801,
      rpc: "https://testnet-rpc.elysium.kinetiq.xyz",
      explorer: "https://elysium.kinetiq.xyz/testnet-explorer",
      native: "HYPE",
      factory: null,
      quotes: {},
      examples: [],
    },
  };
  const qDec = (sym) => (sym === "USDC" ? 6 : 18);

  const ERC20 = [
    "function name() view returns (string)",
    "function symbol() view returns (string)",
    "function decimals() view returns (uint8)",
    "function totalSupply() view returns (uint256)",
    "function balanceOf(address) view returns (uint256)",
  ];
  const OWNABLE = ["function owner() view returns (address)", "function getOwner() view returns (address)"];
  const FACTORY = ["function getPool(address,address,uint24) view returns (address)"];
  const POOL = ["function slot0() view returns (uint160 sqrtPriceX96,int24,uint16,uint16,uint16,uint8,bool)", "function token0() view returns (address)"];
  const PROBE = ["function probe(address token,address to,uint256 amount) returns (bool ok,uint256 received,bytes err)"];
  // Major assets whose admin powers are expected (issuers must be able to mint, upgrade, freeze).
  const KNOWN = {
    mainnet: {
      "0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65": { name: "USD Coin (USDC) on Elysium", note: "The USDC listed in Kinetiq's official Elysium contract list. Minting, upgrades and freezing are normal for a stablecoin issuer." },
      "0xba876237b0f021a6c6d852d6c26e107997cc5e81": { name: "Wrapped HYPE (WHYPE)", note: "The standard wrapped version of HYPE, Elysium's gas token, from Kinetiq's official contract list." },
    },
    testnet: {},
  };

  const DEAD = "0x000000000000000000000000000000000000dEaD";
  const SLOT_IMPL = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
  const SLOT_ADMIN = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
  const SLOT_BEACON = "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50";
  const OZ7201_ERC20 = "0x52c63247e1f47db19d5ce0460030c497f067ca4cebf71ba98eeadabe20bace00";
  const FEES = [100, 500, 3000, 10000];

  // Owner-only powers that matter to buyers, grouped by what they let the owner do.
  const RISKY = {
    mint: { label: "can create new tokens (mint)", penalty: 25, sigs: ["mint(address,uint256)", "mint(uint256)", "mintTo(address,uint256)"] },
    blacklist: { label: "can block wallets from selling (blacklist)", penalty: 20, sigs: ["blacklist(address)", "addToBlacklist(address)", "setBlacklist(address,bool)", "blacklistAddress(address,bool)", "addBot(address)", "setBots(address[],bool)", "addBots(address[])", "setBot(address,bool)"] },
    fees: { label: "can change buy/sell taxes", penalty: 15, sigs: ["setFee(uint256)", "setFees(uint256,uint256)", "setTaxFee(uint256)", "setBuyFee(uint256)", "setSellFee(uint256)", "setTax(uint256)", "setBuyTax(uint256)", "setSellTax(uint256)", "setTaxes(uint256,uint256)", "updateFees(uint256,uint256)", "updateBuyFees(uint256,uint256,uint256)", "updateSellFees(uint256,uint256,uint256)"] },
    trading: { label: "can pause or switch off trading", penalty: 15, sigs: ["pause()", "enableTrading()", "openTrading()", "setTradingEnabled(bool)", "setTrading(bool)", "tradingStatus(bool)"] },
    limits: { label: "can limit how much a wallet buys or holds", penalty: 5, sigs: ["setMaxTxAmount(uint256)", "setMaxWallet(uint256)", "setMaxWalletSize(uint256)", "updateMaxTxnAmount(uint256)", "updateMaxWalletAmount(uint256)", "setMaxTx(uint256)"] },
  };
  for (const g of Object.values(RISKY)) g.selectors = g.sigs.map((s) => ethers.id(s).slice(2, 10));

  // Every PUSH4 operand in the bytecode (function selectors live there).
  function pushedSelectors(code) {
    const hex = code.startsWith("0x") ? code.slice(2) : code;
    const out = new Set();
    for (let i = 0; i < hex.length; ) {
      const op = parseInt(hex.substr(i, 2), 16);
      i += 2;
      if (op >= 0x60 && op <= 0x7f) {
        const n = op - 0x5f;
        if (n === 4) out.add(hex.substr(i, 8).toLowerCase());
        i += n * 2;
      }
    }
    return out;
  }

  const addrFromSlot = (v) => (v && v !== "0x" && BigInt(v) !== 0n ? ethers.getAddress("0x" + v.slice(-40)) : null);
  const isBurn = (a) => !a || a === ethers.ZeroAddress || a.toLowerCase() === DEAD.toLowerCase();

  async function tryCall(fn) {
    try {
      return await fn();
    } catch (_) {
      return null;
    }
  }

  const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

  // Copycats of the chain's own base assets: a token that reuses the ticker or name of USDC, WHYPE or
  // HYPE but is not the official contract. Airdropped fakes like these are common on new chains.
  function copycatOf(net, token, info) {
    const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const sym = norm(info.symbol), nm = String(info.name || "").toLowerCase();
    const real = { USDC: net.quotes.USDC, WHYPE: net.quotes.WHYPE, HYPE: net.quotes.WHYPE };
    for (const [s, addr] of Object.entries(real)) {
      if (!addr || addr.toLowerCase() === token.toLowerCase()) continue;
      if (sym === s) return { symbol: s, official: addr, by: "ticker" };
    }
    if (/usd\s*coin|circle/.test(nm) && sym.includes("USDC")) return { symbol: "USDC", official: net.quotes.USDC, by: "name" };
    return null;
  }

  // Finds the storage slot of the balances mapping so the simulation can give a test wallet tokens.
  async function findBalanceSlot(p, token, holder) {
    const want = 123456789n;
    const value = ethers.toBeHex(want, 32);
    const data = new ethers.Interface(ERC20).encodeFunctionData("balanceOf", [holder]);
    const addrFirst = (s) => ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["address", "uint256"], [holder, s]));
    // Most common layouts first, then the rest, one at a time and stopping at the first hit: every call
    // counts against the RPC's rate limit. Slot 51 is OpenZeppelin's upgradeable ERC20 (used by Elysium's
    // bridged tokens, WHYPE and USDC); the namespaced slot is OpenZeppelin 5.
    const order = [ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["address", "bytes32"], [holder, OZ7201_ERC20])), addrFirst(0), addrFirst(51)];
    for (let s = 1; s < 12; s++) order.push(addrFirst(s));
    for (let s = 0; s < 12; s++) order.push(ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "address"], [s, holder]))); // Vyper order
    order.push(addrFirst(52), addrFirst(101));
    for (const key of order) {
      const r = await tryCall(() => p.send("eth_call", [{ to: token, data }, "latest", { [token]: { stateDiff: { [key]: value } } }]));
      if (r && r !== "0x" && BigInt(r) === want) return key;
    }
    return null;
  }

  // ---- Uniswap v4 (and v4-style PoolManagers such as Eleos's)
  const V4_INIT = new ethers.Interface(["event Initialize(bytes32 indexed id, address indexed currency0, address indexed currency1, uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick)"]);
  const EXTSLOAD = new ethers.Interface(["function extsload(bytes32) view returns (bytes32)"]);
  const PROBE_V4 = [
    "function buy(address pm,(address,address,uint24,int24,address) key,address token,uint256 quoteIn) returns (bool ok,uint256 out,uint256 received,bytes err)",
    "function sell(address pm,(address,address,uint24,int24,address) key,address token,uint256 tokenIn) returns (bool ok,uint256 out,uint256 received,bytes err)",
    "function roundTrip(address pm,(address,address,uint24,int24,address) key,address token,uint256 quoteIn) returns (bool buyOk,uint256 tokensOut,uint256 tokensReceived,bool sellOk,uint256 quoteBack,bytes err)",
  ];

  // Buy, then sell everything that arrived, in one simulated call (see ProbeV4.roundTrip).
  async function runV4RoundTrip(p, pool, token, quoteIn, tester, override) {
    const iface = new ethers.Interface(PROBE_V4);
    const key = [pool.c0, pool.c1, pool.fee, pool.tickSpacing, pool.hooks];
    const r = await p.send("eth_call", [{ to: tester, data: iface.encodeFunctionData("roundTrip", [pool.pm, key, token, quoteIn]), gas: "0x2FAF080" }, "latest", override]);
    const [buyOk, tokensOut, tokensReceived, sellOk, quoteBack] = iface.decodeFunctionResult("roundTrip", r);
    return { buyOk, tokensOut, tokensReceived, sellOk, quoteBack };
  }
  const poolIdOf = (key) => ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["address", "address", "uint24", "int24", "address"], key));

  // A v4 pool's price and active liquidity, read straight from the PoolManager's storage (extsload):
  // pools live in a mapping at slot 6; slot0 holds sqrtPriceX96 in its low 160 bits and liquidity is 3 slots on.
  // This works for any v4-style PoolManager, so no StateView contract is needed.
  async function v4State(p, pm, id) {
    const base = BigInt(ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "uint256"], [id, 6])));
    const read = (slot) => p.call({ to: pm, data: EXTSLOAD.encodeFunctionData("extsload", [ethers.toBeHex(slot, 32)]) });
    const [s0, l] = await Promise.all([read(base), read(base + 3n)]);
    return { sqrt: BigInt(s0) & ((1n << 160n) - 1n), liquidity: BigInt(l) & ((1n << 128n) - 1n) };
  }

  // On Elysium the RPC limits eth_getLogs by result count (10,000), not by block range, so one request
  // per PoolManager finds every pool a token has ever been in. A token with a huge number of pools falls
  // back to YoalsRPC's range splitting.
  async function initLogs(p, pm, topics) {
    try { return await p.getLogs({ address: pm, topics, fromBlock: 0, toBlock: "latest" }); }
    catch (_) { return await window.YoalsRPC.getLogsAdaptive(p, { address: pm, topics }, 0, await p.getBlockNumber(), 30); }
  }

  // Finds the deepest v4 pool pairing the token with HYPE, WHYPE or USDC, across the known PoolManagers.
  async function findV4Pool(p, net, token, toUsd) {
    const topic = V4_INIT.getEvent("Initialize").topicHash;
    const t = ethers.zeroPadValue(token, 32);
    const quotes = { [ethers.ZeroAddress.toLowerCase()]: net.native };
    for (const [s, a] of Object.entries(net.quotes)) quotes[a.toLowerCase()] = s;
    const cands = [];
    await Promise.all(net.v4.managers.map(async (m) => {
      // One PoolManager failing to answer must not hide pools found on the others.
      const pair = await Promise.all([initLogs(p, m.address, [topic, null, t]), initLogs(p, m.address, [topic, null, null, t])].map((x) => x.catch(() => [])));
      for (const l of [...pair[0], ...pair[1]]) {
        const a = V4_INIT.parseLog(l).args;
        const tokenIs0 = a.currency0.toLowerCase() === token.toLowerCase();
        const q = (tokenIs0 ? a.currency1 : a.currency0).toLowerCase();
        if (!quotes[q]) continue;
        cands.push({ pm: m.address, pmName: m.name, block: l.blockNumber, id: a.id, c0: a.currency0, c1: a.currency1, fee: Number(a.fee), tickSpacing: Number(a.tickSpacing), hooks: a.hooks, quote: quotes[q], quoteAddr: tokenIs0 ? a.currency1 : a.currency0, tokenIs0 });
      }
    }));
    if (!cands.length) return null;
    // Newest pools first; read at most 30, ten at a time, to stay within the public RPC rate limit.
    // Pools without a hook and launchpad pools are where real liquidity sits, so they are read first
    // (up to 20), then the newest of the rest, 30 in all: every read counts against the RPC rate limit.
    cands.sort((a, b) => b.block - a.block);
    const known = (c) => c.hooks === ethers.ZeroAddress || (net.launchpads && net.launchpads[c.hooks.toLowerCase()]);
    const first = cands.filter(known).slice(0, 20);
    const look = [...first, ...cands.filter((c) => !first.includes(c))].slice(0, 30);
    for (let i = 0; i < look.length; i += 10) await Promise.all(look.slice(i, i + 10).map(async (c) => {
      const s = await tryCall(() => v4State(p, c.pm, c.id));
      c.quoteUsd = 0;
      if (!s || s.sqrt === 0n) return;
      c.sqrt = s.sqrt;
      if (s.liquidity === 0n) { c.empty = true; return; }
      const sq = Number(s.sqrt) / 2 ** 96, liq = Number(s.liquidity);
      const amt0 = liq / sq, amt1 = liq * sq; // virtual reserves near the current price
      const qRaw = c.tokenIs0 ? amt1 : amt0, tRaw = c.tokenIs0 ? amt0 : amt1;
      c.quoteVirtual = BigInt(Math.floor(qRaw));
      c.tokenVirtual = BigInt(Math.floor(tRaw));
      c.quoteUsd = toUsd(c.quote, c.quoteVirtual);
    }));
    look.sort((a, b) => (b.quoteUsd || 0) - (a.quoteUsd || 0));
    if (look[0] && look[0].quoteUsd > 0) return look[0];
    // Launchpads such as Montra keep the liquidity inside their hook (a bonding curve), so the v4 pool
    // itself shows none. Such a pool is still tradable through the hook: the check simulates a real
    // buy and sell to measure it. Otherwise report the newest empty pool, so the page can say so.
    const hooked = look.filter((c) => c.empty && c.hooks !== ethers.ZeroAddress).sort((a, b) => b.block - a.block)[0];
    if (hooked) { hooked.hookCurve = true; return hooked; }
    return look.find((c) => c.empty) || null;
  }

  async function runV4(p, net, mode, pool, token, amountIn, tester, override) {
    const iface = new ethers.Interface(PROBE_V4);
    const key = [pool.c0, pool.c1, pool.fee, pool.tickSpacing, pool.hooks];
    const data = iface.encodeFunctionData(mode, [pool.pm, key, token, amountIn]);
    const r = await p.send("eth_call", [{ to: tester, data, gas: "0x2FAF080" }, "latest", override]);
    const [ok, out, received] = iface.decodeFunctionResult(mode, r);
    return { ok, expected: out, received };
  }

  async function runProbe(p, at, token, to, amount, override) {
    const iface = new ethers.Interface(PROBE);
    const data = iface.encodeFunctionData("probe", [token, to, amount]);
    const r = await p.send("eth_call", [{ to: at, data, gas: "0x1C9C380" }, "latest", override]);
    const [ok, received] = iface.decodeFunctionResult("probe", r);
    return { ok, received };
  }

  // ------------------------------------------------------------------ main
  async function check(netKey, address, onStep = () => {}, opts = {}) {
    const net = NET[netKey];
    const p = window.YoalsRPC.provider(net.chainId); // official RPC first, public backups if it is blocked or busy
    const findings = [];
    const add = (level, title, detail, penalty = 0) => findings.push({ level, title, detail, penalty });
    let token;
    try {
      token = ethers.getAddress(address.trim());
    } catch (_) {
      throw new Error("That is not a valid address. It should start with 0x and have 42 characters.");
    }

    onStep("Reading the contract…");
    const code = await p.getCode(token);
    if (code === "0x") throw new Error(`No contract at this address on ${net.name}. Check the address and the network.`);

    const erc = new ethers.Contract(token, ERC20, p);
    // Start the reads that do not depend on each other now, so they run side by side instead of one after another.
    // Each one is awaited below at the step that uses it. (Rejections are caught here so none goes unhandled.)
    const own = new ethers.Contract(token, OWNABLE, p);
    const slotsP = Promise.all([SLOT_IMPL, SLOT_ADMIN, SLOT_BEACON].map((s) => tryCall(() => p.getStorage(token, s))));
    const ownerP = (async () => (await tryCall(() => own.owner())) || (await tryCall(() => own.getOwner())))();
    const burnedP = Promise.all([tryCall(() => erc.balanceOf(DEAD)), tryCall(() => erc.balanceOf(ethers.ZeroAddress))]);
    const hypeUsdP = net.hypeUsdPool ? hypePriceUsd(p, net).then((v) => ({ v }), (e) => ({ e })) : null;
    const [name, symbol, decimals, supply] = await Promise.all([
      tryCall(() => erc.name()), tryCall(() => erc.symbol()), tryCall(() => erc.decimals()), tryCall(() => erc.totalSupply()),
    ]);
    if (supply === null || decimals === null) throw new Error("This contract does not look like a token (ERC-20).");
    const dec = Number(decimals);
    const fmt = (v) => Number(ethers.formatUnits(v, dec));
    const info = { address: token, name: name || "Unknown", symbol: symbol || "?", decimals: dec, supply: fmt(supply), network: net.name, explorer: `${net.explorer}/token/${token}` };
    // Logo the token's creator stored on-chain (some launchpad tokens have logo()), usually an ipfs:// link.
    // Only ipfs:// and https:// links are kept; anything else is ignored.
    const logo = String((await tryCall(() => new ethers.Contract(token, ["function logo() view returns (string)"], p).logo())) || "").trim();
    if (/^(ipfs:\/\/|https:\/\/)[^\s"'<>]{4,300}$/.test(logo)) info.logo = logo;

    // --- proxy
    onStep("Checking if the code can be changed…");
    const [impl, admin, beacon] = await slotsP;
    const implAddr = addrFromSlot(impl), beaconAddr = addrFromSlot(beacon);
    let scanCode = code;
    if (implAddr || beaconAddr) {
      add("warn", "Upgradeable contract", "The team can replace the token's code later. That is common for big projects, but it means the rules can change after you buy.", 15);
      if (implAddr) scanCode += (await tryCall(() => p.getCode(implAddr))) || "";
    } else {
      add("ok", "Code cannot be swapped", "This is not an upgradeable proxy, so the token's rules are fixed.");
    }
    info.proxy = !!(implAddr || beaconAddr);

    // --- owner
    onStep("Looking for an owner…");
    let owner = await ownerP;
    if (!owner && admin) owner = addrFromSlot(admin);
    const renounced = !owner || isBurn(owner);
    info.owner = owner && !isBurn(owner) ? owner : null;

    // --- risky functions
    const sels = pushedSelectors(scanCode);
    const powers = Object.values(RISKY).filter((g) => g.selectors.some((s) => sels.has(s)));
    if (renounced) {
      add("ok", owner ? "Ownership renounced" : "No owner found", "Nobody holds special admin rights over this token.");
      if (powers.length) add("info", "Admin functions exist but are locked", "The code has admin functions, but with no owner nobody can call them.");
    } else {
      add("info", "Has an owner", `Owner wallet ${short(owner)} can call admin functions.`, 5);
      for (const g of powers) add(g.penalty >= 20 ? "bad" : "warn", `Owner ${g.label}`, "Found in the contract code. Check that the team is trustworthy before buying.", g.penalty);
      if (!powers.length) add("ok", "No risky admin functions found", "No mint, blacklist, tax or trading switch functions were found in the code.");
    }

    // --- holdings
    onStep("Checking who holds the supply…");
    const [burnDead, burnZero] = await burnedP;
    const burned = (burnDead || 0n) + (burnZero || 0n);
    info.burnedPct = supply > 0n ? Number((burned * 10000n) / supply) / 100 : 0;
    if (info.owner) {
      const ob = (await tryCall(() => erc.balanceOf(info.owner))) || 0n;
      const pct = supply > 0n ? Number((ob * 10000n) / supply) / 100 : 0;
      info.ownerPct = pct;
      if (pct > 20) add("bad", `Owner holds ${pct}% of the supply`, "One wallet could sell a large amount at once and crash the price.", 15);
      else if (pct > 5) add("warn", `Owner holds ${pct}% of the supply`, "A noticeable share sits with the owner.", 5);
    }
    if (info.burnedPct > 0) add("ok", `${info.burnedPct}% of supply burned`, "These tokens were sent to a dead address and can never be sold.");

    // --- liquidity: Uniswap v3, and v4 pools on every known PoolManager (launchpad pools included)
    let v3 = null, v4 = null;
    const onCurve = false; // Elysium launchpads open a v4 pool at launch, so there is no separate curve to read
    let hypeUsd = null;
    if (hypeUsdP) { const r = await hypeUsdP; if (r.e) throw r.e; hypeUsd = r.v; }
    const toUsd = (sym, raw) => {
      const q = Number(ethers.formatUnits(raw, qDec(sym)));
      return sym === "USDC" ? q : hypeUsd ? q * hypeUsd : 0;
    };
    // The v4 search runs alongside the v3 search; its answer is only used when v3 is not already deep.
    const v4P = net.v4 ? tryCall(() => findV4Pool(p, net, token, toUsd)) : null;
    if (net.factory) {
      onStep("Finding Uniswap v3 liquidity…");
      const f = new ethers.Contract(net.factory, FACTORY, p);
      const quoteEntries = Object.entries(net.quotes).filter(([, a]) => a.toLowerCase() !== token.toLowerCase());
      const pools = [];
      await Promise.all(
        quoteEntries.flatMap(([qs, qa]) =>
          FEES.map(async (fee) => {
            const pool = await tryCall(() => f.getPool(token, qa, fee));
            if (!pool || pool === ethers.ZeroAddress) return;
            const [tb, qb] = await Promise.all([tryCall(() => erc.balanceOf(pool)), tryCall(() => new ethers.Contract(qa, ERC20, p).balanceOf(pool))]);
            pools.push({ pool, fee, quote: qs, quoteAddr: qa, tokenBal: tb || 0n, quoteBal: qb || 0n, quoteUsd: toUsd(qs, qb || 0n) });
          }),
        ),
      );
      pools.sort((a, b) => b.quoteUsd - a.quoteUsd);
      v3 = pools[0] || null;
    }
    // Skip the slower v4 search when the token already has deep v3 liquidity.
    if (net.v4 && !(v3 && v3.quoteUsd > 500000)) {
      onStep("Finding Uniswap v4 and launchpad liquidity…");
      v4 = await v4P;
    }
    const venue = !v3 && !v4 ? null : !v4 || (v3 && v3.quoteUsd >= v4.quoteUsd) ? "v3" : "v4";

    // Which launchpad opened the token's pool, from the pool's hook (or Eleos's own PoolManager).
    const pad = venue === "v4" && net.launchpads ? net.launchpads[v4.hooks.toLowerCase()] || (v4.pmName !== "Uniswap v4" ? v4.pmName : null) : null;
    if (pad) {
      info.launchpad = pad;
      add("info", `Launched on ${pad}`, `This token's pool was opened by the ${pad} launchpad, through its own hook on ${v4.pmName}. Every buy and sell goes through that hook, and YOALS simulated trades through it.`);
    }

    if (!venue) {
      if (net.factory) add("warn", "No pool found", `No Uniswap v3 or v4 pool, and no launchpad pool on Montra, Ascend or Eleos, against ${net.native}, WHYPE or USDC. It may trade somewhere YOALS cannot simulate yet. Make sure you can sell it before buying.`, 20);
      else add("info", "Liquidity not checked", "DEX liquidity is only checked on Elysium mainnet.");
    } else if (venue === "v4" && v4.hookCurve) {
      // Liquidity lives inside the launchpad's hook, so there is no pool depth to read in dollars.
      // The simulated buy and sell below show whether trading works and what a small round trip costs.
      info.liquidityUsd = null;
      info.pool = { venue: pad || v4.pmName, poolManager: v4.pm, id: v4.id, hooks: v4.hooks, pair: `${info.symbol}/${v4.quote}`, hookCurve: true };
      add("warn", "Liquidity held by the launchpad", `The ${pad || "pool's"} hook keeps this token's liquidity itself (a bonding curve), so YOALS cannot measure it in dollars. It tested a real buy and sell through the hook instead. Curves like this are usually very early and thin: small trades move the price a lot.`, 10);
    } else {
      const usd = (venue === "v3" ? v3.quoteUsd : v4.quoteUsd) * 2;
      const where = venue === "v3"
        ? `${info.symbol}/${v3.quote} on Uniswap v3 (${v3.fee / 10000}% fee)`
        : `${info.symbol}/${v4.quote} on ${pad ? pad + " (" + v4.pmName + ")" : v4.pmName}${v4.hooks !== ethers.ZeroAddress && !pad ? " (with a hook)" : ""}`;
      info.liquidityUsd = usd;
      info.pool = venue === "v3"
        ? { venue: "Uniswap v3", address: v3.pool, pair: `${info.symbol}/${v3.quote}` }
        : { venue: pad || v4.pmName, poolManager: v4.pm, id: v4.id, hooks: v4.hooks, pair: `${info.symbol}/${v4.quote}` };
      if (venue === "v4" && v4.empty) add("bad", "Pool has no active liquidity", `The ${where.replace(/^.*? on /, "")} pool exists, but no liquidity is active at the current price (it was removed, or the price moved outside every position). Buying or selling may not be possible right now.`, 30);
      else if (usd < 1000) add("bad", `Very low liquidity (~$${Math.round(usd).toLocaleString("en-US")})`, `Largest pool: ${where}. Small trades will move the price a lot.`, 15);
      else if (usd < 25000) add("warn", `Low liquidity (~$${Math.round(usd).toLocaleString("en-US")})`, `Largest pool: ${where}. Larger trades will move the price noticeably.`, 5);
      else add("ok", `Liquidity ~$${Math.round(usd).toLocaleString("en-US")}`, `Largest pool: ${where}.${venue === "v4" ? " Measured near the current price." : ""}`);
      if (venue === "v4" && v4.hooks !== ethers.ZeroAddress && !pad) {
        add("info", "Pool runs a hook", `This v4 pool runs extra code (${v4.hooks.slice(0, 6)}…${v4.hooks.slice(-4)}) on every trade. Launchpads such as Montra and Eleos use hooks too. YOALS simulated trades through it.`);
      }
    }

    // --- price and market cap, read from the same pool the liquidity came from
    if (venue === "v3") info.priceSource = { kind: "v3", pool: v3.pool, token, quote: v3.quote, quoteDec: qDec(v3.quote) };
    else if (venue === "v4" && !v4.empty) info.priceSource = { kind: "v4", pm: v4.pm, id: v4.id, tokenIs0: v4.tokenIs0, quote: v4.quote, quoteDec: qDec(v4.quote) };
    info.circulating = Number(ethers.formatUnits(supply - burned, dec)); // total supply minus burned tokens
    if (info.priceSource) {
      const pr = await tryCall(() => readPrice(p, net, info.priceSource, dec, hypeUsd));
      if (pr) { info.priceUsd = pr.priceUsd; info.marketCapUsd = pr.priceUsd * info.circulating; info.priceAt = Date.now(); }
    }

    // --- simulations
    onStep("Simulating a buy, a sell and a transfer…");
    const probe = window.YOALS_PROBE;
    const probeV4 = window.YOALS_PROBE_V4;
    const tester = ethers.getAddress("0x" + "4e45" + "41524c".padEnd(36, "0")); // "YOALS" test wallet, never real
    const other = ethers.getAddress("0x" + "4e45" + "41524d".padEnd(36, "0"));
    let amount = supply / 100000n || 1n; // 0.001% of supply
    if (venue === "v3" && v3.tokenBal > 0n) amount = v3.tokenBal / 1000n || 1n; // 0.1% of the pool
    if (venue === "v4" && v4.tokenVirtual > 0n) amount = v4.tokenVirtual / 1000n || 1n;
    const sim = { buy: null, sell: null, transfer: null, toPool: null };
    const lots = ethers.toBeHex(10n ** 24n);
    // An empty pool cannot be traded; a launchpad pool whose hook holds the liquidity can.
    const v4Live = venue === "v4" && (v4.hookCurve || (!v4.empty && v4.quoteVirtual > 0n));
    // Pools with a hook (launchpads) are tested with one buy-then-sell call: some hooks only pay a sell from
    // what buyers put into their curve, so a sell on its own is not a fair test.
    const roundTrip = v4Live && v4.hooks !== ethers.ZeroAddress;
    const curveIn = !roundTrip ? 0n : v4.hookCurve ? (v4.quote === "USDC" ? 10n ** 6n : 10n ** 16n) : (v4.quoteVirtual / 1000n || 1n); // 1 USDC or 0.01 HYPE on a hook curve

    if (venue === "v3") {
      // Buy: tokens leave the pool. The pool's own code is swapped for the probe so it can send.
      const r = await tryCall(() => runProbe(p, v3.pool, token, tester, amount, { [v3.pool]: { code: probe } }));
      sim.buy = r && { ok: r.ok, received: r.received, expected: amount };
    }
    if (v4Live) {
      // Buy: a real v4 swap through the PoolManager and the pool's hook, paid with simulated HYPE, WHYPE or USDC.
      const quoteIn = roundTrip ? curveIn : v4.quoteVirtual / 1000n || 1n;
      const fund = { [tester]: { code: probeV4, balance: lots } };
      let canFund = v4.quoteAddr === ethers.ZeroAddress;
      if (!canFund) {
        const qs = await findBalanceSlot(p, v4.quoteAddr, tester);
        if (qs) { fund[v4.quoteAddr] = { stateDiff: { [qs]: ethers.toBeHex(quoteIn * 10n, 32) } }; canFund = true; }
      }
      if (canFund && roundTrip) {
        // The hook's curve can only pay a sell with what buyers put in, so buy and sell in the same call.
        const rt = await tryCall(() => runV4RoundTrip(p, v4, token, quoteIn, tester, fund));
        if (rt) {
          sim.buy = { ok: rt.buyOk, expected: rt.tokensOut, received: rt.tokensReceived };
          sim.curveSell = { ok: rt.buyOk && rt.sellOk, received: rt.quoteBack, expected: rt.quoteBack };
        }
      } else if (canFund) sim.buy = await tryCall(() => runV4(p, net, "buy", v4, token, quoteIn, tester, fund));
      // On a hook curve the buy itself gives the price, and a realistic amount for the transfer test.
      if (v4.hookCurve && sim.buy && sim.buy.ok && sim.buy.received > 0n) {
        amount = sim.buy.received;
        const perToken = Number(ethers.formatUnits(quoteIn, qDec(v4.quote))) / Number(ethers.formatUnits(sim.buy.received, dec));
        const usdPer = v4.quote === "USDC" ? 1 : hypeUsd;
        if (usdPer && Number.isFinite(perToken) && perToken > 0) {
          info.priceUsd = perToken * usdPer; info.marketCapUsd = info.priceUsd * info.circulating; info.priceAt = Date.now();
        }
      }
    }

    const slot = await findBalanceSlot(p, token, tester);
    if (slot) {
      const tokenBal = { [token]: { stateDiff: { [slot]: ethers.toBeHex(amount * 10n, 32) } } };
      const give = { ...tokenBal, [tester]: { code: probe } };
      if (venue === "v3") {
        const r = await tryCall(() => runProbe(p, tester, token, v3.pool, amount, give));
        sim.sell = r && { ok: r.ok, received: r.received, expected: amount };
      }
      if (v4Live) {
        // Tax on tokens sent to the PoolManager, then a real v4 sell through the pool and its hook.
        const r = await tryCall(() => runProbe(p, tester, token, v4.pm, amount, give));
        sim.toPool = r && { ok: r.ok, received: r.received, expected: amount };
        sim.sell = roundTrip ? sim.curveSell || null : await tryCall(() => runV4(p, net, "sell", v4, token, amount, tester, { ...tokenBal, [tester]: { code: probeV4, balance: lots } }));
      }
      const r = await tryCall(() => runProbe(p, tester, token, other, amount, give));
      sim.transfer = r && { ok: r.ok, received: r.received, expected: amount };
    }

    const tax = (r) => (r && r.ok && r.expected > 0n ? Math.max(0, Math.min(100, 100 - Number((r.received * 10000n) / r.expected) / 100)) : null);
    info.buyTax = tax(sim.buy);
    // For v4, the sell output is the quote coin, so the token tax is measured on the transfer into the pool.
    info.sellTax = venue === "v4" ? (sim.sell && sim.sell.ok ? tax(sim.toPool) : null) : tax(sim.sell);
    info.transferTax = tax(sim.transfer);
    const v4SellTax = venue === "v4" ? tax(sim.toPool) : null;

    const traded = venue === "v3" || v4Live;
    // Hook curve: a small buy and an immediate sell of everything bought; the loss is the round-trip cost
    // (the launchpad's fees and the curve's spread), which tells a buyer what a quick exit would cost.
    if (roundTrip && sim.buy && sim.buy.ok && sim.sell && sim.sell.ok && curveIn > 0n) {
      const back = sim.sell.received > 0n ? sim.sell.received : sim.sell.expected;
      info.roundTripLossPct = Math.max(0, 100 - Number((back * 10000n) / curveIn) / 100);
      const rt = info.roundTripLossPct;
      const spent = Number(ethers.formatUnits(curveIn, qDec(v4.quote))).toLocaleString("en-US", { maximumSignificantDigits: 3 });
      add(rt > 25 ? "warn" : "ok", `Buy and sell through ${pad || "the hook"} work`, `A simulated buy of ${spent} ${v4.quote} and an immediate sell of everything bought went through, in one go. The round trip cost ${rt.toFixed(1)}%${rt > 25 ? ": a quick exit loses a large share" : ""}.`, rt > 25 ? 10 : 0);
    }
    if (traded && sim.buy && !sim.buy.ok) add("bad", "Buying looks blocked", "A simulated buy from the pool failed.", 40);
    if (traded && sim.sell && !sim.sell.ok) {
      if (v4SellTax && v4SellTax > 0) {
        info.sellTax = v4SellTax;
        add("warn", "Sell could not be fully simulated", `The token takes about ${v4SellTax.toFixed(1)}% on transfers into the pool, which stopped the simulated v4 sell. Selling may still work through a router.`, 10);
      } else {
        add("bad", "Selling looks blocked (possible honeypot)", "A simulated sell into the pool failed. You may be able to buy but never sell.", 100);
      }
    }
    if (sim.transfer && !sim.transfer.ok) add("bad", "Transfers between wallets fail", "A simulated wallet-to-wallet transfer failed.", 40);
    const worstTax = Math.max(info.buyTax || 0, info.sellTax || 0, info.transferTax || 0);
    if (worstTax > 10) add("bad", `High tax: ${worstTax.toFixed(1)}%`, "You lose this share of tokens on each trade.", 30);
    else if (worstTax > 2) add("warn", `Tax: ${worstTax.toFixed(1)}%`, "Part of each trade is taken as a fee.", 10);
    const worked = [["buy", sim.buy], ["sell", sim.sell], ["transfer", sim.transfer]].filter(([, r]) => r && r.ok).map(([k]) => k);
    if (worked.length && worstTax <= 2) {
      const list = worked.length === 1 ? worked[0] : worked.slice(0, -1).join(", ") + " and " + worked[worked.length - 1];
      add("ok", `Simulated ${list} ${worked.length === 1 ? "works" : "work"}`, `The test went through${worstTax > 0 ? ` with a ${worstTax.toFixed(1)}% tax` : " with no tax"}.`);
    }
    const known = KNOWN[netKey] && KNOWN[netKey][token.toLowerCase()];
    if (known) add("info", `Well-known token: ${known.name}`, known.note);

    // --- copycats of USDC, WHYPE or HYPE (a common airdrop scam on a new chain)
    const fake = !known && net.quotes.USDC ? copycatOf(net, token, info) : null;
    if (fake) {
      info.copycat = { of: fake.symbol, officialAddress: fake.official };
      add("bad", `Not the real ${fake.symbol}`, `It uses the ${fake.by} of ${fake.symbol}, but it is a different contract. The official ${fake.symbol} on Elysium is ${fake.official}. Fakes like this are often airdropped to wallets to trick people into approving or trading them.`, 40);
    }

    // --- holders, launch and creator history (check-holders.js), rebuilt from the chain
    if (window.YoalsHolders && net.factory && !known && opts.holders !== false) {
      const h = await tryCall(() => window.YoalsHolders.analyze(p, {
        token, decimals: dec, supply, owner: info.owner, onStep,
        pons: null,
        poolManagers: net.v4.managers.map((m) => m.address),
        hooks: Object.keys(net.launchpads || {}),
        pools: [v3 && v3.pool].filter(Boolean),
        deadline: opts.holderDeadline || Date.now() + (opts.holderBudgetMs || 20000),
      }));
      if (h) { Object.assign(info, h.info); findings.push(...h.findings); }
    }
    if (!slot) add("info", "Sell test not possible", "This token stores balances in an unusual way, so the sell simulation was skipped.");

    // --- score
    let score = Math.max(0, 100 - findings.reduce((a, x) => a + x.penalty, 0));
    // Without a sell test we cannot rule out a honeypot, so never call it "Looks safe".
    if (!(sim.sell && sim.sell.ok) && !known) score = Math.min(score, 70);
    // A copycat of USDC, WHYPE or HYPE is never "safe to buy", however clean its code is.
    if (info.copycat) score = Math.min(score, 40);
    // Bundlers, launch snipers and the creator's bundle wallets still holding over 30% together can dump
    // on later buyers at any moment: never better than "High risk", however clean the code is.
    if (info.launch && info.launch.insiderStillPct > 30) {
      score = Math.min(score, 54);
      findings.push({ level: "bad", title: `Bundlers and snipers still hold ${info.launch.insiderStillPct.toFixed(1)}%`, detail: "Wallets that bought in the first block or the first seconds, plus the creator's bundle wallets, still hold this much together. They can sell at the same time and crash the price, so YOALS rates this token High risk at best.", penalty: 0 });
    }
    const verdict = score >= 80 ? { key: "safe", text: "Looks safe" } : score >= 55 ? { key: "careful", text: "Be careful" } : score >= 25 ? { key: "risky", text: "High risk" } : { key: "danger", text: "Do not buy" };
    const order = { bad: 0, warn: 1, info: 2, ok: 3 };
    findings.sort((a, b) => order[a.level] - order[b.level] || b.penalty - a.penalty);
    return { info, findings, score, verdict };
  }

  // Spot price of one token, in USD, from its Uniswap v3 or v4 pool (sqrtPriceX96).
  // The quote coin is HYPE, WHYPE or USDC.
  async function readPrice(p, net, src, dec, hypeUsd) {
    let sqrt, tokenIs0;
    if (src.kind === "v3") {
      const c = new ethers.Contract(src.pool, POOL, p);
      const [s0, t0] = await Promise.all([c.slot0(), c.token0()]);
      sqrt = s0[0]; tokenIs0 = t0.toLowerCase() === src.token.toLowerCase();
    } else {
      sqrt = (await v4State(p, src.pm, src.id)).sqrt; tokenIs0 = src.tokenIs0;
    }
    if (!sqrt) return null;
    const raw = (Number(sqrt) / 2 ** 96) ** 2; // token1 per token0, in raw units
    const quotePerToken = (tokenIs0 ? raw : 1 / raw) * 10 ** (dec - src.quoteDec);
    const usdPerQuote = src.quote === "USDC" ? 1 : hypeUsd;
    if (!usdPerQuote || !Number.isFinite(quotePerToken) || quotePerToken <= 0) return null;
    return { priceUsd: quotePerToken * usdPerQuote };
  }

  // Fresh price and market cap for a token already checked (Check page refreshes these every few seconds).
  // The HYPE/USD price is reused for 20 seconds, so each refresh is only one or two calls.
  const hypeCache = {};
  async function livePrice(netKey, info) {
    const net = NET[netKey], src = info && info.priceSource;
    if (!net || !src) return null;
    const p = window.YoalsRPC.provider(net.chainId);
    let hypeUsd = null;
    if (src.quote !== "USDC") {
      const c = hypeCache[netKey];
      if (c && Date.now() - c.at < 20000) hypeUsd = c.v;
      else { hypeUsd = await hypePriceUsd(p, net); if (hypeUsd) hypeCache[netKey] = { v: hypeUsd, at: Date.now() }; }
    }
    const pr = await readPrice(p, net, src, info.decimals, hypeUsd);
    if (!pr) return null;
    return { priceUsd: pr.priceUsd, marketCapUsd: pr.priceUsd * info.circulating, at: Date.now() };
  }

  // HYPE in dollars, from the deepest hookless HYPE/USDC pool on Uniswap v4 (native HYPE is currency0).
  async function hypePriceUsd(p, net) {
    if (!net.hypeUsdPool) return null;
    const { pm, key } = net.hypeUsdPool;
    const s = await v4State(p, pm, poolIdOf(key));
    if (!s.sqrt) return null;
    const sq = Number(s.sqrt) / 2 ** 96;
    const price = sq * sq * 1e12; // USDC (6 decimals) per HYPE (18 decimals)
    return price > 0.01 && price < 1e6 ? price : null;
  }

  window.YoalsCheck = { NET, check, livePrice, hypePriceUsd, _findV4Pool: findV4Pool };
})();
