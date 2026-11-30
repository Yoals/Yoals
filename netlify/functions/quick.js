// Quick checks for the Launches page, shared by every visitor through the server cache.
//   GET /api/quick?tokens=0xa,0xb,...  → { results: { "0xa": row, ... } } from the cache only (up to 40 tokens, instant)
//   GET /api/quick?token=0xa           → one row, computed on the server and cached for 10 minutes
// A row is { score, verdict, key, bad, top }. Not counted in the Stats check counter.
const { launchScore } = require("./lib/engine");
const { rateLimit, cached, peek } = require("./lib/limits");

const TTL = 600;
const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a);
const reply = (code, body, extra = {}) => ({ statusCode: code, headers: { ...HEADERS, ...extra }, body: JSON.stringify(body) });

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: HEADERS, body: "" };
  if (event.httpMethod !== "GET") return reply(405, { error: "Use GET" });
  const q = event.queryStringParameters || {};

  if (q.tokens) {
    const list = [...new Set(String(q.tokens).split(",").map((s) => s.trim().toLowerCase()).filter(isAddr))].slice(0, 40);
    const results = {};
    await Promise.all(list.map(async (a) => {
      const v = await peek(event, `quick/${a}`, TTL);
      if (v) results[a] = v;
    }));
    return reply(200, { results }, { "Cache-Control": "no-store" });
  }

  const token = String(q.token || "").toLowerCase();
  if (!isAddr(token)) return reply(400, { error: "Add ?token=0x... or ?tokens=0x...,0x..." });
  const rl = await rateLimit(event, { limit: 90, prefix: "rlq" });
  if (!rl.ok) return reply(429, { error: "Too many quick checks. Try again shortly." }, { "Retry-After": String(rl.retryAfter) });
  try {
    const row = await cached(event, `quick/${token}`, () => launchScore(token), TTL);
    return reply(200, row, { "Cache-Control": "public, max-age=60" });
  } catch (e) {
    return reply(422, { error: e.message || "Check failed" });
  }
};
