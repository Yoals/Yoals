/* Shared YOALS site footer. Any page with <footer id="site-footer"></footer> gets it. */
(function () {
  "use strict";
  const el = document.getElementById("site-footer");
  if (!el) return;
  const cols = [
    ["Product", [["Check", "check.html"], ["Wallet Scan", "scan.html"], ["Launches", "launches.html"], ["Swap", "swap.html"], ["Guard", "guard.html"], ["$YOALS", "token.html"], ["Watchlist", "watchlist.html"], ["API & MCP", "docs.html#api"]]],
    ["Resources", [["Docs", "docs.html"], ["Stats", "stats.html"], ["Status & changelog", "status.html"], ["Contracts", "contracts.html"], ["Agent skill file", "skill.md"]]],
    ["Legal", [["Terms", "terms.html"], ["Privacy", "privacy.html"], ["Risk disclosure", "terms.html#risk"], ["Verify contracts", "contracts.html#verify"]]],
  ];
  // YOALS's own accounts. Paste each link when the account exists; until then the icon shows as "soon".
  const SOCIAL = [
    ["X", "https://x.com/yoalsagent", '<path d="M17.8 2.5h3.3l-7.2 8.2 8.5 11.3h-6.6l-5.2-6.8-6 6.8H1.3l7.7-8.8L.8 2.5h6.8l4.7 6.2 5.5-6.2zm-1.2 17.5h1.8L6.9 4.4H5z"/>'],
    ["GitHub", "https://github.com/Yoals/Yoals", '<path d="M12 1.5a10.5 10.5 0 0 0-3.3 20.5c.5.1.7-.2.7-.5v-1.8c-2.9.6-3.5-1.4-3.5-1.4-.5-1.2-1.2-1.5-1.2-1.5-1-.7.1-.7.1-.7 1 .1 1.6 1.1 1.6 1.1.9 1.6 2.5 1.2 3.1.9.1-.7.4-1.2.7-1.4-2.3-.3-4.8-1.2-4.8-5.2 0-1.1.4-2.1 1.1-2.8-.1-.3-.5-1.4.1-2.8 0 0 .9-.3 2.9 1.1a10 10 0 0 1 5.2 0c2-1.4 2.9-1.1 2.9-1.1.6 1.4.2 2.5.1 2.8.7.8 1.1 1.7 1.1 2.8 0 4-2.5 4.9-4.8 5.2.4.3.7 1 .7 1.9v2.9c0 .3.2.6.7.5A10.5 10.5 0 0 0 12 1.5z"/>'],
  ];
  if (!document.getElementById("sf-social-css")) {
    const st = document.createElement("style");
    st.id = "sf-social-css";
    st.textContent = ".sf-social{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}.sf-social a,.sf-social span{display:inline-flex;align-items:center;gap:8px;padding:7px 12px;border:1px solid var(--rule);border-radius:999px;font:500 12.5px var(--f-mono);color:var(--ink);text-decoration:none}.sf-social a:hover{border-color:var(--ink-2)}.sf-social svg{width:15px;height:15px;fill:currentColor}.sf-social span{color:var(--ink-2);cursor:default}.sf-social small{font-size:11px;opacity:.75}";
    document.head.appendChild(st);
  }
  const social = SOCIAL.map(([name, url, path]) => {
    const icon = `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
    return url.startsWith("https://")
      ? `<a href="${url}" target="_blank" rel="noopener" aria-label="YOALS on ${name}">${icon}${name}</a>`
      : `<span title="YOALS on ${name}: coming soon">${icon}${name} <small>soon</small></span>`;
  }).join("");
  const here = location.pathname.split("/").pop() || "index.html";
  const link = ([t, h]) => {
    const ext = /^https?:/.test(h);
    const cur = !ext && h.split("#")[0] === here.replace(/^$/, "index.html") ? ' aria-current="page"' : "";
    return `<li><a href="${h}"${ext ? ' target="_blank" rel="noopener"' : ""}${cur}>${t}${ext ? " ↗" : ""}</a></li>`;
  };
  el.className = "sitefoot";
  el.innerHTML = `
    <div class="sf-in">
      <div class="sf-brand">
        <a class="sf-logo" href="index.html"><span class="logo" aria-hidden="true"></span>YOALS</a>
        <p>The safety layer for onchain agents on Elysium: token checks, wallet scans and guarded agent wallets.</p>
        <a class="sf-badge" href="contracts.html#verify"><span class="dot"></span>Official contract addresses ↗</a>
        <div class="sf-social">${social}</div>
      </div>
      ${cols.map(([h, items]) => `<nav class="sf-col" aria-label="${h}"><h2>${h}</h2><ul>${items.map(link).join("")}</ul></nav>`).join("")}
    </div>
    <div class="sf-bottom">
      <span>© ${new Date().getFullYear()} YOALS</span>
      <span>Experimental software. Not investment advice.</span>
    </div>`;
})();
