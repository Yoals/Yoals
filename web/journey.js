// YOALS journey: the scroll-driven 3D opening of each tool page (Check, Wallet Scan, Launches, Swap, Guard, Docs).
// One world on every page: the YOALS mark, a hologram bone hand holding the globe, floating in space above a sea
// of data. Each page tells its own story around that globe in four chapters (see STORIES below); scrolling moves
// the camera from chapter to chapter and each chapter switches on its own effects.
// The tool itself sits below the journey (#app). Links that carry a token or address skip straight to it.
// Illustrative only: the effects show what each tool does; real results come from the tool below.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const C = { cyan: "#22E4FF", mint: "#3DFFB4", red: "#FF5C7A", amber: "#8C9BFF", white: "#E6FDFF" };

// ---------------- the stories: hero + four chapters per page
const STORIES = {
  check: {
    word: "CHECK", tag: "SEE THE BONES OF A TOKEN.",
    sub: "Paste any Elysium token. YOALS takes it apart in seconds and tells you if it is safe to buy.",
    cta: "Check a token", chips: ["Test trade", "Owner powers", "Holders", "Score"],
    chapters: [
      { k: "I · TEST TRADE", tag: "SIMULATION", title: "We buy it and sell it first", text: "On a private copy of the chain, through the token's real pool and launchpad hook. Nothing is sent, no wallet needed.",
        rows: [["Buy", "simulated"], ["Sell", "simulated"], ["Transfer", "simulated"]], fx: ["trade"], cam: [[5.5, 1.2, 6.5], [0, 0.2, 0]] },
      { k: "II · OWNER POWERS", tag: "CODE", title: "What the owner can still do", text: "The scan reads the contract for mint, blacklist, tax and trading switches, and checks if the code can be swapped.",
        rows: [["Mint more", "checked"], ["Blacklist", "checked"], ["Upgradeable", "checked"]], fx: ["scan", "pins"], cam: [[-3.5, 4.2, 7], [0, 0.4, 0]] },
      { k: "III · HOLDERS", tag: "TRANSFERS", title: "Who holds it, who bundled it", text: "From every transfer: the top holders, first-block bundles, launch snipers and the creator's other launches.",
        rows: [["Top holders", "listed"], ["Bundles & snipers", "flagged"], ["Creator's launches", "linked"]], fx: ["swarm"], cam: [[0.5, 6.5, 6.5], [0, 0, 0]] },
      { k: "IV · SCORE", tag: "VERDICT", title: "One number from 0 to 100", text: "Every finding adds up to a score and a plain verdict. A good score is not a guarantee.",
        rows: [["80 – 100", "looks safe"], ["55 – 79", "be careful"], ["0 – 54", "do not buy"]], fx: ["gauge"], gauge: 0.86, cam: [[4.5, 2, 8.5], [0, 0.2, 0]] },
    ],
  },
  scan: {
    word: "SCAN", tag: "EVERYTHING YOUR WALLET TOUCHES.",
    sub: "Paste a wallet. See every token it holds and every approval that can still spend from it.",
    cta: "Scan a wallet", chips: ["Every token", "Every approval", "Riskiest first", "Revoke"],
    chapters: [
      { k: "I · EVERY TOKEN", tag: "BALANCES", title: "All of it, checked", text: "Every token the wallet holds, found from its transfers on Elysium, each with a quick check.",
        rows: [["Tokens", "all of them"], ["Read from", "the chain"], ["Wallet needed", "no"]], fx: ["orbit"], cam: [[5, 2.2, 7], [0, 0.2, 0]] },
      { k: "II · EVERY APPROVAL", tag: "ALLOWANCES", title: "Who can still spend from you", text: "Each approval is a thread from your wallet to a contract that may move your tokens. Old ones are easy to forget.",
        rows: [["Approvals", "every open one"], ["Spender", "named if known"], ["Unlimited", "flagged"]], fx: ["threads"], cam: [[-4.5, 3, 7.5], [0, 0.3, 0]] },
      { k: "III · RISKIEST FIRST", tag: "ORDER", title: "The dangerous ones on top", text: "Unlimited approvals to unknown contracts come first, so you see what matters before you scroll.",
        rows: [["Unknown spender", "red"], ["Unlimited amount", "amber"], ["Known router", "listed"]], fx: ["threads", "pins"], cam: [[0, 6.5, 6], [0, 0, 0]] },
      { k: "IV · REVOKE", tag: "ACTION", title: "Cut the thread", text: "Connect the wallet that gave the approval and revoke it in one transaction. Reading is free; revoking costs a little gas.",
        rows: [["Revoke", "one click"], ["Signed by", "you"], ["Gas", "HYPE"]], fx: ["threads"], cut: true, cam: [[4, 2.5, 8], [0, 0.2, 0]] },
    ],
  },
  launches: {
    word: "LAUNCHES", tag: "NEW ON ELYSIUM, CHECKED AS THEY LAND.",
    sub: "Every new token on Montra, Ascend and Eleos, read from the chain, with a quick check on each.",
    cta: "See new launches", chips: ["New pools", "Launchpads", "Quick check", "Not advice"],
    chapters: [
      { k: "I · NEW POOLS", tag: "LIVE", title: "Sparks across the world", text: "Each spark is a pool opened on Elysium. YOALS reads them straight from the chain, minutes after they appear.",
        rows: [["Source", "the chain"], ["Refresh", "on open"], ["Delay", "none added"]], fx: ["sparks"], cam: [[4.5, 3.2, 7], [0, 0.6, 0]] },
      { k: "II · THREE LAUNCHPADS", tag: "VENUES", title: "Montra, Ascend and Eleos", text: "Plus plain Uniswap v4 pools. Each launch shows where it came from.",
        rows: [["Montra", "v4 hook"], ["Ascend", "v4 hook"], ["Eleos", "own PoolManager"]], fx: ["sparks", "pins3"], cam: [[-3, 5, 6.5], [0, 0.4, 0]] },
      { k: "III · QUICK CHECK", tag: "SCAN", title: "Red flags before the hype", text: "A quick check runs on each new token: test trade, owner powers, liquidity. Open the full check before you buy.",
        rows: [["Test trade", "yes"], ["Owner powers", "yes"], ["Holder analysis", "full check only"]], fx: ["sparks", "scan"], cam: [[5, 1.5, 7.5], [0, 0.2, 0]] },
      { k: "IV · NOT ADVICE", tag: "RISK", title: "New means risky", text: "Showing up here only means a pool was opened. Most brand-new tokens are high risk, even with no red flags.",
        rows: [["Listing", "not a tip"], ["No red flags", "not a promise"], ["Your call", "always"]], fx: ["sparks"], cam: [[0, 2, 10], [0, 0.4, 0]] },
    ],
  },
  swap: {
    word: "SWAP", tag: "CHECKED BEFORE YOU BUY.",
    sub: "Buy and sell Elysium tokens with HYPE or USDC through Uniswap. No YOALS fee.",
    cta: "Open Swap", chips: ["Pick a token", "Checked first", "Best route", "You sign"],
    chapters: [
      { k: "I · PICK A TOKEN", tag: "INPUT", title: "Paste what you want", text: "Pay with HYPE or USDC. Paste the token's address, never just its name: copies use the same names.",
        rows: [["Pay with", "HYPE or USDC"], ["Receive", "any Elysium token"], ["Pools", "Uniswap v3 and v4"]], fx: ["trade"], cam: [[5, 1.4, 6.5], [0, 0.2, 0]] },
      { k: "II · CHECKED FIRST", tag: "SCAN", title: "The scan runs before the button", text: "Before you can buy, YOALS checks the token: can you sell it, what tax, how deep the pool.",
        rows: [["Honeypot", "tested"], ["Tax", "measured"], ["Liquidity", "measured"]], fx: ["scan"], cam: [[-4, 3.5, 7], [0, 0.4, 0]] },
      { k: "III · BEST ROUTE", tag: "ROUTING", title: "Across the pools, one path", text: "Quotes from Uniswap v3 and v4, including Montra and Ascend launch pools. The best one wins.",
        rows: [["Quoted", "v3 and v4"], ["Slippage", "your choice"], ["Minimum received", "enforced"]], fx: ["routes"], cam: [[0.5, 6.5, 6], [0, 0.2, 0]] },
      { k: "IV · YOU SIGN", tag: "CUSTODY", title: "Your wallet, your signature", text: "YOALS only builds the order. Funds go from your wallet to the pool and back, never through YOALS.",
        rows: [["YOALS fee", "0"], ["Custody", "none"], ["Signed in", "your wallet"]], fx: ["shield"], cam: [[4.5, 2, 8.5], [0, 0.2, 0]] },
    ],
  },
  guard: {
    word: "GUARD", tag: "AN AGENT WALLET THAT CAN'T BE EMPTIED.",
    sub: "Your AI agent trades from it. You set the limits. The contract enforces them on Elysium.",
    cta: "Create a Guard", chips: ["The shield", "Daily cap", "Allowed only", "Pause"],
    chapters: [
      { k: "I · THE SHIELD", tag: "CONTRACT", title: "Your funds sit in a Guard", text: "A small smart-contract wallet you own. Your agent gets its own key to trade from it, and nothing more.",
        rows: [["Owner", "you"], ["Agent", "its own key"], ["Funds", "stay in the Guard"]], fx: ["shield", "agent"], cam: [[5, 2, 7.5], [0, 0.2, 0]] },
      { k: "II · DAILY CAP", tag: "LIMIT", title: "A ceiling for every day", text: "The ring is the day's budget. Each payment fills it. When it is full, the agent stops until the next UTC day.",
        rows: [["Set per", "token"], ["Resets", "00:00 UTC"], ["Changed by", "owner only"]], fx: ["shield", "gauge"], gauge: 0.68, cam: [[0.5, 6.5, 6.5], [0, 0, 0]] },
      { k: "III · ALLOWED ONLY", tag: "ALLOWLIST", title: "Small trades, known places", text: "Trades above the per-trade cap bounce off. Payments go only to approved addresses and contracts.",
        rows: [["Per-trade cap", "per token"], ["Payees", "your list"], ["Anything else", "refused"]], fx: ["shield", "blocked"], cam: [[-4.5, 2.5, 7.5], [0, 0.3, 0]] },
      { k: "IV · PAUSE", tag: "OWNER", title: "One click stops it all", text: "Pause the Guard and the agent can do nothing. Withdrawals have one road only: back to the owner.",
        rows: [["Pause", "one click"], ["Withdraw to", "owner only"], ["Agent key leaked", "limits still hold"]], fx: ["shield", "freeze"], cam: [[4, 3.5, 8.5], [0, 0.2, 0]] },
    ],
  },
  docs: {
    word: "DOCS", tag: "PLUG YOUR AGENT INTO YOALS.",
    sub: "The same check the website runs, over HTTP or MCP, free for agents and bots.",
    cta: "Read the docs", chips: ["HTTP API", "MCP", "Skill file", "Limits"],
    chapters: [
      { k: "I · HTTP API", tag: "GET", title: "One call per token", text: "GET /api/check with a token address returns the score, the verdict and every finding as JSON.",
        rows: [["Endpoint", "/api/check"], ["Returns", "score · verdict"], ["Auth", "none"]], fx: ["threads"], cam: [[5, 2, 7], [0, 0.2, 0]] },
      { k: "II · MCP", tag: "TOOLS", title: "Agents ask in their own words", text: "Add the YOALS MCP server to Claude, Cursor or any MCP client. The tool is yoals_check_token.",
        rows: [["Server", "/mcp"], ["Tool", "yoals_check_token"], ["Clients", "any MCP"]], fx: ["orbit", "threads"], cam: [[-4, 3.5, 7], [0, 0.4, 0]] },
      { k: "III · SKILL FILE", tag: "RULES", title: "Teach the agent when to stop", text: "skill.md tells an agent what to do with each score: proceed, ask the user, or refuse.",
        rows: [["File", "/skill.md"], ["80+", "proceed if asked"], ["Under 55", "refuse"]], fx: ["pins", "scan"], cam: [[0.5, 6, 6.5], [0, 0, 0]] },
      { k: "IV · LIMITS", tag: "FAIR USE", title: "Free, with a fair limit", text: "20 requests a minute per IP, results cached for two minutes. Enough for any agent that checks before it buys.",
        rows: [["Rate", "20 / min / IP"], ["Cache", "2 min"], ["Price", "free"]], fx: ["gauge"], gauge: 0.3, cam: [[4.5, 2, 8.5], [0, 0.2, 0]] },
    ],
  },
};

const root = document.getElementById("journey");
const page = root && root.dataset.page;
const story = STORIES[page];
if (root && story) build();

function build() {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = innerWidth < 760;
  const CH = story.chapters.length + 1;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // ---- markup
  // One full screen for the opening, then a shorter stretch of scroll per chapter, so the tool is never far away.
  root.style.height = `${100 + story.chapters.length * (small ? 50 : 65)}svh`;
  // Check and Wallet Scan take their input right in the opening: paste, press Enter, get the result.
  const QUICK = {
    check: { param: "token", label: "Token address", ph: "Token address (0x…)", btn: "Check" },
    scan: { param: "address", label: "Wallet address", ph: "Wallet address (0x…)", btn: "Scan" },
  }[page];
  const cta = QUICK
    ? `<form class="j-quick" id="j-quick" novalidate><label class="sr-only" for="j-in">${esc(QUICK.label)}</label><input id="j-in" autocomplete="off" spellcheck="false" placeholder="${esc(QUICK.ph)}"><button class="btn primary" type="submit">${esc(QUICK.btn)}</button></form>
      <p class="j-err" id="j-err" hidden>That is not a valid address. It starts with 0x and has 42 characters.</p>
      <div class="j-cta j-cta-sm"><a class="btn" href="#app" data-ch="1">How it works ↓</a><a class="btn" href="#app" data-go="app">Open the full tool ↓</a></div>`
    : `<div class="j-cta"><a class="btn primary" href="#app" data-go="app">${esc(story.cta)}</a><a class="btn" href="#app" data-ch="1">How it works ↓</a></div>`;
  root.innerHTML = `
  <div class="j-stage" id="j-stage">
    <canvas id="j3d" aria-hidden="true"></canvas>
    <div class="j-hero" id="j-hero">
      <p class="j-kicker"><span class="j-mark" aria-hidden="true"></span>YOALS</p>
      <p class="j-word${story.word.length > 6 ? " j-long" : ""}" aria-hidden="true">${esc(story.word)}</p>
      <p class="j-tag">${esc(story.tag)}</p>
      <p class="j-sub">${esc(story.sub)}</p>
      ${cta}
      <div class="j-chips">${story.chips.map((c, i) => `<a href="#app" data-ch="${i + 1}">${esc(c)}</a>`).join("")}</div>
      <span class="j-cue" aria-hidden="true">SCROLL · THE HAND TURNS THE WORLD<i></i></span>
    </div>
    ${story.chapters.map((c) => `
    <article class="j-card">
      <p class="j-k"><span>${esc(c.k)}</span><span>${esc(c.tag)}</span></p>
      <h2>${esc(c.title)}</h2>
      <p>${esc(c.text)}</p>
      <dl>${c.rows.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>
    </article>`).join("")}
    <nav class="j-dots" aria-label="Chapters"><a href="#app" data-ch="0">${esc(story.word)}</a>${story.chapters.map((c, i) => `<a href="#app" data-ch="${i + 1}">${["I", "II", "III", "IV", "V"][i]}</a>`).join("")}<a href="#app" data-go="app">TOOL ↓</a></nav>
  </div>`;
  const stage = root.querySelector(".j-stage"), hero = root.querySelector(".j-hero");
  const cards = [...root.querySelectorAll(".j-card")], dots = [...root.querySelectorAll(".j-dots a[data-ch]")];
  const app = document.getElementById("app");
  const goApp = (smooth) => app && app.scrollIntoView({ behavior: smooth && !reduce ? "smooth" : "auto" });
  root.querySelectorAll("[data-go=app]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); goApp(true); }));
  root.querySelectorAll("[data-ch]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    const total = root.offsetHeight - innerHeight;
    scrollTo({ top: root.offsetTop + (total * Number(a.dataset.ch)) / (CH - 1), behavior: reduce ? "auto" : "smooth" });
  }));
  // The quick form in the opening: a valid address reloads the page with it, which runs the tool and jumps to the result.
  const qf = root.querySelector("#j-quick");
  if (qf) qf.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = root.querySelector("#j-in").value.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(v)) { root.querySelector("#j-err").hidden = false; return; }
    location.href = `${location.pathname}?${QUICK.param}=${encodeURIComponent(v)}`;
  });
  // A link that carries a token or an address (or #app) goes straight to the tool. A timer backs up the
  // animation frame, which never fires while the tab is in the background.
  if (/[?&](token|address)=/.test(location.search) || location.hash === "#app") {
    let jumped = false;
    const jump = () => { if (!jumped) { jumped = true; goApp(false); } };
    requestAnimationFrame(jump); setTimeout(jump, 120);
  }

  const progress = () => {
    const r = root.getBoundingClientRect(), total = root.offsetHeight - innerHeight;
    return Math.min(Math.max(-r.top / Math.max(total, 1), 0), 1) * (CH - 1);
  };
  let lastP = -1;
  (function textLoop() {
    const p = progress();
    if (Math.abs(p - lastP) > 0.001) {
      lastP = p;
      hero.style.opacity = String(Math.max(0, 1 - p * 1.8));
      hero.style.transform = `translateY(${(-p * 70).toFixed(1)}px)`;
      hero.style.visibility = p < 0.6 ? "visible" : "hidden";
      cards.forEach((c, i) => {
        const d = p - (i + 1), o = Math.max(0, 1 - Math.abs(d) * 2.2);
        c.style.opacity = o.toFixed(3); c.style.transform = `translateY(${(d * -40).toFixed(1)}px)`;
        c.style.visibility = o > 0.01 ? "visible" : "hidden";
      });
      dots.forEach((d) => d.classList.toggle("on", Number(d.dataset.ch) === Math.round(p)));
    }
    requestAnimationFrame(textLoop);
  })();

  const canvas = root.querySelector("#j3d");
  let ok = false;
  try { const c = document.createElement("canvas"); ok = !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (_) {}
  if (!ok) { document.documentElement.classList.add("no-j3d"); return; }
  try { scene3d(); } catch (e) { console.error(e); document.documentElement.classList.add("no-j3d"); }

  function scene3d() {
    const CY = new THREE.Color(C.cyan), MI = new THREE.Color(C.mint), RE = new THREE.Color(C.red), AM = new THREE.Color(C.amber), WH = new THREE.Color(C.white);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75));
    renderer.setClearColor(0x020814, 1);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(small ? 58 : 42, 1, 0.1, 400);
    const add = (o, parent = scene) => (parent.add(o), o);
    const glow = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending });
    const lineM = (c, o) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending });
    const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

    // ---- space: stars and a soft nebula behind the globe
    const stars = [];
    for (let i = 0; i < (small ? 1200 : 2600); i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = 120 + rnd() * 60, s = Math.sqrt(1 - u * u);
      stars.push(Math.cos(a) * s * r, u * r, Math.sin(a) * s * r);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(stars, 3));
    add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xbff6ff, size: 0.5, sizeAttenuation: true, transparent: true, opacity: 0.7, depthWrite: false })));
    const neb = document.createElement("canvas"); neb.width = neb.height = 256;
    { const g = neb.getContext("2d"), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      gr.addColorStop(0, "rgba(34,228,255,.35)"); gr.addColorStop(0.4, "rgba(20,120,160,.14)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
    const nebTex = new THREE.CanvasTexture(neb);
    const nebula = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: nebTex, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending })));
    nebula.scale.setScalar(60); nebula.position.set(0, 0.5, -40);

    // ---- the sea of data below: a wide field of dots with slow waves
    const SEA_Y = -7.5, SEA_N = small ? 70 : 110, sea = [];
    for (let i = 0; i < SEA_N; i++) for (let j = 0; j < SEA_N; j++) sea.push((i - SEA_N / 2) * 0.55, SEA_Y, (j - SEA_N / 2) * 0.55);
    const seaG = new THREE.BufferGeometry(); seaG.setAttribute("position", new THREE.Float32BufferAttribute(sea, 3));
    const seaBase = Float32Array.from(sea);
    add(new THREE.Points(seaG, new THREE.PointsMaterial({ color: CY, size: 0.06, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })));
    const pool = add(new THREE.Mesh(new THREE.RingGeometry(0.3, 2.6, 64), new THREE.MeshBasicMaterial({ color: CY, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })));
    pool.rotation.x = -Math.PI / 2; pool.position.y = SEA_Y + 0.05;

    // ---- the globe
    const R = 1.7;
    const world = add(new THREE.Group());
    const spin = add(new THREE.Group(), world); spin.rotation.z = 0.41;
    add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.985, 64, 48), new THREE.MeshBasicMaterial({ color: 0x021019, transparent: true, opacity: 0.93 })), spin);
    const grat = [];
    const circ = (fn) => { for (let i = 0; i < 128; i++) grat.push(fn(i / 128), fn((i + 1) / 128)); };
    for (let lon = 0; lon < 180; lon += 15) { const a = (lon * Math.PI) / 180; circ((u) => { const t = u * Math.PI * 2; return new THREE.Vector3(Math.cos(t) * Math.cos(a) * R, Math.sin(t) * R, Math.cos(t) * Math.sin(a) * R); }); }
    for (let lat = -75; lat <= 75; lat += 15) { const y = Math.sin((lat * Math.PI) / 180) * R, r = Math.cos((lat * Math.PI) / 180) * R; circ((u) => { const t = u * Math.PI * 2; return new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r); }); }
    add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(grat), lineM(CY, 0.3)), spin);
    const CONT = [[0.6, 0.35, 0.55], [-1.6, 0.6, 0.5], [-1.2, -0.45, 0.42], [0.35, -0.3, 0.45], [1.9, 0.75, 0.62], [2.4, -0.55, 0.3], [-0.2, 1.15, 0.28]];
    const land = [], N = small ? 5000 : 9000;
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2, rr = Math.sqrt(1 - y * y), th = i * 2.399963;
      const lon = Math.atan2(Math.sin(th) * rr, Math.cos(th) * rr), lat = Math.asin(y);
      for (const [clon, clat, cr] of CONT) {
        const d = Math.acos(Math.min(1, Math.sin(lat) * Math.sin(clat) + Math.cos(lat) * Math.cos(clat) * Math.cos(lon - clon)));
        if (d < cr + 0.12 * Math.sin(lon * 7 + clat * 5) + 0.08 * Math.cos(lat * 9 - clon * 3)) { land.push(Math.cos(th) * rr * R * 1.005, y * R * 1.005, Math.sin(th) * rr * R * 1.005); break; }
      }
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(land, 3));
    add(new THREE.Points(lg, new THREE.PointsMaterial({ color: CY, size: 0.03, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending })), spin);
    const fres = (c, k, a) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: k, uniforms: { c: { value: c } },
      vertexShader: "varying vec3 n; varying vec3 v; void main(){ n = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); v = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }",
      fragmentShader: `uniform vec3 c; varying vec3 n; varying vec3 v; void main(){ float f = pow(1.0 - abs(dot(n, v)), ${a[0].toFixed(1)}); gl_FragColor = vec4(c, ${a[1].toFixed(2)} + f * ${a[2].toFixed(2)}); }`,
    });
    add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.18, 64, 32), fres(CY, THREE.BackSide, [2.6, 0, 0.34])), world);
    const meridian = add(new THREE.Mesh(new THREE.TorusGeometry(R * 1.1, 0.012, 8, 200), glow(CY, 0.85)), world); meridian.rotation.y = Math.PI / 2 - 0.5;
    const orbit = add(new THREE.Mesh(new THREE.TorusGeometry(R * 1.28, 0.008, 8, 200), glow(MI, 0.7)), world); orbit.rotation.set(1.25, 0.45, 0);
    const bead = add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), glow(WH)), orbit);

    // ---- the hand, as in the YOALS mark
    const hand = add(new THREE.Group(), world);
    const fill = new THREE.MeshBasicMaterial({ color: 0x03202c, transparent: true, opacity: 0.9 });
    const rim = fres(CY, THREE.FrontSide, [1.6, 0.15, 0.95]);
    const wire = new THREE.MeshBasicMaterial({ color: CY, wireframe: true, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    const UP = new THREE.Vector3(0, 1, 0);
    const bone = (a, b, r) => {
      const d = new THREE.Vector3().subVectors(b, a), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
      const solid = new THREE.CylinderGeometry(r * 0.78, r, len, 16, 1), w = new THREE.CylinderGeometry(r * 0.8, r * 1.02, len, 8, 2, true);
      for (const [g, m] of [[solid, fill], [solid, rim], [w, wire]]) { const mesh = add(new THREE.Mesh(g, m), hand); mesh.position.copy(a).addScaledVector(d, 0.5); mesh.quaternion.copy(q); }
      for (const p of [a, b]) { const jg = new THREE.SphereGeometry(r * 1.32, 16, 12); for (const m of [fill, rim]) add(new THREE.Mesh(jg, m), hand).position.copy(p); }
    };
    const sph = (polar, az, dist) => new THREE.Vector3(Math.sin(polar) * Math.cos(az) * dist, Math.cos(polar) * dist, Math.sin(polar) * Math.sin(az) * dist);
    const deg = (d) => (d * Math.PI) / 180;
    const WRIST = new THREE.Vector3(0, -R - 0.66, 0.12);
    for (const [az, kp, tp, r] of [[deg(-6), 156, 70, 0.072], [deg(28), 158, 58, 0.08], [deg(62), 160, 62, 0.08], [deg(150), 158, 60, 0.078], [deg(184), 156, 72, 0.07]]) {
      const pts = [];
      for (let k = 0; k <= 3; k++) pts.push(sph(deg(kp + (tp - kp) * (k / 3)), az + Math.sin(k * 0.7) * 0.06, R + 0.2 - k * 0.04));
      bone(WRIST.clone().add(new THREE.Vector3(Math.cos(az) * 0.14, 0.12, Math.sin(az) * 0.1)), pts[0], r * 1.08);
      bone(pts[0], pts[1], r); bone(pts[1], pts[2], r * 0.9); bone(pts[2], pts[3], r * 0.8);
    }
    { const az = deg(112), b0 = sph(deg(164), az, R + 0.34), p1 = sph(deg(140), az, R + 0.2), tip = sph(deg(118), az, R + 0.12);
      bone(WRIST.clone().add(new THREE.Vector3(-0.14, 0.06, 0.06)), b0, 0.095); bone(b0, p1, 0.088); bone(p1, tip, 0.074); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, g = new THREE.SphereGeometry(0.1 + (i % 3) * 0.015, 14, 10); for (const m of [fill, rim]) add(new THREE.Mesh(g, m), hand).position.copy(WRIST).add(new THREE.Vector3(Math.cos(a) * 0.19, -0.02 + (i % 2) * 0.1, Math.sin(a) * 0.14)); }
    bone(WRIST.clone().add(new THREE.Vector3(-0.1, -0.1, 0)), new THREE.Vector3(-0.12, SEA_Y, 0.05), 0.105);
    bone(WRIST.clone().add(new THREE.Vector3(0.11, -0.12, 0)), new THREE.Vector3(0.16, SEA_Y, -0.02), 0.09);
    const PALM = new THREE.Vector3(0, -R - 0.3, 0.3);

    // ---------------- effects: each fades in with its chapter weight (w) and plays with t
    const FX = {};
    const surf = (lat, lon, r = R) => { const la = deg(lat), lo = deg(lon); return new THREE.Vector3(Math.cos(la) * Math.cos(lo) * r, Math.sin(la) * r, Math.cos(la) * Math.sin(lo) * r); };
    const fade = (group, w) => { group.visible = w > 0.01; group.traverse((o) => { if (o.material && o.material.userData.o !== undefined) o.material.opacity = o.material.userData.o * w; }); };
    const mat = (c, o) => { const m = glow(c, o); m.userData.o = o; return m; };
    const lmat = (c, o) => { const m = lineM(c, o); m.userData.o = o; return m; };

    // trade: a token coin in front of the palm, with a buy arc going out and a sell arc coming back
    FX.trade = (() => {
      const g = add(new THREE.Group());
      const coin = add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 40), mat(CY, 0.35)), g); coin.rotation.x = Math.PI / 2;
      add(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.02, 8, 48), mat(MI, 0.9)), coin).rotation.x = Math.PI / 2;
      const A = new THREE.Vector3(0.5, -0.9, 2.1), B = new THREE.Vector3(2.9, 1.0, 2.0);
      const buy = new THREE.QuadraticBezierCurve3(A, new THREE.Vector3(2.4, 2.4, 2.6), B), sell = new THREE.QuadraticBezierCurve3(B, new THREE.Vector3(2.4, -1.4, 2.8), A);
      add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(buy.getPoints(40)), lmat(MI, 0.8)), g);
      add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(sell.getPoints(40)), lmat(CY, 0.8)), g);
      const pk = [0, 1].map((k) => add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), mat(k ? CY : MI, 1)), g));
      return { g, update(w, t) { fade(g, w); coin.position.copy(B); coin.rotation.z = t * 1.2; const u = (t * 0.35) % 1; pk[0].position.copy(buy.getPoint(u)); pk[1].position.copy(sell.getPoint(u)); } };
    })();
    // scan: a ring sweeping the globe from pole to pole
    FX.scan = (() => {
      const g = add(new THREE.Group(), world);
      const ring = add(new THREE.Mesh(new THREE.TorusGeometry(R * 1.04, 0.025, 8, 160), mat(MI, 1)), g); ring.rotation.x = Math.PI / 2;
      const disc = add(new THREE.Mesh(new THREE.CircleGeometry(R * 1.04, 96), mat(MI, 0.08)), g); disc.rotation.x = -Math.PI / 2;
      return { g, update(w, t) { fade(g, w); const y = Math.sin(t * 1.1) * R * 0.92, s = Math.sqrt(Math.max(0, 1 - (y / (R * 1.04)) ** 2)); ring.position.y = disc.position.y = y; ring.scale.set(s, s, 1); disc.scale.set(s, s, 1); } };
    })();
    // pins: findings on the globe, popping up one by one (red, amber, mint)
    const pinsFx = (list) => {
      const g = add(new THREE.Group(), spin), pins = [];
      list.forEach(([lat, lon, c], i) => {
        const p = add(new THREE.Group(), g), at = surf(lat, lon);
        p.position.copy(at); p.quaternion.setFromUnitVectors(UP, at.clone().normalize());
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 6), mat(c, 0.9)), p).position.y = 0.3;
        add(new THREE.Mesh(new THREE.OctahedronGeometry(0.09), mat(c, 1)), p).position.y = 0.66;
        add(new THREE.Mesh(new THREE.RingGeometry(0.08, 0.13, 24), mat(c, 0.7)), p).rotation.x = -Math.PI / 2;
        p.userData.i = i; pins.push(p);
      });
      return { g, update(w, t, lt) { fade(g, w); pins.forEach((p) => { const s = Math.min(1, Math.max(0.001, lt * 5 - p.userData.i * 0.6)); p.scale.setScalar(s); }); } };
    };
    FX.pins = pinsFx([[35, 20, RE], [-10, 60, AM], [15, -40, MI], [50, -100, AM], [-30, 150, RE], [5, 110, MI]]);
    FX.pins3 = pinsFx([[30, 30, MI], [30, 30, MI], [-15, 140, CY], [-15, 140, CY], [45, -110, AM], [45, -110, AM]]);
    // swarm: holders as a cloud of dots around the globe; a few bundled wallets linked in red
    FX.swarm = (() => {
      const g = add(new THREE.Group(), world), M = 260, pos = [], links = [];
      for (let i = 0; i < M; i++) { const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = R * (1.5 + rnd() * 1.3), s = Math.sqrt(1 - u * u); pos.push(Math.cos(a) * s * r, u * r * 0.7, Math.sin(a) * s * r); }
      const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      add(new THREE.Points(pg, Object.assign(new THREE.PointsMaterial({ color: CY, size: 0.07, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }), { userData: { o: 0.9 } })), g);
      const hub = new THREE.Vector3(R * 1.9, R * 0.5, R * 0.9);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), mat(RE, 1)), g).position.copy(hub);
      for (let i = 0; i < 7; i++) { const p = hub.clone().add(new THREE.Vector3((rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 1.6)); links.push(hub, p); add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(RE, 1)), g).position.copy(p); }
      add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(links), lmat(RE, 0.8)), g);
      return { g, update(w, t) { fade(g, w); g.rotation.y = t * 0.08; } };
    })();
    // gauge: a ring around the globe that fills to a value (the score, or the day's budget)
    const gauges = {};
    FX.gauge = (() => {
      const g = add(new THREE.Group(), world);
      const bg = add(new THREE.Mesh(new THREE.TorusGeometry(R * 1.55, 0.04, 8, 200), mat(new THREE.Color("#1b4d60"), 1)), g);
      for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; const tk = add(new THREE.Mesh(new THREE.BoxGeometry(0.03, i % 5 ? 0.12 : 0.24, 0.03), mat(CY, 0.7)), g); tk.position.set(Math.cos(a) * R * 1.72, Math.sin(a) * R * 1.72, 0); tk.rotation.z = a - Math.PI / 2; }
      let arc = null, last = -1;
      const set = (f, col) => { if (Math.abs(f - last) < 0.004) return; last = f; if (arc) { g.remove(arc); arc.geometry.dispose(); } arc = add(new THREE.Mesh(new THREE.TorusGeometry(R * 1.55, 0.075, 8, 200, Math.max(0.001, f) * Math.PI * 2), mat(col, 1)), g); arc.rotation.z = Math.PI / 2; };
      return { g, update(w, t, lt, ch) { fade(g, w); const target = (ch && ch.gauge) || 0.7; const v = target * Math.min(1, lt * 1.6); set(v, target > 0.79 ? MI : target > 0.54 ? AM : CY); if (arc) arc.material.opacity = w; g.lookAt(camera.position); } };
    })();
    // orbit: tokens (or agents) circling the world on tilted orbits
    FX.orbit = (() => {
      const g = add(new THREE.Group(), world), items = [];
      for (let i = 0; i < 16; i++) {
        const o = add(new THREE.Group(), g); o.rotation.set(rnd() * Math.PI, rnd() * Math.PI, 0);
        const r = R * (1.45 + rnd() * 0.9);
        add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.004, 4, 120), mat(CY, 0.25)), o);
        const tok = add(new THREE.Mesh(new THREE.OctahedronGeometry(0.08 + rnd() * 0.06), mat(i % 5 === 0 ? AM : i % 3 ? CY : MI, 1)), o);
        items.push({ tok, r, sp: 0.2 + rnd() * 0.4, ph: rnd() * 6 });
      }
      return { g, update(w, t) { fade(g, w); items.forEach((it) => { const a = t * it.sp + it.ph; it.tok.position.set(Math.cos(a) * it.r, Math.sin(a) * it.r, 0); }); } };
    })();
    // threads: lines from the globe out to contracts around it (approvals, API calls); red ones can be cut
    FX.threads = (() => {
      const g = add(new THREE.Group(), world), th = [];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.3, y = (rnd() - 0.5) * 2.4, end = new THREE.Vector3(Math.cos(a) * 4.6, y, Math.sin(a) * 4.6);
        const start = end.clone().normalize().multiplyScalar(R * 1.02), mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 1.1, 0));
        const red = i % 3 === 0, curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const line = add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)), lmat(red ? RE : CY, 0.75)), g);
        const node = add(new THREE.Mesh(new THREE.OctahedronGeometry(0.16), mat(red ? RE : MI, 1)), g); node.position.copy(end);
        const pk = add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(WH, 1)), g);
        th.push({ line, node, pk, curve, red, ph: rnd() });
      }
      return { g, update(w, t, lt, ch) {
        fade(g, w);
        th.forEach((x) => {
          x.pk.position.copy(x.curve.getPoint((t * 0.3 + x.ph) % 1));
          if (ch && ch.cut && x.red) { const k = Math.max(0, 1 - lt * 1.8); x.line.material.opacity = 0.75 * w * k; x.node.material.opacity = w * k; x.pk.visible = k > 0.1; }
        });
      } };
    })();
    // sparks: new launches rising from the surface of the world
    FX.sparks = (() => {
      const g = add(new THREE.Group(), spin), S = 120, pos = new Float32Array(S * 3), seeds = [];
      for (let i = 0; i < S; i++) seeds.push({ at: surf((rnd() - 0.5) * 140, rnd() * 360), sp: 0.3 + rnd() * 0.7, ph: rnd() });
      const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      add(new THREE.Points(pg, Object.assign(new THREE.PointsMaterial({ color: MI, size: 0.09, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }), { userData: { o: 1 } })), g);
      return { g, update(w, t) { fade(g, w); seeds.forEach((s, i) => { const u = (t * s.sp * 0.25 + s.ph) % 1, p = s.at.clone().multiplyScalar(1 + u * 0.9); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; }); pg.attributes.position.needsUpdate = true; } };
    })();
    // routes: arcs over the world between pools, with a winning route in mint
    FX.routes = (() => {
      const g = add(new THREE.Group(), world), rs = [];
      const pts = [[20, -30], [40, 60], [-10, 120], [-30, -100], [10, 170]];
      const from = surf(-5, 20, R * 1.01);
      pts.forEach(([la, lo], i) => {
        const to = surf(la, lo, R * 1.01), mid = from.clone().add(to).normalize().multiplyScalar(R * (1.5 + i * 0.1));
        const curve = new THREE.QuadraticBezierCurve3(from, mid, to), best = i === 1;
        add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(50)), lmat(best ? MI : CY, best ? 1 : 0.35)), g);
        add(new THREE.Mesh(new THREE.SphereGeometry(best ? 0.1 : 0.06, 10, 8), mat(best ? MI : CY, 1)), g).position.copy(to);
        const pk = add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(WH, 1)), g);
        rs.push({ curve, pk, ph: i * 0.2 });
      });
      return { g, update(w, t) { fade(g, w); rs.forEach((r) => r.pk.position.copy(r.curve.getPoint((t * 0.35 + r.ph) % 1))); } };
    })();
    // shield: a geodesic cage around the world (the Guard); turns amber when frozen
    FX.shield = (() => {
      const g = add(new THREE.Group(), world);
      const geo = new THREE.IcosahedronGeometry(R * 1.75, 2);
      const edges = add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), lmat(CY, 0.55)), g);
      const skin = add(new THREE.Mesh(geo, mat(CY, 0.05)), g);
      return { g, edges, skin, update(w, t) { fade(g, w); g.rotation.y = t * 0.05; } };
    })();
    // agent: a small drone outside the shield with its key line to the world
    FX.agent = (() => {
      const g = add(new THREE.Group(), world), dr = add(new THREE.Group(), g);
      add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 1), mat(WH, 0.95)), dr);
      const ring = add(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.02, 8, 40), mat(MI, 1)), dr); ring.rotation.x = Math.PI / 2;
      const key = add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(3.2, 1.4, 1.4), new THREE.Vector3(1.6, 0.7, 0.7)]), lmat(MI, 0.9)), g);
      return { g, update(w, t) { fade(g, w); dr.position.set(3.2, 1.4 + Math.sin(t * 1.5) * 0.12, 1.4); ring.rotation.z = t; } };
    })();
    // blocked: trades leaving the world; small ones pass the shield, a big one bounces and turns red
    FX.blocked = (() => {
      const g = add(new THREE.Group(), world), list = [];
      for (let i = 0; i < 6; i++) { const big = i === 2 || i === 5, dir = new THREE.Vector3(Math.cos(i * 1.1), Math.sin(i * 0.7) * 0.5, Math.sin(i * 1.1)).normalize(); list.push({ dir, big, m: add(new THREE.Mesh(new THREE.SphereGeometry(big ? 0.17 : 0.08, 12, 8), mat(MI, 1)), g), ph: i / 6 }); }
      return { g, update(w, t) { fade(g, w); list.forEach((b) => { const u = (t * 0.3 + b.ph) % 1; const limit = R * 1.72; let d = R * 1.05 + u * 4; if (b.big && d > limit) d = limit - (d - limit) * 0.4; b.m.position.copy(b.dir).multiplyScalar(d); b.m.material.color.copy(b.big && u * 4 + R * 1.05 > limit ? RE : MI); }); } };
    })();
    // freeze: the whole world stops and the shield turns amber; a coin rides home to the owner
    FX.freeze = (() => {
      const g = add(new THREE.Group(), world);
      const owner = add(new THREE.Mesh(new THREE.OctahedronGeometry(0.32), mat(WH, 1)), g); owner.position.set(-4.2, 1.6, 0.8);
      const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-1.6, 0.4, 0.3), new THREE.Vector3(-3.2, 2.6, 0.6), owner.position.clone());
      add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(path.getPoints(40)), lmat(AM, 0.9)), g);
      const coin = add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 24), mat(AM, 1)), g); coin.rotation.z = Math.PI / 2;
      return { g, update(w, t) { fade(g, w); coin.position.copy(path.getPoint((t * 0.4) % 1)); owner.rotation.y = t; } };
    })();

    // ---- chapter weights, camera
    const HERO_CAM = [[0, -0.6, 13.5], [0, 3.9, 0]]; // the world rises from below the page name
    const keys = [HERO_CAM, ...story.chapters.map((c) => c.cam)].map(([p, t]) => {
      const P = new THREE.Vector3(...p), T = new THREE.Vector3(...t);
      if (t !== HERO_CAM[1]) P.sub(T).multiplyScalar(small ? 1.7 : 1.3).add(T); // chapters: step back so the whole world fits
      if (small && t !== HERO_CAM[1]) { P.y -= 2.2; T.y -= 2.2; } // phones: lift the world above the card at the bottom
      return { P, T };
    });
    const ease = (x) => x * x * (3 - 2 * x);
    const tmpP = new THREE.Vector3(), tmpT = new THREE.Vector3();
    function size() {
      const w = stage.clientWidth, h = stage.clientHeight;
      renderer.setSize(w, h, false); composer.setSize(w, h);
      camera.aspect = w / Math.max(h, 1);
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
    }
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), small ? 0.55 : 0.7, 0.45, 0.2);
    composer.addPass(bloom); composer.addPass(new OutputPass());
    size(); addEventListener("resize", size);
    let visible = true;
    new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(root);
    const clock = new THREE.Clock();
    let sp = progress(), freezeT = 0, wt = 0;
    const fxNames = Object.keys(FX);
    (function frame() {
      requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      sp += (progress() - sp) * Math.min(1, dt * 6);
      const p = sp;
      // camera between chapter keys; on wide screens the world sits right of the card
      const i = Math.min(Math.floor(p), keys.length - 2), f = ease(Math.min(Math.max(p - i, 0), 1));
      tmpP.lerpVectors(keys[i].P, keys[i + 1].P, f); tmpT.lerpVectors(keys[i].T, keys[i + 1].T, f);
      const wide = stage.clientWidth > 900, side = wide ? Math.min(1, p) * 1.3 : 0;
      camera.position.copy(tmpP); camera.lookAt(tmpT);
      camera.translateX(-side); // shift the view so the globe sits to the right of the card
      // which effects are on, and how strongly: each chapter lists its fx; weight peaks at the chapter
      const weights = Object.fromEntries(fxNames.map((n) => [n, 0]));
      let freezeW = 0;
      story.chapters.forEach((c, k) => {
        const w = Math.max(0, 1 - Math.abs(p - (k + 1)) * 1.6);
        c.fx.forEach((n) => { if (n === "freeze") freezeW = Math.max(freezeW, w); weights[n] = Math.max(weights[n], w); });
      });
      // time slows to a stop while frozen (Guard IV)
      const speed = reduce ? 0 : 1 - freezeW;
      wt += dt * speed; freezeT += dt;
      spin.rotation.y += dt * 0.12 * speed;
      world.position.y = Math.sin(wt * 0.7) * 0.06;
      bead.position.set(Math.cos(wt * 0.8) * R * 1.28, Math.sin(wt * 0.8) * R * 1.28, 0);
      const cur = story.chapters[Math.min(story.chapters.length - 1, Math.max(0, Math.round(p) - 1))];
      fxNames.forEach((n) => {
        const k = story.chapters.findIndex((c) => c.fx.includes(n) && Math.abs(p - (story.chapters.indexOf(c) + 1)) < 0.75);
        const lt = k >= 0 ? Math.min(Math.max(p - k - 0.5, 0), 1) : 0;
        FX[n].update(weights[n], n === "freeze" ? freezeT : wt, lt, k >= 0 ? story.chapters[k] : cur);
      });
      // the shield turns amber when frozen
      FX.shield.edges.material.color.lerpColors(CY, AM, freezeW);
      FX.shield.skin.material.color.lerpColors(CY, AM, freezeW);
      // the sea breathes
      const sa = seaG.attributes.position.array, ts = wt * 0.8;
      for (let k = 0; k < sa.length; k += 3) sa[k + 1] = seaBase[k + 1] + Math.sin(seaBase[k] * 0.5 + ts) * 0.12 + Math.cos(seaBase[k + 2] * 0.4 + ts * 0.8) * 0.12;
      seaG.attributes.position.needsUpdate = true;
      pool.scale.setScalar(1 + Math.sin(wt * 1.5) * 0.05);
      composer.render();
    })();
    document.documentElement.classList.add("j3d-on");
  }
}
