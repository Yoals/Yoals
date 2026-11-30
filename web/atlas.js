// YOALS Atlas: the landing page is one 3D world (Three.js), drawn as a blue hologram.
// In the centre, the YOALS mark: a bone hand holding the world. Around it a city of data towers;
// eight of them are doors into the app (Check, Wallet Scan, Launches, Swap, Guard, Docs, Stats, Contracts).
// Click (or tap) a door tower, or its label, to enter. The labels are real links, so the page also works
// with a keyboard, a screen reader, or without WebGL (see the fallback list in index.html).
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const canvas = document.getElementById("atlas");
const labelsBox = document.getElementById("atlas-labels");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = Math.min(innerWidth, innerHeight) < 700;
const portrait = innerHeight > innerWidth;

const DOORS = [
  { name: "CHECK", sub: "Token scanner", href: "check.html" },
  { name: "WALLET SCAN", sub: "Tokens & approvals", href: "scan.html" },
  { name: "LAUNCHES", sub: "New on Elysium", href: "launches.html" },
  { name: "SWAP", sub: "Checked before you buy", href: "swap.html" },
  { name: "GUARD", sub: "Agent wallets", href: "guard.html" },
  { name: "$YOALS", sub: "The YOALS token", href: "token.html" },
  { name: "DOCS", sub: "API · MCP · skill", href: "docs.html" },
  { name: "STATS", sub: "Live numbers", href: "stats.html" },
  { name: "CONTRACTS", sub: "Verified code", href: "contracts.html" },
];

function webglOK() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (_) { return false; }
}
if (canvas && webglOK()) {
  try { start(); } catch (e) { console.error(e); document.documentElement.classList.add("no-atlas"); }
} else document.documentElement.classList.add("no-atlas");

function start() {
  const CYAN = new THREE.Color("#22E4FF");
  const CYAN_SOFT = new THREE.Color("#0E7C99");
  const DEEP = new THREE.Color("#06303F");
  const MINT = new THREE.Color("#3DFFB4");
  const WHITE = new THREE.Color("#E6FDFF");
  const BG = new THREE.Color("#010408");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75));
  renderer.setClearColor(BG, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(BG, small ? 0.028 : 0.024);

  const camera = new THREE.PerspectiveCamera(portrait ? 62 : 48, 1, 0.1, 200);
  camera.position.set(portrait ? 0 : 2, portrait ? 16 : 10.5, portrait ? 34 : 25);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 3.2, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 7;
  controls.maxDistance = 42;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minPolarAngle = Math.PI * 0.12;
  controls.autoRotate = !reduce;
  controls.autoRotateSpeed = 0.4;
  let idleTimer = 0;
  controls.addEventListener("start", () => { controls.autoRotate = false; clearTimeout(idleTimer); });
  controls.addEventListener("end", () => { clearTimeout(idleTimer); if (!reduce) idleTimer = setTimeout(() => (controls.autoRotate = true), 6000); });

  const add = (o) => (scene.add(o), o);
  const lineMat = (c, o) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending });
  const holo = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending });

  // ---------------- the world
  const R = 1.7, S = 1.75, GLOBE_Y = 2.6 * 1.75 + 0.2; // S: the whole hand-and-world is drawn larger than life
  const world = add(new THREE.Group()); world.position.y = GLOBE_Y; world.scale.setScalar(S);
  const globe = new THREE.Group(); globe.rotation.z = 0.41; world.add(globe);
  globe.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.98, 48, 32),
    new THREE.MeshBasicMaterial({ color: 0x020d13, transparent: true, opacity: 0.92 })));
  const grat = [];
  const circle = (fn, n = 96) => { for (let i = 0; i < n; i++) grat.push(fn(i / n), fn((i + 1) / n)); };
  for (let lon = 0; lon < 180; lon += 15) {
    const a = (lon * Math.PI) / 180;
    circle((u) => { const t = u * Math.PI * 2; return new THREE.Vector3(Math.cos(t) * Math.cos(a) * R, Math.sin(t) * R, Math.cos(t) * Math.sin(a) * R); });
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = Math.sin((lat * Math.PI) / 180) * R, r = Math.cos((lat * Math.PI) / 180) * R;
    circle((u) => { const t = u * Math.PI * 2; return new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r); });
  }
  globe.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(grat), lineMat(CYAN, 0.28)));
  // land: dots grouped into a few stylised continents (not a real map)
  const CONT = [[0.6, 0.35, 0.55], [-1.6, 0.6, 0.5], [-1.2, -0.45, 0.42], [0.35, -0.3, 0.45], [1.9, 0.75, 0.62], [2.4, -0.55, 0.3], [-0.2, 1.15, 0.28]];
  const land = [];
  const N_DOTS = small ? 3000 : 6000;
  for (let i = 0; i < N_DOTS; i++) {
    const y = 1 - (i / (N_DOTS - 1)) * 2, rr = Math.sqrt(1 - y * y), th = i * 2.399963;
    const lon = Math.atan2(Math.sin(th) * rr, Math.cos(th) * rr), lat = Math.asin(y);
    for (const [clon, clat, cr] of CONT) {
      const d = Math.acos(Math.min(1, Math.sin(lat) * Math.sin(clat) + Math.cos(lat) * Math.cos(clat) * Math.cos(lon - clon)));
      if (d < cr + 0.12 * Math.sin(lon * 7 + clat * 5) + 0.08 * Math.cos(lat * 9 - clon * 3)) {
        land.push(Math.cos(th) * rr * R * 1.005, y * R * 1.005, Math.sin(th) * rr * R * 1.005); break;
      }
    }
  }
  const landGeo = new THREE.BufferGeometry(); landGeo.setAttribute("position", new THREE.Float32BufferAttribute(land, 3));
  globe.add(new THREE.Points(landGeo, new THREE.PointsMaterial({ color: CYAN, size: small ? 0.04 : 0.032, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending })));
  // halo
  world.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.2, 48, 32), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { c: { value: CYAN } },
    vertexShader: "varying vec3 n; varying vec3 v; void main(){ n = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); v = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }",
    fragmentShader: "uniform vec3 c; varying vec3 n; varying vec3 v; void main(){ float f = pow(1.0 - abs(dot(n, v)), 2.6); gl_FragColor = vec4(c, f * 0.38); }",
  })));
  // the core: a bright point inside the globe, and orbit rings around it
  const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: WHITE, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  coreGlow.scale.setScalar(1.3); world.add(coreGlow);
  const rings = [];
  for (const [rx, ry, rad] of [[Math.PI / 2, 0, 1.22], [1.1, 0.5, 1.32], [2.0, -0.6, 1.42]]) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(R * rad, 0.008, 6, 180), holo(rad > 1.3 ? MINT : CYAN, 0.75));
    m.rotation.set(rx, ry, 0); world.add(m); rings.push(m);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), holo(WHITE, 1));
    m.add(bead); m.userData.bead = bead; m.userData.r = R * rad;
  }

  // ---------------- the hand, as a wireframe hologram
  const hand = new THREE.Group(); world.add(hand);
  const wire = new THREE.MeshBasicMaterial({ color: CYAN, wireframe: true, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
  const fill = new THREE.MeshBasicMaterial({ color: 0x031a24, transparent: true, opacity: 0.55, depthWrite: false });
  const UP = new THREE.Vector3(0, 1, 0);
  function bone(a, b, r) {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const g = new THREE.CylinderGeometry(r * 0.8, r, len, 8, 3, true);
    for (const mat of [wire, fill]) {
      const m = new THREE.Mesh(g, mat);
      m.position.copy(a).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(UP, d.clone().normalize());
      hand.add(m);
    }
    for (const p of [a, b]) {
      const jg = new THREE.IcosahedronGeometry(r * 1.35, 1);
      const j = new THREE.Mesh(jg, wire); j.position.copy(p); hand.add(j);
      const jf = new THREE.Mesh(jg, fill); jf.position.copy(p); hand.add(jf);
    }
  }
  const sph = (polar, az, dist) => new THREE.Vector3(Math.sin(polar) * Math.cos(az) * dist, Math.cos(polar) * dist, Math.sin(polar) * Math.sin(az) * dist);
  const deg = (d) => (d * Math.PI) / 180;
  const WRIST = new THREE.Vector3(0, -R - 0.66, 0.12);
  for (const [az, tipPolar, r] of [[deg(8), deg(74), 0.075], [deg(38), deg(64), 0.083], [deg(142), deg(64), 0.083], [deg(172), deg(72), 0.075]]) {
    const knuckle = sph(deg(160), az, R + 0.22);
    const p1 = sph(deg(136), az, R + 0.14), p2 = sph(deg(110), az, R + 0.11), tip = sph(tipPolar, az, R + 0.08);
    bone(WRIST.clone().add(new THREE.Vector3(Math.cos(az) * 0.1, 0.1, Math.sin(az) * 0.08)), knuckle, r * 1.05);
    bone(knuckle, p1, r); bone(p1, p2, r * 0.9); bone(p2, tip, r * 0.8);
  }
  {
    const az = deg(104);
    const base = sph(deg(162), az, R + 0.34), p1 = sph(deg(138), az, R + 0.18), tip = sph(deg(114), az, R + 0.11);
    bone(WRIST.clone().add(new THREE.Vector3(-0.12, 0.08, 0)), base, 0.09); bone(base, p1, 0.085); bone(p1, tip, 0.07);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1 + (i % 3) * 0.015, 1), wire);
    m.position.copy(WRIST).add(new THREE.Vector3(Math.cos(a) * 0.19, -0.02 + (i % 2) * 0.1, Math.sin(a) * 0.14));
    hand.add(m);
  }
  const ARM_END = -GLOBE_Y / S + 0.02; // the forearm reaches the ground
  bone(WRIST.clone().add(new THREE.Vector3(-0.1, -0.1, 0)), new THREE.Vector3(-0.1, ARM_END, 0.05), 0.1);
  bone(WRIST.clone().add(new THREE.Vector3(0.11, -0.12, 0)), new THREE.Vector3(0.15, ARM_END, -0.02), 0.085);
  // a ring of light where the arm meets the ground
  const base = new THREE.Mesh(new THREE.RingGeometry(0.8, 0.88, 64), holo(CYAN, 0.8));
  base.rotation.x = -Math.PI / 2; base.position.y = 0.01; scene.add(base);
  const base2 = new THREE.Mesh(new THREE.RingGeometry(1.7, 1.74, 64), holo(CYAN, 0.35));
  base2.rotation.x = -Math.PI / 2; base2.position.y = 0.01; scene.add(base2);

  // ---------------- ground: a city grid
  const grid = new THREE.GridHelper(90, 90, CYAN_SOFT, DEEP);
  grid.material.transparent = true; grid.material.opacity = 0.55; grid.material.depthWrite = false;
  scene.add(grid);
  const radial = [];
  for (let r = 3; r <= 27; r += 4) for (let i = 0; i < 160; i++) {
    const a0 = (i / 160) * Math.PI * 2, a1 = ((i + 1) / 160) * Math.PI * 2;
    radial.push(new THREE.Vector3(Math.cos(a0) * r, 0.02, Math.sin(a0) * r), new THREE.Vector3(Math.cos(a1) * r, 0.02, Math.sin(a1) * r));
  }
  add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(radial), lineMat(CYAN, 0.12)));

  // ---------------- the city: background towers made of light and dotted "windows"
  const rnd = mulberry(7);
  const DOOR_R = portrait ? 9 : small ? 10.5 : 11.5;
  const doorAngle = (i) => (i / DOORS.length) * Math.PI * 2 + Math.PI / 2 + Math.PI / DOORS.length; // none stands straight in front of the hand
  const edgesPts = [], windows = [];
  const fillGeo = [];
  const FILLERS = small ? 70 : 150;
  for (let n = 0, tries = 0; n < FILLERS && tries < 3000; tries++) {
    const x = (rnd() - 0.5) * 56, z = (rnd() - 0.5) * 56, dist = Math.hypot(x, z);
    if (dist < 7 || dist > 30) continue;
    let near = false;
    for (let i = 0; i < DOORS.length; i++) { const a = doorAngle(i); if (Math.hypot(x - Math.cos(a) * DOOR_R, z - Math.sin(a) * DOOR_R) < 2.4) { near = true; break; } }
    if (near) continue;
    const w = 0.5 + rnd() * 1.1, d = 0.5 + rnd() * 1.1, h = 0.6 + Math.pow(rnd(), 2.2) * (dist < 14 ? 4 : 7);
    const box = new THREE.BoxGeometry(w, h, d); box.translate(x, h / 2, z);
    const e = new THREE.EdgesGeometry(box).attributes.position.array;
    for (let i = 0; i < e.length; i += 3) edgesPts.push(new THREE.Vector3(e[i], e[i + 1], e[i + 2]));
    fillGeo.push(box);
    for (let yy = 0.3; yy < h - 0.15; yy += 0.28) for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
      if (rnd() < 0.45) continue;
      const along = (k - 1) * w * 0.28;
      windows.push(x + along, yy, z + sx * (d / 2 + 0.01));
    }
    n++;
  }
  add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edgesPts), lineMat(CYAN, 0.2)));
  add(new THREE.Mesh(mergeBoxes(fillGeo), new THREE.MeshBasicMaterial({ color: 0x041820, transparent: true, opacity: 0.6, depthWrite: false })));
  const winGeo = new THREE.BufferGeometry(); winGeo.setAttribute("position", new THREE.Float32BufferAttribute(windows, 3));
  add(new THREE.Points(winGeo, new THREE.PointsMaterial({ color: CYAN, size: 0.04, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending })));

  // ---------------- the doors: eight tall towers, each a link into the app
  const CORE = new THREE.Vector3(0, GLOBE_Y, 0);
  const doors = [];
  const hitboxes = [];
  DOORS.forEach((door, i) => {
    const a = doorAngle(i);
    const x = Math.cos(a) * DOOR_R, z = Math.sin(a) * DOOR_R;
    const h = 4.6 + ((i * 7) % 5) * 0.55;
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    const box = new THREE.BoxGeometry(1.1, h, 1.1); box.translate(0, h / 2, 0);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), lineMat(CYAN, 0.9));
    const body = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0x062a38, transparent: true, opacity: 0.35, depthWrite: false }));
    // dotted window columns on all four sides
    const pts = [];
    for (let yy = 0.25; yy < h - 0.1; yy += 0.2) for (let side = 0; side < 4; side++) for (let k = -1; k <= 1; k++) {
      const off = k * 0.3, f = 0.56;
      const p = side === 0 ? [off, yy, f] : side === 1 ? [off, yy, -f] : side === 2 ? [f, yy, off] : [-f, yy, off];
      pts.push(...p);
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const dots = new THREE.Points(pg, new THREE.PointsMaterial({ color: CYAN, size: 0.05, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), new THREE.MeshBasicMaterial({ color: CYAN, wireframe: true }));
    cap.position.y = h + 0.65;
    const capCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), holo(WHITE, 0.95)); cap.add(capCore);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.02, 48), holo(CYAN, 0.6));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
    // a light pillar above the tower
    const beamUp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3, 6, 1, true), holo(CYAN, 0.5));
    beamUp.position.y = h + 2.3;
    g.add(body, edges, dots, cap, ring, beamUp);
    // link beam from the tower top to the core, with packets running along it
    const top = new THREE.Vector3(x, h + 0.65, z);
    const mid = top.clone().lerp(CORE, 0.5); mid.y += 2.4;
    const curve = new THREE.QuadraticBezierCurve3(top, mid, CORE);
    const beam = add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(48)), lineMat(CYAN, 0.38)));
    const packets = [0, 0.5].map((o) => { const p = add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), holo(WHITE, 1))); p.userData.o = o; return p; });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(1.8, h + 1.6, 1.8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(x, (h + 1.6) / 2, z); hit.userData.i = i; scene.add(hit); hitboxes.push(hit);
    const label = document.createElement("a");
    label.className = "door-tag"; label.href = door.href;
    label.innerHTML = `<b>${door.name}</b><span>${door.sub} →</span>`;
    label.addEventListener("pointerenter", () => setHover(i));
    label.addEventListener("pointerleave", () => setHover(-1));
    label.addEventListener("focus", () => setHover(i));
    label.addEventListener("blur", () => setHover(-1));
    labelsBox.appendChild(label);
    doors.push({ door, g, edges, body, dots, cap, ring, beam, packets, curve, top, label, lit: 0 });
  });

  // drifting data motes
  const MOTES = reduce ? 0 : small ? 220 : 520;
  const mp = new Float32Array(MOTES * 3);
  for (let i = 0; i < MOTES; i++) { mp[i * 3] = (rnd() - 0.5) * 50; mp[i * 3 + 1] = rnd() * 14; mp[i * 3 + 2] = (rnd() - 0.5) * 50; }
  const moteGeo = new THREE.BufferGeometry(); moteGeo.setAttribute("position", new THREE.BufferAttribute(mp, 3));
  add(new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: CYAN, size: 0.045, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })));

  // ---------------- hover and click
  let hover = -1;
  function setHover(i) {
    hover = i;
    canvas.style.cursor = i >= 0 ? "pointer" : "";
    doors.forEach((d, k) => d.label.classList.toggle("on", k === i));
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObjects(hitboxes, false)[0];
    return h ? h.object.userData.i : -1;
  }
  canvas.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") setHover(pick(e)); });
  canvas.addEventListener("pointerleave", () => setHover(-1));
  let down = null;
  canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const i = pick(e);
    if (i >= 0) enter(i);
  });
  function enter(i) {
    const d = doors[i];
    document.documentElement.classList.add("entering");
    setTimeout(() => { location.href = d.door.href; }, reduce ? 0 : 380);
  }
  doors.forEach((d, i) => d.label.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); enter(i);
  }));

  // ---------------- render
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), small ? 0.55 : 0.62, 0.45, 0.32);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  }
  size();
  addEventListener("resize", size);

  const v = new THREE.Vector3();
  const clock = new THREE.Clock();
  function frame() {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (!reduce) {
      globe.rotation.y += dt * 0.14;
      world.position.y = GLOBE_Y + Math.sin(t * 0.7) * 0.06;
      coreGlow.material.opacity = 0.45 + Math.sin(t * 2.2) * 0.15;
      rings.forEach((m, k) => { const a = t * (0.6 + k * 0.25); m.userData.bead.position.set(Math.cos(a) * m.userData.r, Math.sin(a) * m.userData.r, 0); });
      base.scale.setScalar(1 + ((t * 0.5) % 1) * 0.8); base.material.opacity = 0.8 * (1 - ((t * 0.5) % 1));
      const p = moteGeo.attributes.position;
      for (let i = 0; i < MOTES; i++) { let y = p.getY(i) + dt * 0.25; if (y > 14) y = 0; p.setY(i, y); }
      p.needsUpdate = true;
    }
    controls.update();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    doors.forEach((d, i) => {
      d.lit += ((i === hover ? 1 : 0) - d.lit) * Math.min(1, dt * 10);
      d.edges.material.opacity = 0.6 + d.lit * 0.4;
      d.body.material.opacity = 0.35 + d.lit * 0.3;
      d.dots.material.opacity = 0.55 + d.lit * 0.45;
      d.beam.material.opacity = 0.32 + d.lit * 0.6;
      d.ring.scale.setScalar(1 + d.lit * 0.35);
      d.cap.rotation.y += dt * (0.8 + d.lit * 3);
      d.packets.forEach((p) => { const u = reduce ? p.userData.o : (t * 0.28 + p.userData.o + i * 0.11) % 1; p.position.copy(d.curve.getPoint(u)); });
      v.copy(d.top).setY(d.top.y + 0.75).project(camera);
      let x = (v.x * 0.5 + 0.5) * w; const y = (-v.y * 0.5 + 0.5) * h;
      const show = v.z < 1 && x > -w * 0.25 && x < w * 1.25 && y > 40 && y < h - 20;
      // keep the whole label on screen (it is the menu), even when its tower sits near the edge
      const half = (d.labelW || (d.labelW = d.label.offsetWidth)) / 2 + 8;
      if (half * 2 < w) x = Math.min(w - half, Math.max(half, x));
      d.lx = x; d.ly = y; d.show = show; d.lz = v.z;
    });
    // no two labels on top of each other: the lower one in the list steps up until it is clear
    const placed = [];
    doors.slice().filter((d) => d.show).sort((a, b) => b.ly - a.ly).forEach((d) => {
      const hw = (d.labelW || 0) / 2 + 4, hh = (d.labelH || (d.labelH = d.label.offsetHeight)) + 4;
      for (let k = 0; k < 8; k++) {
        const hit = placed.find((p) => Math.abs(p.lx - d.lx) < hw + p.hw && Math.abs(p.ly - d.ly) < hh);
        if (!hit) break;
        d.ly = hit.ly - hh;
      }
      d.hw = hw; placed.push(d);
    });
    doors.forEach((d) => {
      d.label.style.transform = `translate(${d.lx.toFixed(1)}px, ${d.ly.toFixed(1)}px) translate(-50%, -100%)`;
      d.label.style.opacity = d.show ? "" : "0";
      d.label.style.visibility = d.show ? "" : "hidden";
      d.label.style.zIndex = String(1000 - Math.round(d.lz * 500));
    });
    composer.render();
  }
  frame();
  document.documentElement.classList.add("atlas-on");

  function glowTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.2, "rgba(140,240,255,.8)"); gr.addColorStop(0.5, "rgba(34,228,255,.2)"); gr.addColorStop(1, "rgba(34,228,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
  }
  function mergeBoxes(list) {
    let n = 0; for (const b of list) n += b.attributes.position.count;
    const pos = new Float32Array(n * 3), idx = []; let off = 0;
    for (const b of list) {
      pos.set(b.attributes.position.array, off * 3);
      for (const k of b.index.array) idx.push(k + off);
      off += b.attributes.position.count;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); return g;
  }
  function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
}
