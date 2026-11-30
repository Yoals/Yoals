// GET /api/status → live health of everything YOALS runs on, for the Status page.
// Each part is checked from the server, with its own time limit, and the whole answer is cached 30 seconds.
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");
const { launchScore } = require("./lib/engine");
const { cached, counts } = require("./lib/limits");

const ROOT = path.join(__dirname, "..", "..");
const DEP = JSON.parse(fs.readFileSync(path.join(ROOT, "web/deployments/elysium-mainnet.json"), "utf8"));
const USDC = DEP.asset;

const within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timed out")), ms))]);
async function probe(fn, ms) {
  const t = Date.now();
  try { const v = await within(ms, fn()); return { ok: true, ms: Date.now() - t, ...v }; }
  catch (e) { return { ok: false, ms: Date.now() - t, error: String(e.message || e).slice(0, 120) }; }
}

async function compute(event) {
  const p = globalThis.window.YoalsRPC.provider(99901);
  const [rpc, guard, store, engine] = await Promise.all([
    probe(async () => {
      const b = await p.getBlock("latest");
      return { block: b.number, ageSec: Math.max(0, Math.round(Date.now() / 1000 - b.timestamp)) };
    }, 6000),
    probe(async () => {
      const n = await new ethers.Contract(DEP.guardFactory, ["function guardCount() view returns (uint256)"], p).guardCount();
      return { guards: Number(n) };
    }, 6000),
    probe(async () => { await counts(event); return {}; }, 4000),
    probe(async () => {
      const r = await cached(event, `quick/${USDC.toLowerCase()}`, () => launchScore(USDC), 600);
      return { sample: `USDC ${r.score}/100` };
    }, 20000),
  ]);
  if (rpc.ok && rpc.ageSec > 120) { rpc.ok = false; rpc.error = `Latest block is ${rpc.ageSec} s old`; }
  return { at: new Date().toISOString(), rpc, guard, store, engine };
}

exports.handler = async (event) => {
  let s;
  try { s = await cached(event, "status/v1", () => compute(event), 30); } catch (e) { s = { at: new Date().toISOString(), error: e.message }; }
  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" },
    body: JSON.stringify(s),
  };
};
