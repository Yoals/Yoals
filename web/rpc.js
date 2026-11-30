/* YOALS RPC failover (window.YoalsRPC). Works in the browser and in Netlify Functions.
 *
 * Every provider made here tries the chain's first RPC (Elysium: Kinetiq's public RPC, paced to stay under its rate
 * limit) and, if it cannot be reached or refuses the request, moves on to the backups listed below.
 * The last RPC that worked is remembered, so later calls go straight to it.
 */
(function (root) {
  "use strict";
  const { ethers } = root;

  const LISTS = {
    // Elysium mainnet (Kinetiq's public RPC). Other Elysium RPCs (Quicknode, Dwellir, HypeDexer) need a key.
    99901: ["https://rpc.elysium.kinetiq.xyz"],
    99801: ["https://testnet-rpc.elysium.kinetiq.xyz"],
  };
  // Only these serve eth_getLogs over history for free (the others refuse or time out).
  const LOG_LISTS = {
    99901: ["https://rpc.elysium.kinetiq.xyz"],
    99801: ["https://testnet-rpc.elysium.kinetiq.xyz"],
  };

  // Server only (Netlify Functions): a private Elysium RPC with an API key, from the ELYSIUM_RPC_URL
  // environment variable, goes first. Every function call shares Netlify's IPs, which the public RPC's
  // rate limit would otherwise hit quickly. In the browser there is no process.env, so nothing changes.
  const ENV = typeof process !== "undefined" && process && process.env ? process.env : {};
  if (ENV.ELYSIUM_RPC_URL && /^https:\/\//.test(ENV.ELYSIUM_RPC_URL)) {
    LISTS[99901] = [ENV.ELYSIUM_RPC_URL, ...LISTS[99901]];
    LOG_LISTS[99901] = [ENV.ELYSIUM_RPC_URL, ...LOG_LISTS[99901]];
  }

  // Provider-side refusals worth retrying on another RPC. Contract reverts are NOT in this list,
  // and neither are "block range too large" errors: getLogsAdaptive splits those ranges itself.
  // "historical state ... is not available" / "missing trie node": a pruned node that cannot read past blocks.
  const SKIP = /rate limit|too many requests|archive|personal token|not available on|not supported|unauthori[sz]ed|forbidden|over capacity|temporarily unavailable|historical state|state .{0,80}not available|missing trie node|pruned/i;
  const TIMEOUT_MS = 9000;
  const DEAD_MS = 120000; // an RPC that could not be reached is skipped for two minutes
  const good = {}; // "chainId:kind" -> index of the RPC that last worked
  const dead = {}; // url -> time until which it is skipped
  const spans = {}; // largest eth_getLogs block range the current RPC accepts, learned from its errors
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const decoder = new TextDecoder();

  function methodOf(req) {
    try { return JSON.parse(decoder.decode(req.body)).method || ""; } catch (_) { return ""; }
  }

  // Per-RPC pacing. Elysium's public RPC answers a steady stream of requests but refuses bursts
  // (HTTP 429), so requests to a paced URL wait for a free slot: at most PACE.max in flight, started at
  // least PACE.gap ms apart. Other RPCs are not paced.
  const PACE = { "https://rpc.elysium.kinetiq.xyz": { max: 2, gap: 160 }, "https://testnet-rpc.elysium.kinetiq.xyz": { max: 2, gap: 160 } };
  const lanes = {};
  async function gate(url) {
    const cfg = PACE[url];
    if (!cfg) return () => {};
    const lane = (lanes[url] = lanes[url] || { busy: 0, next: 0, waiting: [] });
    if (lane.busy >= cfg.max) await new Promise((r) => lane.waiting.push(r));
    lane.busy++;
    const wait = lane.next - Date.now();
    lane.next = Math.max(Date.now(), lane.next) + cfg.gap;
    if (wait > 0) await sleep(wait);
    return () => { lane.busy--; const n = lane.waiting.shift(); if (n) n(); };
  }

  async function attempt(url, req) {
    for (let tries = 0; ; tries++) {
      const release = await gate(url);
      let res, body;
      try {
        res = await fetch(url, {
          method: req.method || "POST",
          headers: req.headers,
          body: req.body ? req.body : undefined,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        body = new Uint8Array(await res.arrayBuffer());
      } finally { release(); }
      // Rate limited: back off and ask the same RPC again (longer for a paced RPC, which may be the only one).
      // Conduit (Elysium) can also answer HTTP 200 with a "Rate Limit Exceeded" JSON-RPC error.
      const retries = PACE[url] ? 4 : 1;
      const limited = res.status === 429 || (PACE[url] && res.status === 200 && body.length < 400 && /Rate Limit Exceeded/i.test(decoder.decode(body)));
      if (limited && tries < retries) { await sleep(700 * 2 ** tries); continue; }
      return { res, body };
    }
  }

  function makeGetUrl(chainId) {
    return async function (req) {
      const isLogs = methodOf(req) === "eth_getLogs";
      const kind = `${chainId}:${isLogs ? "logs" : "rpc"}`;
      const urls = (isLogs ? LOG_LISTS : LISTS)[chainId];
      const start = good[kind] || 0;
      const order = urls.map((_, k) => (start + k) % urls.length);
      // Skip RPCs that recently could not be reached, unless every one of them is marked.
      const now = Date.now();
      const alive = order.filter((i) => !(dead[urls[i]] > now));
      let lastErr = null;
      for (const i of alive.length ? alive : order) {
        try {
          const { res, body } = await attempt(urls[i], req);
          if (res.status === 429 || res.status === 401 || res.status === 403 || res.status >= 500) { lastErr = new Error(`${urls[i]}: HTTP ${res.status}`); continue; }
          const text = decoder.decode(body);
          if (text.includes('"error"') && SKIP.test(text)) { lastErr = new Error(text.slice(0, 240)); continue; }
          good[kind] = i;
          const headers = {};
          res.headers.forEach((v, key) => (headers[key] = v));
          return { statusCode: res.status, statusMessage: res.statusText, headers, body };
        } catch (e) {
          dead[urls[i]] = Date.now() + DEAD_MS; // blocked, offline or too slow
          lastErr = e;
        }
      }
      throw lastErr || new Error("No RPC for this chain could be reached.");
    };
  }

  /** A JsonRpcProvider for an Elysium chain with automatic failover. */
  function provider(chainId, opts = {}) {
    const urls = LISTS[chainId];
    if (!urls) throw new Error(`Unknown chain ${chainId}`);
    const req = new ethers.FetchRequest(urls[0]);
    req.getUrlFunc = makeGetUrl(chainId);
    req.timeout = 60000;
    // No JSON-RPC batching: Elysium's RPC (run by Conduit) counts every call in a batch against its rate limit.
    const p = new ethers.JsonRpcProvider(req, chainId, { staticNetwork: true, batchMaxCount: 1, ...opts });
    p._yoalsChain = chainId;
    return p;
  }

  // Elysium limits by result count instead ("logs count limit exceeded (10000)"): that also means "split the range".
  const RANGE = /block range|range too large|range is too large|maximum block range|max(imum)? \d+ blocks|exceed(s|ed)? max|query returned more than|response size|too many (logs|results)|logs count limit/i;
  const errText = (e) => String((e && (e.shortMessage || e.message)) || e) + JSON.stringify((e && (e.info || e.error)) || "");
  const isRangeError = (e) => RANGE.test(errText(e));
  // "exceeds server limit of 50000", "maximum block range: 50000", "max 10001 blocks" -> that number.
  const limitFrom = (e) => { const m = errText(e).match(/(?:limit of|range:?|max(?:imum)?)\D{0,12}(\d{3,9})/i); return m ? Number(m[1]) - 1 : 0; };
  const spanKey = (p) => `${p._yoalsChain}:${good[`${p._yoalsChain}:logs`] || 0}`;

  /**
   * eth_getLogs over [from, to]. If an RPC refuses a range as too large, the largest size it accepts is
   * learned (from its error message, or by halving) and remembered, so later calls start at that size.
   * Newest blocks are fetched first, up to 4 requests at a time. It stops after maxRequests calls and
   * returns what it has, sorted oldest first.
   */
  async function getLogsAdaptive(p, filter, from, to, maxRequests = 80, deadline = Infinity) {
    const out = [];
    const stack = [[from, to, 0]];
    let n = 0, dropped = 0;
    const one = async ([a, z, tries]) => {
      try {
        out.push(...(await p.getLogs({ ...filter, fromBlock: a, toBlock: z })));
      } catch (e) {
        if (isRangeError(e) && z - a >= 1000) {
          const lim = limitFrom(e), half = Math.floor((z - a + 1) / 2);
          const next = Math.max(1000, lim && lim < z - a + 1 ? lim : half);
          const key = spanKey(p);
          if (!spans[key] || next < spans[key]) spans[key] = next;
          stack.push([a, z, tries]);
        } else if (tries < 2) {
          await sleep(1200 * (tries + 1)); // rate limit or a flaky RPC: pause, then try again
          stack.push([a, z, tries + 1]);
        } else {
          dropped++; // this range could not be read
        }
      }
    };
    while (stack.length && n < maxRequests && Date.now() < deadline) {
      const span = spans[spanKey(p)];
      const batch = [];
      // Without a known limit, send one request to learn it; with one, send up to 4 newest chunks.
      const width = span ? 4 : 1;
      while (stack.length && batch.length < width && n + batch.length < maxRequests) {
        const [a, z, tries] = stack.pop();
        if (a > z) continue;
        if (span && z - a + 1 > span) {
          stack.push([a, z - span, 0], [z - span + 1, z, tries]); // newest chunk is popped next
          continue;
        }
        batch.push([a, z, tries]);
      }
      n += batch.length;
      await Promise.all(batch.map(one));
    }
    out.sort((x, y) => x.blockNumber - y.blockNumber || x.index - y.index);
    // complete: every block in [from, to] was read. Callers that rebuild balances must check it.
    out.complete = stack.length === 0 && dropped === 0;
    return out;
  }

  /** Largest getLogs range the RPC in use is known to accept, or 0 if it has not refused any. */
  const maxSpan = (p) => spans[spanKey(p)] || 0;

  root.YoalsRPC = { LISTS, provider, getLogsAdaptive, isRangeError, maxSpan };
})(typeof window !== "undefined" ? window : globalThis);
