// Stats, filled in on the server so the numbers are in the page itself (link previews, crawlers and
// browsers without JavaScript see them too). The page's own script still refreshes them live.
//   GET /stats       → web/stats.html with the numbers written in
//   GET /api/stats   → the same numbers as JSON
// Numbers are cached for 60 seconds and shared by every visitor.
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");
require("./lib/engine"); // loads window.YoalsRPC and window.YoalsCheck
const { cached, counts } = require("./lib/limits");

const ROOT = path.join(__dirname, "..", "..");
const DEP = JSON.parse(fs.readFileSync(path.join(ROOT, "web/deployments/elysium-mainnet.json"), "utf8"));
const SPAN = 36000; // about an hour of Elysium blocks (~10 a second)
const INIT = ethers.id("Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)");
const fmt = (v, dp = 0) => Number(v).toLocaleString("en-US", { maximumFractionDigits: dp });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function compute(event) {
  const W = globalThis.window, NET = W.YoalsCheck.NET.mainnet, p = W.YoalsRPC.provider(99901);
  const settle = (x) => x.then((v) => v, () => null);
  const [c, latest, hype, guards] = await Promise.all([
    settle(counts(event)),
    settle(p.getBlockNumber()),
    settle(W.YoalsCheck.hypePriceUsd(p, NET)),
    settle(new ethers.Contract(DEP.guardFactory, ["function guardCount() view returns (uint256)"], p).guardCount()),
  ]);
  let launches = null;
  if (latest) {
    const parts = await settle(Promise.all(NET.v4.managers.map((m) => W.YoalsRPC.getLogsAdaptive(p, { address: m.address, topics: [INIT] }, latest - SPAN, latest, 20))));
    if (parts) launches = parts.reduce((a, x) => a + x.length, 0);
  }
  return {
    checks: c ? { total: c.total, web: c.web, api: c.api, mcp: c.mcp } : null,
    launchesLastHour: launches,
    hypeUsd: hype || null,
    guards: guards == null ? null : Number(guards),
    block: latest || null,
    at: new Date().toISOString(),
  };
}

function fill(html, s) {
  const put = (id, v) => { if (v != null) html = html.replace(new RegExp(`(<[a-z]+[^>]*\\sid="${id}"[^>]*>)[^<]*(</)`), `$1${esc(v)}$2`); };
  if (s.checks) { put("c-total", fmt(s.checks.total)); put("c-split", `website ${fmt(s.checks.web)} · API ${fmt(s.checks.api)} · MCP ${fmt(s.checks.mcp)}`); }
  put("l-n", s.launchesLastHour == null ? null : fmt(s.launchesLastHour));
  put("h-px", s.hypeUsd ? "$" + fmt(s.hypeUsd, 2) : null);
  put("m-guards", s.guards == null ? null : fmt(s.guards));
  put("upd", `Read from Elysium at ${s.at.slice(11, 16)} UTC${s.block ? ` (block ${fmt(s.block)})` : ""}. Refreshing…`);
  return html;
}

exports.handler = async (event) => {
  const json = /\/api\/stats/.test(event.path || "") || (event.queryStringParameters || {}).format === "json";
  let s;
  try { s = await cached(event, "stats/v1", () => compute(event), 60); } catch (_) { s = null; }
  if (json) {
    return {
      statusCode: s ? 200 : 503,
      headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=30" },
      body: JSON.stringify(s || { error: "Could not read Elysium right now" }),
    };
  }
  let html = fs.readFileSync(path.join(ROOT, "web/stats.html"), "utf8");
  if (s) html = fill(html, s);
  return { statusCode: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=30" }, body: html };
};
