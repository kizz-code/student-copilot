// Map engine adapted from architecture-map.html (Abhedya-Chakra); project specifics come from window.MAP.
(function(){
"use strict";
const {ZONES, NODES, EDGES, FLOWS, FLAGS, ENTITIES, INTRO} = window.MAP;
const LANES = window.MAP.LANES || [];
const NS = "http://www.w3.org/2000/svg";
const svg = document.getElementById("canvas"), world = document.getElementById("world"), overlay = document.getElementById("overlay");
const stage = document.getElementById("stage"), pane = document.getElementById("pane");
const byId = Object.fromEntries(NODES.map(n => [n.id, n]));
const flagById = Object.fromEntries(FLAGS.map(f => [f.id, f]));
const flowById = Object.fromEntries(FLOWS.map(f => [f.id, f]));
const zoneById = Object.fromEntries(ZONES.map(z => [z.id, z]));
EDGES.forEach((e, i) => { e.idx = i; });
const SRC_ROOT = window.MAP.SRC_ROOT || "../";   // this file lives in docs/; source paths are relative to the repo root
const RM = matchMedia("(prefers-reduced-motion: reduce)");
let REDUCED = RM.matches;
(RM.addEventListener ? RM.addEventListener("change", e => { REDUCED = e.matches; refreshAmbient(); }) : null);
let view = {x:0, y:0, k:0.3}, selected = null, selEdge = null, hoverNode = null, activeFlow = null, tab = "details";

function el(tag, attrs, parent){ const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function esc(s){ return String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])); }
function srcLink(ref){ const [p, line, fn] = ref; const label = p + (line ? ":" + line : "") + (fn ? " " + fn : "");
  return `<a class="src" href="${SRC_ROOT}${esc(p)}" target="_blank" rel="noopener">${esc(label)}</a>`; }
function rich(s){ // `code` and [[node]] links in prose
  return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\[\[([a-z0-9_]+)\]\]/g, (m, id) => byId[id] ? `<a href="#" data-goto="${id}">${esc(byId[id].title)}</a>` : m); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function bezier(x1, y1, x2, y2){ // CSS cubic-bezier as a JS easing (Newton + bisection)
  const A = (a1, a2) => 1 - 3*a2 + 3*a1, B = (a1, a2) => 3*a2 - 6*a1, C = a1 => 3*a1;
  const calc = (t, a1, a2) => ((A(a1,a2)*t + B(a1,a2))*t + C(a1))*t, slope = (t, a1, a2) => 3*A(a1,a2)*t*t + 2*B(a1,a2)*t + C(a1);
  return x => { if (x <= 0) return 0; if (x >= 1) return 1; let t = x;
    for (let i = 0; i < 6; i++){ const s = slope(t, x1, x2); if (Math.abs(s) < 1e-6) break; t -= (calc(t, x1, x2) - x) / s; }
    if (t < 0 || t > 1 || Math.abs(calc(t, x1, x2) - x) > 1e-4){ let lo = 0, hi = 1; t = x; for (let i = 0; i < 30; i++){ const v = calc(t, x1, x2); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi)/2; } }
    return calc(t, y1, y2); };
}
const EASE_IO = bezier(0.77, 0, 0.175, 1);   // --ease-in-out: on-screen movement (camera, packets)

// ---------- render ----------
const LINE_H = 15;
function nodeHeight(n){ return Math.max(n.minH || 0, 30 + (n.sub ? 16 : 0) + (n.lines ? n.lines.length * LINE_H : 0) + 10); }
for (const z of ZONES){
  const g = el("g", {class:"zone z-" + z.kind}, world); z.g = g;
  el("rect", {x:z.x, y:z.y, width:z.w, height:z.h, rx:18}, g);
  const t = el("text", {x:z.x + 22, y:z.y + 42, class:"zt"}, g); t.textContent = z.title;
  if (z.sub){ const s = el("text", {x:z.x + 24, y:z.y + 64, class:"zs"}, g); s.textContent = z.sub; }
  g.addEventListener("click", ev => { if (moved < 5 && svg.classList.contains("lod0") && !activeFlow && !P){ ev.stopPropagation(); camTo(boxTarget({x:z.x, y:z.y, w:z.w, h:z.h}, 30, 1.0)); } });
}
for (const ln of LANES){   // horizontal feature lanes across the main row
  const g = el("g", {class:"lane"}, world);
  el("line", {x1:ln.x0, y1:ln.y, x2:ln.x1, y2:ln.y}, g);
  const t = el("text", {x:ln.x0 + 22, y:ln.y + 30, class:"lane-t"}, g); t.textContent = ln.title;
  const big = el("text", {x:ln.x0 + 30, y:ln.y + 74, class:"lane-big"}, g); big.textContent = ln.title;   // shown only zoomed out
}
const edgeLayer = el("g", {}, world), particleLayer = el("g", {}, world), nodeLayer = el("g", {}, world);
for (const n of NODES){
  n.h = nodeHeight(n);
  const g = el("g", {class:`node ${n.tag || "confirmed"}`, "data-id":n.id, tabindex:0, role:"button", "aria-label":n.title}, nodeLayer);
  el("rect", {x:n.x + 1, y:n.y + 3, width:n.w, height:n.h, rx:10, class:"shadow"}, g);
  el("rect", {x:n.x - 6, y:n.y - 6, width:n.w + 12, height:n.h + 12, rx:14, class:"halo"}, g);
  el("rect", {x:n.x, y:n.y, width:n.w, height:n.h, rx:9, class:"box"}, g);
  el("rect", {x:n.x, y:n.y + 8, width:4, height:n.h - 16, rx:2, class:"bar"}, g);
  let y = n.y + 23;
  const t = el("text", {x:n.x + 14, y, class:"nt"}, g); t.textContent = n.title;
  if (n.sub){ y += 17; const s = el("text", {x:n.x + 14, y, class:"ns"}, g); s.textContent = n.sub; }
  for (const line of (n.lines || [])){ y += LINE_H; const l = el("text", {x:n.x + 14, y, class:"nl"}, g); l.textContent = line; }
  const nf = FLAGS.filter(f => (f.nodes || []).includes(n.id)).length;
  if (nf){ el("circle", {cx:n.x + n.w - 13, cy:n.y + 15, r:9, class:"flagdot"}, g); const ft = el("text", {x:n.x + n.w - 13, y:n.y + 18.5, "text-anchor":"middle", class:"flagtxt"}, g); ft.textContent = nf; }
  n.g = g;
  g.addEventListener("click", ev => { ev.stopPropagation(); select(n.id, true); });
  g.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " "){ ev.preventDefault(); ev.stopPropagation(); select(n.id, true); } });
  g.addEventListener("pointerenter", ev => { if (ev.pointerType === "mouse"){ hoverNode = n.id; refreshAmbient(); } });
  g.addEventListener("pointerleave", () => { if (hoverNode === n.id){ hoverNode = null; refreshAmbient(); } });
}
function anchor(n, side, off){ off = off || 0;
  switch (side){ case "r": return [n.x + n.w, n.y + n.h/2 + off]; case "l": return [n.x, n.y + n.h/2 + off];
    case "t": return [n.x + n.w/2 + off, n.y]; default: return [n.x + n.w/2 + off, n.y + n.h]; } }
function sides(a, b){
  const ax = a.x + a.w/2, ay = a.y + a.h/2, bx = b.x + b.w/2, by = b.y + b.h/2, dx = bx - ax, dy = by - ay;
  const hGap = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)), vGap = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  if (hGap > 24 && (hGap >= vGap || vGap < 24)) return dx > 0 ? ["r","l"] : ["l","r"];
  return dy > 0 ? ["b","t"] : ["t","b"];
}
function roundPath(pts, r){ // polyline with rounded corners
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++){
    const [x0,y0] = pts[i-1], [x1,y1] = pts[i], [x2,y2] = pts[i+1];
    const l1 = Math.hypot(x1-x0, y1-y0), l2 = Math.hypot(x2-x1, y2-y1), rr = Math.min(r, l1/2, l2/2);
    const a = [x1 - (x1-x0)/l1*rr, y1 - (y1-y0)/l1*rr], b = [x1 + (x2-x1)/l2*rr, y1 + (y2-y1)/l2*rr];
    d += ` L${a[0]},${a[1]} Q${x1},${y1} ${b[0]},${b[1]}`;
  }
  const z = pts[pts.length-1]; return d + ` L${z[0]},${z[1]}`;
}
for (const e of EDGES){
  const a = byId[e.from], b = byId[e.to];
  if (!a || !b){ console.warn("bad edge", e); continue; }
  const [sa, sb] = e.sides ? e.sides.split("") : sides(a, b);
  const p1 = anchor(a, sa, e.o1), p2 = anchor(b, sb, e.o2);
  let dstr;
  if (e.pts){ // explicit route: waypoints; a waypoint [x, null] keeps the previous y, [null, y] keeps the previous x
    const pts = [p1]; for (const [x, y] of e.pts){ const prev = pts[pts.length-1]; pts.push([x ?? prev[0], y ?? prev[1]]); }
    const last = pts[pts.length-1]; if ((sb === "l" || sb === "r") && last[1] !== p2[1]) pts.push([last[0], p2[1]]);
    else if ((sb === "t" || sb === "b") && last[0] !== p2[0]) pts.push([p2[0], last[1]]);
    pts.push(p2); dstr = roundPath(pts, 12);
  } else {
    const d = e.d || Math.max(40, Math.min(220, Math.hypot(p2[0]-p1[0], p2[1]-p1[1]) * 0.45));
    const vec = {r:[1,0], l:[-1,0], t:[0,-1], b:[0,1]};
    const c1 = [p1[0] + vec[sa][0]*d, p1[1] + vec[sa][1]*d], c2 = [p2[0] + vec[sb][0]*d, p2[1] + vec[sb][1]*d];
    dstr = `M${p1} C${c1} ${c2} ${p2}`;
  }
  const g = el("g", {class:`edge ${e.tag || "confirmed"}` + (e.label ? "" : " nolabel")}, edgeLayer);
  const path = el("path", {d:dstr, "marker-end":"url(#arrow)", class:"vis"}, g);
  const hit = el("path", {d:dstr, class:"hit"}, g);
  g.addEventListener("click", ev => { if (moved >= 5) return; ev.stopPropagation(); selectEdge(e.idx); });   // the line, its wide hit area and its label
  e.g = g; e.path = path;
}
// edge labels: first free spot along the arrow, nearest the preferred position; none free → no label on the canvas
(function placeLabels(){
  const cls = svg.getAttribute("class"); svg.setAttribute("class", "");
  const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const boxes = NODES.map(n => ({x:n.x - 4, y:n.y - 4, width:n.w + 8, height:n.h + 8})), placed = [];
  for (const e of EDGES){
    if (!e.label || !e.path) continue;
    const g = e.g, path = e.path, L = path.getTotalLength(), pref = e.at ?? 0.5;
    const t = el("text", {"text-anchor":"middle"}, g); t.textContent = e.label;
    const cands = []; for (let f = 0.04; f <= 0.961; f += 0.02) cands.push(f);
    cands.sort((a, b) => Math.abs(a - pref) - Math.abs(b - pref));
    let box = null;
    for (const f of cands){ const m = path.getPointAtLength(L * f); t.setAttribute("x", m.x); t.setAttribute("y", m.y + 4);
      const bb = t.getBBox(), bx = {x:bb.x - 4, y:bb.y - 2, width:bb.width + 8, height:bb.height + 4};
      if (!boxes.some(b => hit(b, bx)) && !placed.some(b => hit(b, bx))){ box = bx; break; } }
    if (!box){ t.remove(); g.classList.add("nolabel"); e.labelHidden = true; continue; }
    placed.push(box);
    g.insertBefore(el("rect", {x:box.x, y:box.y, width:box.width, height:box.height, rx:4, class:"lb"}), t);
  }
  svg.setAttribute("class", cls);
})();
const defs = el("defs", {}, svg);
const mk = el("marker", {id:"arrow", viewBox:"0 0 10 10", refX:9, refY:5, markerWidth:7, markerHeight:7, orient:"auto-start-reverse"}, defs);
el("path", {d:"M0,0 L10,5 L0,10 z", fill:"var(--edge)"}, mk);
const mkh = el("marker", {id:"arrowHot", viewBox:"0 0 10 10", refX:9, refY:5, markerWidth:6, markerHeight:6, orient:"auto-start-reverse"}, defs);
el("path", {d:"M0,0 L10,5 L0,10 z", class:"hothead"}, mkh);
const mk2 = el("marker", {id:"arrowL1", viewBox:"0 0 10 10", refX:8, refY:5, markerWidth:5, markerHeight:5, orient:"auto-start-reverse"}, defs);
el("path", {d:"M0,0 L10,5 L0,10 z", class:"l1head"}, mk2);
// ---------- Level 1 overlay: zone summaries + zone-to-zone arrows ----------
const l1 = el("g", {class:"l1"}, world);
for (const z of ZONES){
  const g = el("g", {class:"l1zone z-" + z.kind}, l1);
  const L1 = window.MAP.L1 || {title:90, first:160, gap:58};
  const t = el("text", {x:z.x + 34, y:z.y + L1.title, class:"l1t"}, g); t.textContent = z.l1t || z.title;
  (z.l1 || []).forEach((line, i) => { const s = el("text", {x:z.x + 36, y:z.y + L1.first + i*L1.gap, class:"l1s"}, g); s.textContent = line; });
}
for (const zl of (window.MAP.ZLINKS || [])){
  const g = el("g", {class:"l1link" + (zl.tag ? " " + zl.tag : "")}, l1);
  const p = el("path", {d: zl.d, "marker-end":"url(#arrowL1)"}, g);
  if (zl.label){ const L = p.getTotalLength(), m = p.getPointAtLength(L * (zl.at ?? 0.5));
    const t = el("text", {x:m.x + (zl.dx || 0), y:m.y + (zl.dy ?? -14), "text-anchor":zl.anchor || "middle"}, g); t.textContent = zl.label; }
}

// ---------- animation clock: one rAF loop, only while something moves, stopped when the tab is hidden ----------
let raf = 0, last = 0;
const waits = new Set();
function kick(){ if (!raf && !document.hidden){ last = performance.now(); raf = requestAnimationFrame(tick); } }
function tick(now){
  raf = 0; const dt = Math.min(50, now - last); last = now;
  if (cam) stepCam(dt);
  for (const w of [...waits]){ if (w.pausable && P && !P.playing) continue; w.left -= dt; if (w.left <= 0){ waits.delete(w); w.resolve(true); } }
  const live = stepParticles(dt);
  if (cam || waits.size || live) raf = requestAnimationFrame(tick);
}
document.addEventListener("visibilitychange", () => { if (document.hidden){ cancelAnimationFrame(raf); raf = 0; } else kick(); });
function wait(ms, pausable){ return new Promise(resolve => { waits.add({left: ms, pausable, resolve}); kick(); }); }
function cancelWaits(){ for (const w of waits) w.resolve(false); waits.clear(); }

// ---------- camera ----------
const BOUNDS = (() => { let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for (const z of ZONES){ x0=Math.min(x0,z.x); y0=Math.min(y0,z.y); x1=Math.max(x1,z.x+z.w); y1=Math.max(y1,z.y+z.h);} return {x:x0-30,y:y0-30,w:x1-x0+60,h:y1-y0+60}; })();
let lastLod = -1, lastPct = -1, cam = null;
const zoomlvl = document.getElementById("zoomlvl");
function apply(){
  world.setAttribute("transform", `translate(${view.x},${view.y}) scale(${view.k})`);
  const lod = view.k < 0.5 ? 0 : view.k < 0.95 ? 1 : 2;
  if (lod !== lastLod){ lastLod = lod; svg.classList.toggle("lod0", lod === 0); svg.classList.toggle("lod1", lod === 1); svg.classList.toggle("lod2", lod === 2); measureBadges(); }
  const pct = Math.round(view.k * 100);
  if (pct !== lastPct){ lastPct = pct; zoomlvl.textContent = ["Level 1 · system overview", "Level 2 · components & flows", "Level 3 · files, functions, I/O"][lod] + ` · ${pct}%`; }
  placeOverlay();
}
function srect(){ return stage.getBoundingClientRect(); }
// The camera frames the part of the stage the step card and the player leave free.
function safe(){ const r = srect(); let l = 0, t = 0, b = 0;
  const ex = document.getElementById("explain"), pl = document.getElementById("player");
  if (ex && ex.classList.contains("show")){ if (r.width > 900) l = ex.offsetWidth + 28; else t = ex.offsetHeight + 16; }
  if (pl && pl.classList.contains("show")) b = pl.offsetHeight + 24;
  return {w: Math.max(120, r.width - l), h: Math.max(120, r.height - t - b), cx: l + (r.width - l) / 2, cy: t + (r.height - t - b) / 2}; }
function centerOf(v){ const s = safe(); return {cx:(s.cx - v.x)/v.k, cy:(s.cy - v.y)/v.k, k:v.k}; }
function viewOf(c){ const s = safe(); return {k:c.k, x:s.cx - c.cx*c.k, y:s.cy - c.cy*c.k}; }
function fitBox(b, pad){ view = boxTarget(b, pad ?? 40, 1.6); apply(); }
function boxTarget(b, pad, kmax){ const s = safe(); pad = pad ?? 60;
  const k = Math.min((s.w - pad*2)/b.w, (s.h - pad*2)/b.h, kmax ?? 1.4);
  return {k, x: s.cx - (b.x + b.w/2)*k, y: s.cy - (b.y + b.h/2)*k}; }
// Fly the camera: ease-in-out on centre and log-zoom; long jumps pull back mid-flight so you keep your bearings.
function camTo(target, opt){ opt = opt || {};
  return new Promise(resolve => {
    stopCam();
    const a = centerOf(view), b = centerOf(target), r = srect();
    const travel = Math.hypot(b.cx - a.cx, b.cy - a.cy) * Math.min(a.k, b.k), zoomD = Math.abs(Math.log(b.k / a.k));
    if (REDUCED || (travel < 1 && zoomD < 0.005)){ view = target; apply(); resolve(true); return; }
    const dur = opt.dur ?? clamp(420 + travel * 0.45 + zoomD * 260, 500, 900);
    const dip = travel > r.width * 0.7 ? Math.min(0.4, 0.12 + (travel / r.width - 0.7) * 0.35) : 0;
    cam = {a, b, t:0, dur, dip, resolve}; kick();
  });
}
function stepCam(dt){
  cam.t += dt; const p = Math.min(1, cam.t / cam.dur), e = EASE_IO(p), {a, b} = cam;
  const k = Math.exp(lerp(Math.log(a.k), Math.log(b.k), e)) * (1 - cam.dip * Math.sin(Math.PI * e));
  view = viewOf({cx: lerp(a.cx, b.cx, e), cy: lerp(a.cy, b.cy, e), k}); apply();
  if (p >= 1){ const res = cam.resolve; cam = null; res(true); }
}
function stopCam(){ if (cam){ const res = cam.resolve; cam = null; res(false); } }
function zoomAt(f, cx, cy){ const k = clamp(view.k * f, 0.08, 3), r = k / view.k;
  view = {k, x: cx - (cx - view.x)*r, y: cy - (cy - view.y)*r}; apply(); }
function zoomBy(f){ const r = srect(), k = clamp(view.k * f, 0.08, 3), q = k / view.k;
  camTo({k, x: r.width/2 - (r.width/2 - view.x)*q, y: r.height/2 - (r.height/2 - view.y)*q}, {dur: 320}); }
function userTookControl(){ stopCam(); if (P && P.playing) pause(); }
stage.addEventListener("wheel", ev => { ev.preventDefault(); userTookControl(); const r = srect();
  zoomAt(Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)), ev.clientX - r.left, ev.clientY - r.top); }, {passive:false});
const ptrs = new Map(); let pinch = null, moved = 0;
stage.addEventListener("pointerdown", ev => { if (ev.target.closest("#explain,#player")) return;
  ptrs.set(ev.pointerId, {x:ev.clientX, y:ev.clientY}); moved = 0;   // capture only once a drag starts, so clicks reach boxes and arrows
  if (ptrs.size === 2){ const [a, b] = [...ptrs.values()]; pinch = {d: Math.hypot(a.x-b.x, a.y-b.y), k: view.k}; for (const id of ptrs.keys()) try { stage.setPointerCapture(id); } catch(e){} }
  stage.classList.add("dragging"); });
stage.addEventListener("pointermove", ev => { if (!ptrs.has(ev.pointerId)) return; const prev = ptrs.get(ev.pointerId), cur = {x:ev.clientX, y:ev.clientY};
  ptrs.set(ev.pointerId, cur);
  if (ptrs.size === 2 && pinch){ userTookControl(); const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x-b.x, a.y-b.y), r = srect();
    zoomAt((pinch.k * d / pinch.d) / view.k, (a.x+b.x)/2 - r.left, (a.y+b.y)/2 - r.top); return; }
  moved += Math.abs(cur.x-prev.x) + Math.abs(cur.y-prev.y);
  if (moved >= 5){ if (!stage.hasPointerCapture(ev.pointerId)) stage.setPointerCapture(ev.pointerId);
    userTookControl(); view.x += cur.x - prev.x; view.y += cur.y - prev.y; apply(); } });
function up(ev){ ptrs.delete(ev.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) stage.classList.remove("dragging"); }
stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
stage.addEventListener("click", ev => { if (moved < 5 && ev.target === svg) clearSelection(); }, true);
nodeLayer.addEventListener("click", ev => { if (moved >= 5) ev.stopImmediatePropagation(); }, true);
document.getElementById("zoomIn").onclick = () => zoomBy(1.3);
document.getElementById("zoomOut").onclick = () => zoomBy(1/1.3);
document.getElementById("fit").onclick = () => fitAll();
function fitAll(){ return camTo(boxTarget(BOUNDS, 30, 1.6)); }
window.addEventListener("resize", () => { if (!selected && !activeFlow && !P) fitBox(BOUNDS, 30); else placeOverlay(); });

// ---------- theme ----------
document.getElementById("theme").onclick = () => { const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark"; try { localStorage.setItem("copilot-archmap-theme", root.dataset.theme); } catch(e){} };
try { const t = localStorage.getItem("copilot-archmap-theme"); if (t) document.documentElement.dataset.theme = t; } catch(e){}

// ---------- particles: sampled paths, a small pool of circles, positions written once per frame ----------
function sampler(e){ if (e._s) return e._s; const L = e.path.getTotalLength(), n = Math.max(2, Math.ceil(L / 10));
  const xs = new Float32Array(n + 1), ys = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++){ const p = e.path.getPointAtLength(L * i / n); xs[i] = p.x; ys[i] = p.y; }
  return (e._s = {L, n, xs, ys}); }
function ptAt(e, d){ const s = sampler(e), f = clamp(d / s.L, 0, 1) * s.n, i = Math.min(s.n - 1, Math.floor(f)), t = f - i;
  return [s.xs[i] + (s.xs[i+1] - s.xs[i]) * t, s.ys[i] + (s.ys[i+1] - s.ys[i]) * t]; }
const pool = []; let used = 0;
function dot(x, y, rpx, cls){
  let c = pool[used]; if (!c){ c = el("circle", {class:"pt"}, particleLayer); c._cls = ""; pool.push(c); }
  used++; if (c._cls !== cls){ c.setAttribute("class", "pt " + cls); c._cls = cls; }
  c.setAttribute("cx", x.toFixed(1)); c.setAttribute("cy", y.toFixed(1)); c.setAttribute("r", (rpx / view.k).toFixed(2));
  if (c._hid){ c.removeAttribute("visibility"); c._hid = false; } }
let streams = [], packet = null;
function stepParticles(dt){
  used = 0;
  if (!REDUCED){
    for (const s of streams){ const L = sampler(s.e).L; s.t = (s.t + dt * s.speed / 1000) % L;
      for (let i = 0; i < s.count; i++){ const [x, y] = ptAt(s.e, (s.t + i * L / s.count) % L); dot(x, y, s.r, s.cls); } }
    if (packet) stepPacket(dt);
  }
  for (let i = used; i < pool.length; i++) if (!pool[i]._hid){ pool[i].setAttribute("visibility", "hidden"); pool[i]._hid = true; }
  return !REDUCED && (streams.length > 0 || !!packet);
}
// a packet travels along a chain of edges (forward, or backward for a reply), styled by each edge's status
function travel(chain){
  return new Promise(resolve => {
    if (REDUCED || !chain.length){ resolve(true); return; }
    const segs = chain.map(c => ({...c, L: sampler(c.e).L})), total = segs.reduce((a, s) => a + s.L, 0);
    const dur = clamp(380 + total * view.k * 1.1, 650, 1700);
    packet = {segs, total, t:0, dur, resolve}; kick();
  });
}
function stepPacket(dt){
  const pk = packet; if (P && !P.playing && !P.manual) return drawPacket(pk);
  pk.t += dt; drawPacket(pk);
  if (pk.t >= pk.dur){ packet = null; pk.resolve(true); }
}
function packetPoint(pk, s){ let acc = 0;
  for (const g of pk.segs){ if (s <= acc + g.L || g === pk.segs[pk.segs.length-1]){ const d = clamp(s - acc, 0, g.L); return [...ptAt(g.e, g.rev ? g.L - d : d), g]; } acc += g.L; } }
function drawPacket(pk){
  const s = EASE_IO(Math.min(1, pk.t / pk.dur)) * pk.total;
  for (const [back, r, kind] of [[0, 13, "halo"], [28 / view.k, 3, "trail"], [14 / view.k, 4, "trail"], [0, 6, "head"]]){
    if (s - back < 0) continue;
    const [x, y, g] = packetPoint(pk, s - back), tag = g.e.tag && g.e.tag !== "confirmed" ? " " + g.e.tag : "";
    const hollow = (g.rev || tag) && kind === "head";
    dot(x, y, r, (hollow ? "hollow" : kind) + tag);
  }
}
function cancelPacket(){ if (packet){ const p = packet; packet = null; p.resolve(false); } }
function refreshAmbient(){
  const want = new Map();
  const add = (e, cls, speed, r) => { if (!e.path || want.has(e.idx)) return; want.set(e.idx, {e, cls, speed, r}); };
  const tagCls = e => e.tag && e.tag !== "confirmed" ? " " + e.tag : "";
  if (P && P.live) for (const c of P.live) add(c.e, "amb" + tagCls(c.e), 150, 3.2);
  if (P && P.mode === "tour" && P.stageEdges) for (const e of P.stageEdges) add(e, "amb" + tagCls(e), 70, 2.6);
  else if (activeFlow) for (const e of EDGES) if ((e.flows || []).includes(activeFlow)) add(e, "amb" + tagCls(e), 60, 2.4);
  if (selEdge != null) add(EDGES[selEdge], "amb" + tagCls(EDGES[selEdge]), 90, 3);
  for (const id of [hoverNode, selected]) if (id) for (const e of EDGES) if (e.from === id || e.to === id) add(e, "near", 55, 2.4);
  for (const e of EDGES) e.g && e.g.classList.toggle("near", !!(hoverNode || selected) && (e.from === hoverNode || e.to === hoverNode || e.from === selected || e.to === selected));
  const old = new Map(streams.map(s => [s.e.idx, s]));
  streams = [...want.values()].map(w => { const o = old.get(w.e.idx);
    const L = sampler(w.e).L; return {e: w.e, cls: w.cls, speed: w.speed, r: w.r, count: clamp(Math.round(L / 420), 1, 3), t: o ? o.t : Math.random() * L}; });
  kick();
}

// ---------- screen-space overlay (step badges, "runs on" pill): constant size at every zoom ----------
let badges = [];
const proc = el("g", {class:"proc idle"}, overlay);
const procRect = el("rect", {rx:11, height:22}, proc), procDot = el("circle", {r:4, class:"dot"}, proc), procSpin = el("circle", {r:6, class:"spin"}, proc), procText = el("text", {}, proc);
let procNode = null, procW = 0;
function measureBadges(){ for (const b of badges){ const bb = b.t.getBBox(), px = 7; b.w = bb.width + px * 2;
  b.r.setAttribute("x", 0); b.r.setAttribute("y", -11); b.r.setAttribute("width", b.w); b.r.setAttribute("height", 22); b.r.setAttribute("rx", 11); b.t.setAttribute("x", px); b.t.setAttribute("y", 0); } }
function placeOverlay(){
  for (const b of badges){ const n = b.n; b.g.setAttribute("transform", `translate(${(n.x * view.k + view.x - 4).toFixed(1)},${(n.y * view.k + view.y - 4).toFixed(1)})`); }
  if (procNode){ const n = procNode; proc.setAttribute("transform", `translate(${((n.x + n.w) * view.k + view.x - procW - 8).toFixed(1)},${(n.y * view.k + view.y - 11).toFixed(1)})`); }   // on the box's top edge, right side
}
function showProc(n, label, busy){
  procNode = n; procText.textContent = label; procText.setAttribute("x", 24); procText.setAttribute("y", 11);
  const w = procW = procText.getComputedTextLength() + 36; procRect.setAttribute("width", w);
  procDot.setAttribute("cx", 12); procDot.setAttribute("cy", 11); procSpin.setAttribute("cx", 12); procSpin.setAttribute("cy", 11);
  proc.classList.toggle("idle", !busy); proc.classList.add("show"); placeOverlay(); }
function hideProc(){ proc.classList.remove("show"); procNode = null; }

// ---------- node states ----------
let activeNodes = [];
function setActive(ids){
  for (const id of activeNodes) if (!ids.includes(id)){ const g = byId[id].g; g.classList.remove("st-active"); g.classList.add("st-done"); setTimeout(() => g.classList.remove("st-done"), 650); }
  activeNodes = ids.slice(); for (const id of ids) byId[id].g.classList.add("st-active");
}
function clearStates(){ for (const n of NODES) n.g.classList.remove("st-active", "st-done", "stage-on"); activeNodes = []; hideProc();
  for (const e of EDGES) e.g && e.g.classList.remove("live", "stage-on"); for (const z of ZONES) z.g.classList.remove("zon"); }

// ---------- selection & panels ----------
function clearSelection(){ if (selected) byId[selected].g.classList.remove("sel"); selected = null;
  if (selEdge != null){ EDGES[selEdge].g.classList.remove("esel"); selEdge = null; } refreshAmbient(); if (tab === "details") renderPane(); setHash(); }
function select(id, center){ if (selEdge != null){ EDGES[selEdge].g.classList.remove("esel"); selEdge = null; }
  if (selected) byId[selected].g.classList.remove("sel"); selected = id; byId[id].g.classList.add("sel");
  showTab("details"); setHash(); refreshAmbient();
  if (center){ const n = byId[id]; camTo(viewOf({cx: n.x + n.w/2, cy: n.y + n.h/2, k: view.k < 0.6 ? 0.95 : view.k})); } }   // centre on it; zoom in only from the overview
function selectEdge(i){ if (selected){ byId[selected].g.classList.remove("sel"); selected = null; }
  if (selEdge != null) EDGES[selEdge].g.classList.remove("esel"); selEdge = i; EDGES[i].g.classList.add("esel");
  showTab("details"); refreshAmbient(); }
function showTab(t){ tab = t; for (const b of document.querySelectorAll(".tabs button")) b.setAttribute("aria-selected", b.dataset.tab === t); renderPane(); }
for (const b of document.querySelectorAll(".tabs button")) b.onclick = () => showTab(b.dataset.tab);
pane.addEventListener("click", ev => {
  const st = ev.target.closest("[data-step]"); if (st && !ev.target.closest("a")){ const f = st.dataset.flowid; if (!P || P.id !== f) openFlow(f, false); go(+st.dataset.step, true); return; }
  const a = ev.target.closest("[data-goto]"); if (a){ ev.preventDefault(); select(a.dataset.goto, true); return; }
  const ee = ev.target.closest("[data-edge]"); if (ee){ ev.preventDefault(); selectEdge(+ee.dataset.edge); return; }
  const f = ev.target.closest("[data-flow]"); if (f){ openFlow(f.dataset.flow, f.dataset.play === "1"); return; }
  if (ev.target.closest("[data-tour]")){ openTour(); return; }
  const fl = ev.target.closest("[data-flag]"); if (fl){ const F = flagById[fl.dataset.flag]; if (F.nodes && F.nodes.length) focusNodes(F.nodes); return; } });
function bboxOf(ids, pad){ let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for (const id of ids){ const n = byId[id]; if (!n) continue; x0=Math.min(x0,n.x); y0=Math.min(y0,n.y); x1=Math.max(x1,n.x+n.w); y1=Math.max(y1,n.y+n.h); }
  pad = pad ?? 80; return x0 < 1e9 ? {x:x0-pad, y:y0-pad, w:x1-x0+2*pad, h:y1-y0+2*pad} : null; }
function focusNodes(ids, kmax){ const b = bboxOf(ids); return b ? camTo(boxTarget(b, 30, kmax ?? 1.25)) : Promise.resolve(true); }
const DLABEL = {what:"What", files:"Code", route:"Route", thread:"Thread", reads:"Reads", writes:"Writes", disk:"Disk", trigger:"Trigger", input:"Input", output:"Output", deps:"Depends on", errors:"Errors"};
function kvHtml(d, keys){ let h = "";
  for (const k of keys){ if (!d[k]) continue;
    const v = k === "files" ? d.files.map(srcLink).join("<br>") : Array.isArray(d[k]) ? d[k].map(rich).join("<br>") : rich(d[k]);
    h += `<dt>${DLABEL[k]}</dt><dd>${v}</dd>`; }
  return h ? `<dl class="kv">${h}</dl>` : ""; }
function renderDetails(){
  if (selEdge != null) return renderEdge(EDGES[selEdge]);
  if (!selected) return INTRO;
  const n = byId[selected], d = n.d || {};
  let h = `<h2>${esc(n.title)}</h2><p><span class="chip ${n.tag||"confirmed"}">${esc(n.tag||"confirmed")}</span> <span class="muted">${esc(zoneById[n.zone]?.title || "")}</span></p>`;
  if (d.what) h += `<p>${rich(d.what)}</p>`;
  h += kvHtml(d, ["files","route","thread","trigger","input","output","reads","writes","disk","deps","errors"]);
  if (d.notes) h += `<h3>Notes</h3>` + d.notes.map(x => `<p>${rich(x)}</p>`).join("");
  const fl = FLAGS.filter(f => (f.nodes||[]).includes(n.id));
  if (fl.length) h += `<h3>Flags on this node</h3><ul class="list">` + fl.map(flagItem).join("") + `</ul>`;
  const inF = FLOWS.filter(f => f.steps.some(s => s.n === n.id));
  if (inF.length) h += `<h3>Appears in flows</h3>` + inF.map(f => `<button data-flow="${f.id}" data-play="1" style="margin:0 6px 6px 0">▶ ${esc(f.name)}</button>`).join("");
  const outs = EDGES.filter(e => e.from === n.id), ins = EDGES.filter(e => e.to === n.id);
  if (ins.length || outs.length){ h += `<h3>Connections</h3>`;
    h += ins.map(e => `<div>← <a href="#" data-goto="${e.from}">${esc(byId[e.from].title)}</a> <a href="#" class="muted" data-edge="${e.idx}">${esc(e.label || "(arrow)")}</a></div>`).join("");
    h += outs.map(e => `<div>→ <a href="#" data-goto="${e.to}">${esc(byId[e.to].title)}</a> <a href="#" class="muted" data-edge="${e.idx}">${esc(e.label || "(arrow)")}</a></div>`).join(""); }
  return h;
}
function renderEdge(e){
  const a = byId[e.from], b = byId[e.to], tag = e.tag || "confirmed";
  let h = `<h2>${esc(a.title)} → ${esc(b.title)}</h2><p><span class="chip ${tag}">${esc(tag)}</span> <span class="muted">arrow = direction of the call or data</span></p>`;
  h += `<p>${e.label ? rich(e.label) : '<span class="muted">No label on this arrow; see both ends below.</span>'}</p>`;
  if (tag !== "confirmed") h += `<p class="ex-note">This connection is <b>${esc(tag)}</b>, not a confirmed runtime call. Packets on it are drawn hollow and ${tag === "inferred" ? "dotted amber" : "dashed purple"}.</p>`;
  const fl = (e.flows || []).map(id => flowById[id]).filter(Boolean);
  if (fl.length) h += `<h3>Used in flows</h3>` + fl.map(f => `<button data-flow="${f.id}" data-play="1" style="margin:0 6px 6px 0">▶ ${esc(f.name)}</button>`).join("");
  for (const [lab, n] of [["From", a], ["To", b]]){
    h += `<h3>${lab}: <a href="#" data-goto="${n.id}">${esc(n.title)}</a></h3>`;
    if (n.d && n.d.what) h += `<p>${rich(n.d.what)}</p>`;
    h += kvHtml(n.d || {}, ["files"]); }
  return h;
}
function flagItem(f){ return `<li data-flag="${f.id}"><span class="sev ${f.sev}">${esc(f.sev)}</span> <strong>${esc(f.title)}</strong><p style="margin:4px 0">${rich(f.text)}</p><div>${(f.refs||[]).map(srcLink).join(" · ")}</div></li>`; }
function renderFlows(){
  let h = `<h2>Workflows</h2><p class="muted">Pick one to highlight it and open the player; press ▶ to watch it run. Click any step to jump there.</p><ul class="list">`;
  for (const f of FLOWS) h += `<li data-flow="${f.id}" class="${activeFlow === f.id ? "on" : ""}"><strong>${esc(f.name)}</strong> <span class="muted">· ${f.steps.length} steps</span><div class="muted">${esc(f.q)}</div></li>`;
  h += `</ul>`;
  if (activeFlow){ const f = flowById[activeFlow];
    h += `<h3>${esc(f.name)}: steps</h3><ol class="steps">` + f.steps.map((s, i) => `<li data-step="${i}" data-flowid="${f.id}" class="${P && P.mode === "flow" && P.i === i ? "cur" : ""}">${rich(s.t)}${s.th ? `<div class="th">${esc(s.th)}</div>` : ""}</li>`).join("") + `</ol>`;
    if (f.notes) h += `<h3>Notes</h3>` + f.notes.map(x => `<p>${rich(x)}</p>`).join(""); }
  return h;
}
function renderFlags(){
  const order = ["risk","rule","mismatch","dead","inferred"], names = {risk:"Risks / bugs", rule:"Rule or boundary breaks", mismatch:"Docs vs code mismatches", dead:"Dead / unused", inferred:"Inferred, not confirmed"};
  let h = `<h2>Flags (${FLAGS.length})</h2><p class="muted">Everything unclear, unusual, broken or guessed. Click one to zoom to the nodes it concerns.</p>`;
  for (const s of order){ const fs = FLAGS.filter(f => f.sev === s); if (!fs.length) continue;
    h += `<h3>${names[s]} (${fs.length})</h3><ul class="list">` + fs.map(flagItem).join("") + `</ul>`; }
  return h;
}
function renderData(){
  let h = `<h2>Data model</h2><p class="muted">${rich(window.MAP.DATA_INTRO || "")}</p>`;
  for (const e of ENTITIES){
    h += `<div class="ent-card"><h4>${esc(e.name)}</h4><p style="margin:0 0 6px">${rich(e.what)}</p><table class="ent">`;
    for (const [k, lab] of (window.MAP.ENTITY_FIELDS || [["store","Stored in"],["key","Key"],["created","Created by"],["updated","Updated by"],["read","Read by"],["screens","Screens"]]))
      if (e[k]) h += `<tr><td>${lab}</td><td>${rich(e[k])}</td></tr>`;
    h += `</table></div>`; }
  return h;
}
function renderLegend(){
  return `<h2>Legend</h2>
  <h3>Status of each box and arrow</h3>
  <p><span class="chip confirmed">confirmed</span> I read this code path. Solid border, green bar. Packets on confirmed arrows are solid dots.</p>
  <p><span class="chip intended">intended</span> Described in docs or plans but not (fully) built. Dashed purple; packets hollow purple.</p>
  <p><span class="chip dead">dead</span> Present but never called. Grey, faded.</p>
  <p><span class="chip inferred">inferred</span> My best reading, not confirmed. Dotted amber; packets hollow amber.</p>
  <p>A hollow packet is a <b>reply</b> travelling back along a call arrow (the arrow keeps pointing in the call direction). The orange number on a box counts the flags that concern it.</p>
  <h3>Motion</h3><p>Moving dots show which way data or control goes on the active flow, the selected box or arrow, or the box under the pointer. Nothing moves when nothing is selected. The pill on the active box says where that step runs (browser, Next.js server, API process, database or the local AI); it spins while that process is working. With reduced motion on, the camera jumps and no dots move; every control still works.</p>
  <h3>Zones</h3>${ZONES.map(z => `<p><strong>${esc(z.title)}</strong>: ${rich(z.legend || z.sub || "")}</p>`).join("")}
  <h3>Levels of detail</h3><p>Zoomed out (Level 1) you see the zones and their summary arrows. Zoom in (Level 2) and boxes fade in with file and function names. Zoom further (Level 3) for one-line facts on every box and labels on every arrow. Click any box or arrow for the full detail.</p>
  <h3>Keys</h3><p><code>Space</code> play / pause, <code>←</code>/<code>→</code> step, <code>R</code> restart, <code>+</code>/<code>-</code> zoom, <code>0</code> fit, <code>Esc</code> exit the player or clear the selection. A link like <code>#flow=roadmap</code> or <code>#node=m_rm_gen</code> opens straight to that view.</p>
  <h3>Lanes</h3><p>The main row is cut into horizontal lanes, one per feature (accounts, roadmaps, project ideas, quizzes, dashboard). Read a lane left to right: screen → route → service → database or AI.</p>
  <h3>Scope and sources</h3><p>${rich(window.MAP.SCOPE)}</p>`;
}
function renderPane(){ pane.innerHTML = {details:renderDetails, flows:renderFlows, flags:renderFlags, data:renderData, legend:renderLegend}[tab]();
  pane.scrollTop = 0; pane.classList.remove("enter"); void pane.offsetWidth; pane.classList.add("enter"); }

// ---------- flows (highlight) ----------
const flowSel = document.getElementById("flowSel");
flowSel.innerHTML = `<option value="">— none (whole system) —</option>` + FLOWS.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join("");
flowSel.onchange = () => flowSel.value ? openFlow(flowSel.value, false) : exitPlayer();
function setFlow(id){
  activeFlow = id; flowSel.value = id || ""; badges.forEach(b => b.g.remove()); badges = [];
  svg.classList.toggle("flowing", !!id);
  for (const n of NODES) n.g.classList.remove("inflow");
  for (const e of EDGES) e.g && e.g.classList.remove("inflow");
  if (id){ const f = flowById[id];
    const ids = new Set(f.steps.map(s => s.n));
    for (const e of EDGES) if (e.g && (e.flows || []).includes(id)){ e.g.classList.add("inflow"); byId[e.from].g.classList.add("inflow"); byId[e.to].g.classList.add("inflow"); }
    for (const n of NODES) if (ids.has(n.id)) n.g.classList.add("inflow");
    const nums = {};
    f.steps.forEach((s, i) => { (nums[s.n] = nums[s.n] || []).push(i); });
    for (const nid in nums){ const n = byId[nid]; if (!n) continue;
      const g = el("g", {class:"stepbadge"}, overlay); overlay.insertBefore(g, proc);
      const r = el("rect", {}, g), t = el("text", {}, g);
      const a = el("tspan", {}, t); a.textContent = nums[nid].map(i => i + 1).join(" · "); const bt = el("tspan", {class:"bt"}, t); bt.textContent = "  " + n.title;
      badges.push({g, r, t, n, steps: nums[nid]}); }
    measureBadges(); placeOverlay();
  }
  if (tab === "flows") renderPane();
  refreshAmbient(); setHash();
}

// ---------- player: flows and the tour share one stepper ----------
const PL = {root: document.getElementById("player"), kind: document.getElementById("plKind"), now: document.getElementById("plNow"), count: document.getElementById("plCount"),
  track: document.getElementById("plTrack"), fill: document.getElementById("plFill"), play: document.getElementById("plPlay")};
const explain = document.getElementById("explain"), exIn = explain.querySelector(".ex-in");
let P = null;   // {mode, id, items, i, playing, manual, stepDone, dwelling, live, stageEdges}
let GEN = 0;    // bumps on every step change or exit; stale async steps compare against it and stop
function zoneIdsOf(ids){ return [...new Set(ids.map(id => byId[id] && byId[id].zone).filter(Boolean))]; }
const W = id => (byId[id].d && byId[id].d.what) || "", Z = id => zoneById[id].legend || "";
const introText = (INTRO.match(/<p>([\s\S]*?)<\/p>/) || [, ""])[1].replace(/<[^>]+>/g, "");
const TOUR = (window.MAP.TOUR || []).map(t => ({...t, text: t.all ? [introText] : (t.text || []).map(s => s.startsWith("@what:") ? W(s.slice(6)) : s.startsWith("@zone:") ? Z(s.slice(6)) : s)}));
function openFlow(id, autoplay){
  if (P) exitPlayer(true);
  setFlow(id);
  P = {mode:"flow", id, items: flowById[id].steps, i:-1, playing:false, manual:false, stepDone:true, dwelling:false, live:[]};
  clearStates(); buildTrack(); showPlayer(); updatePlayer(); PL.play.focus({preventScroll:true});
  explainOverview();
  showTab("flows");
  if (autoplay){ fitAll().then(ok => { if (P && P.id === id && ok !== false) wait(REDUCED ? 0 : 450, false).then(() => { if (P && P.id === id) play(); }); }); }
  else focusNodes(flowById[id].steps.map(s => s.n), 1.0);
}
function openTour(){
  exitPlayer(true);
  P = {mode:"tour", id:"tour", items: TOUR, i:-1, playing:false, manual:false, stepDone:true, dwelling:false, live:[], stageEdges:[]};
  svg.classList.add("touring"); clearStates(); buildTrack(); showPlayer(); updatePlayer(); PL.play.focus({preventScroll:true}); play();
}
function exitPlayer(keepFlow){
  if (!P) return; const wasFlow = P.mode === "flow";
  GEN++; cancelWaits(); cancelPacket(); P = null; clearStates(); svg.classList.remove("touring");
  PL.root.classList.remove("show"); explain.classList.remove("show"); stage.classList.remove("playing");
  if (wasFlow && !keepFlow) setFlow(null); refreshAmbient(); if (tab === "flows") renderPane();
}
function showPlayer(){ PL.root.classList.add("show"); stage.classList.add("playing"); }
function buildTrack(){
  PL.track.querySelectorAll(".pl-dot").forEach(d => d.remove());
  P.items.forEach((it, i) => { const b = document.createElement("button"); b.className = "pl-dot";
    const label = P.mode === "flow" ? `${i + 1}. ${byId[it.n].title}` : `${i + 1}. ${it.title}`; b.title = label; b.setAttribute("aria-label", label);
    b.onclick = () => go(i, true); PL.track.appendChild(b); });
  PL.kind.textContent = P.mode === "flow" ? flowById[P.id].name : "Architecture tour";
}
function updatePlayer(){
  if (!P) return; const n = P.items.length, i = P.i;
  PL.count.textContent = `${Math.max(0, i + 1)} / ${n}`;
  PL.now.textContent = i < 0 ? (P.mode === "flow" ? flowById[P.id].q : "Press play") : P.mode === "flow" ? stepTitle(i) : P.items[i].title;
  PL.play.textContent = P.playing ? "⏸ Pause" : (i >= n - 1 && P.stepDone ? "↺ Replay" : "▶ Play");
  PL.fill.style.transform = `scaleX(${n > 1 ? Math.max(0, i) / (n - 1) : 0})`;
  PL.track.querySelectorAll(".pl-dot").forEach((d, j) => { d.classList.toggle("done", j < i); d.classList.toggle("cur", j === i); });
  for (const b of badges) b.g.classList.toggle("cur", P.mode === "flow" && b.steps.includes(i));
  svg.classList.toggle("playing-step", i >= 0); measureBadges(); placeOverlay();
  if (tab === "flows") pane.querySelectorAll(".steps li").forEach((li, j) => { const on = P.mode === "flow" && j === i; li.classList.toggle("cur", on);
    if (on) li.scrollIntoView({block:"nearest", behavior: REDUCED ? "auto" : "smooth"}); });
}
function stepTitle(i){ const s = P.items[i], link = linkFor(P.id, i);
  const from = link.chain && link.chain.length ? byId[link.fromNode].title : (i > 0 && P.items[i-1].n !== s.n ? byId[P.items[i-1].n].title : null);
  return from ? `${from} → ${byId[s.n].title}` : byId[s.n].title; }
function play(){ if (!P) return;
  if (P.i >= P.items.length - 1 && P.stepDone){ P.playing = true; go(0, false); return; }
  P.playing = true; P.manual = false; updatePlayer(); kick();
  if (P.i < 0) go(0, false); else if (P.stepDone && !P.dwelling) advanceAfterDwell(GEN); }
function pause(){ if (!P) return; P.playing = false; P.manual = false; updatePlayer(); }
function togglePlay(){ if (!P) return; P.playing ? pause() : play(); }
function next(){ if (P && P.i < P.items.length - 1) go(P.i + 1, true); }
function prev(){ if (P && P.i > 0) go(P.i - 1, true); }
function restart(){ if (P) go(0, true); }
async function go(i, manual){
  if (!P) return; const my = ++GEN;
  cancelWaits(); cancelPacket(); P.dwelling = false;
  if (manual){ P.manual = true; }
  P.i = i; P.stepDone = false; updatePlayer();
  if (P.mode === "flow") await runFlowStep(i, my); else await runTourStep(i, my);
  if (!P || my !== GEN) return;
  P.stepDone = true; P.manual = false; updatePlayer();
  if (P.playing) advanceAfterDwell(my);
}
async function advanceAfterDwell(my){
  if (!P) return; P.dwelling = true;
  const it = P.items[P.i], txt = P.mode === "flow" ? it.t : it.text.join(" ");
  const ok = await wait(clamp(1200 + txt.length * 14, 2200, 5500), true);
  if (!P || my !== GEN) return; P.dwelling = false;
  if (!ok || !P.playing) return;
  if (P.i < P.items.length - 1) go(P.i + 1, false);
  else { P.playing = false; updatePlayer(); }
}
// Which arrows carry this step? Search the flow's own arrows (forward = call/data direction). A reply may run backwards
// along a call arrow between the zones in MAP.CALL_ZONES (browser, API, services, AI); database arrows are never reversed.
const CALL_ZONES = new Set(window.MAP.CALL_ZONES || []);
const linkCache = {};
function findChain(flowId, from, to){
  if (from === to) return null;
  const fe = EDGES.filter(e => e.path && (e.flows || []).includes(flowId));
  const adj = {}; const push = (a, x) => (adj[a] = adj[a] || []).push(x);
  for (const e of fe){ push(e.from, {e, to:e.to, rev:false, cost:1});
    const za = byId[e.from].zone, zb = byId[e.to].zone;
    if (CALL_ZONES.has(za) && CALL_ZONES.has(zb)) push(e.to, {e, to:e.from, rev:true, cost:1.6}); }   // replies run back along call arrows
  let frontier = [{node:from, cost:0, chain:[]}]; const best = {[from]:0};
  while (frontier.length){ frontier.sort((a, b) => a.cost - b.cost); const cur = frontier.shift();
    if (cur.node === to) return cur.chain;
    if (cur.chain.length >= 5) continue;
    for (const s of (adj[cur.node] || [])){ const c = cur.cost + s.cost; if (best[s.to] !== undefined && best[s.to] <= c) continue; best[s.to] = c;
      frontier.push({node:s.to, cost:c, chain:[...cur.chain, {e:s.e, rev:s.rev}]}); } }
  return null;
}
function linkFor(flowId, i){ const key = flowId + ":" + i; if (linkCache[key]) return linkCache[key];
  const steps = flowById[flowId].steps, to = steps[i].n; let out = {chain:null, fromNode:null, same: i > 0 && steps[i-1].n === to};
  if (!out.same) for (let j = i - 1; j >= Math.max(0, i - 3); j--){ const c = findChain(flowId, steps[j].n, to); if (c){ out = {chain:c, fromNode:steps[j].n, same:false}; break; } }
  return (linkCache[key] = out); }
function busyThread(th){ return new RegExp(window.MAP.BUSY || "thread|process", "i").test(th || "") && !/^browser/i.test(th || ""); }
async function runFlowStep(i, my){
  const s = P.items[i], n = byId[s.n], link = linkFor(P.id, i);
  for (const e of EDGES) e.g && e.g.classList.remove("live");
  P.live = link.chain || []; refreshAmbient();
  explainFlowStep(i, link);
  hideProc();
  const ids = [s.n, ...(link.chain || []).flatMap(c => [c.e.from, c.e.to])];
  const wide = boxTarget(bboxOf(ids, 70), 40, 1.05);
  await camTo(wide);
  if (!P || my !== GEN) return;
  if (link.chain){ for (const c of link.chain) c.e.g.classList.add("live"); if (link.fromNode) setActive([link.fromNode]); await travel(link.chain); }
  if (!P || my !== GEN) return;
  setActive([s.n]);
  if (s.th) showProc(n, s.th, busyThread(s.th));
  if (wide.k < 0.75) await camTo(boxTarget(bboxOf([s.n], 110), 40, 1.0));
}
async function runTourStep(i, my){
  const st = P.items[i]; clearStates();
  const ids = st.all ? [] : st.nodes.filter(id => byId[id]);
  const set = new Set(ids);
  for (const id of ids) byId[id].g.classList.add("stage-on");
  if (st.zone) zoneById[st.zone].g.classList.add("zon");
  P.stageEdges = EDGES.filter(e => e.path && set.has(e.from) && set.has(e.to));
  for (const e of P.stageEdges) e.g.classList.add("stage-on");
  svg.classList.toggle("touring", !st.all);
  P.live = []; refreshAmbient(); explainTour(i);
  if (st.all){ await fitAll(); return; }
  const z = st.zone ? zoneById[st.zone] : null, b = bboxOf(ids, 70);
  const box = z ? {x: Math.min(z.x, b.x), y: Math.min(z.y, b.y), w: Math.max(z.x + z.w, b.x + b.w) - Math.min(z.x, b.x), h: Math.max(z.y + z.h, b.y + b.h) - Math.min(z.y, b.y)} : b;
  await camTo(boxTarget(box, 40, 1.05));
  if (!P || my !== GEN) return;
  setActive(ids.slice(0, 1));
}
// ---------- "Explain this step" card: built only from the map's data ----------
function explainShow(html){ exIn.innerHTML = html; explain.classList.add("show"); explain.classList.remove("swap"); void explain.offsetWidth; explain.classList.add("swap"); }
function explainOverview(){ const f = flowById[P.id];
  explainShow(`<div class="ex-kicker">${esc(f.name)}</div><div class="ex-title">${esc(f.q)}</div><div class="ex-body"><p>${f.steps.length} steps. Press <b>▶ Play</b> (Space) to watch it run, or use ← → to step.</p></div>${exFoot(null)}`); }
function exFoot(nodeId){ return `<div class="ex-foot">${nodeId ? `<button data-full="${nodeId}">Full details</button>` : ""}<button data-min>${explain.classList.contains("min") ? "Show" : "Hide"} text</button></div>`; }
function explainFlowStep(i, link){
  const s = P.items[i], n = byId[s.n], d = n.d || {}, tag = n.tag || "confirmed";
  const from = link.chain && link.chain.length ? byId[link.fromNode] : null;
  const kicker = `${esc(flowById[P.id].name)} · step ${i + 1}/${P.items.length}`;
  const title = from ? `${esc(from.title)} → ${esc(n.title)}` : esc(n.title);
  let body = `<div class="ex-sec">What is happening?</div><p>${rich(s.t)}</p>`;
  const odd = (link.chain || []).filter(c => c.e.tag && c.e.tag !== "confirmed");
  if (odd.length) body += `<p class="ex-note">Travels over ${odd.map(c => `an <b>${esc(c.e.tag)}</b> arrow (${esc(byId[c.e.from].title)} → ${esc(byId[c.e.to].title)})`).join(", ")}: not a confirmed runtime call.</p>`;
  if ((link.chain || []).some(c => c.rev)) body += `<p class="muted" style="font-size:12px">Hollow packet = the reply travelling back along the call arrow.</p>`;
  if (!link.chain && !link.same && i > 0) body += `<p class="muted" style="font-size:12px">No arrow on the map links this step to the previous one, so nothing travels; the camera just moves here.</p>`;
  const kv = {files: (d.files || []).slice(0, 3), thread: s.th || d.thread, reads: d.reads, writes: d.writes || d.disk};
  let rows = ""; if (kv.files.length) rows += `<dt>Implementation</dt><dd>${kv.files.map(srcLink).join("<br>")}</dd>`;
  if (kv.thread) rows += `<dt>Runs on</dt><dd>${rich(kv.thread)}</dd>`;
  for (const k of ["reads","writes"]) if (kv[k]) rows += `<dt>${k === "reads" ? "Reads" : "Writes"}</dt><dd>${(Array.isArray(kv[k]) ? kv[k] : [kv[k]]).map(rich).join("<br>")}</dd>`;
  if (rows) body += `<dl class="kv">${rows}</dl>`;
  explainShow(`<div class="ex-kicker">${kicker} <span class="chip ${tag}">${esc(tag)}</span></div><div class="ex-title">${title}</div><div class="ex-body">${body}</div>${exFoot(n.id)}`);
}
function explainTour(i){
  const st = P.items[i];
  const chips = st.all ? "" : `<div class="ex-sec">Components</div><div class="ex-chips">${st.nodes.filter(id => byId[id]).map(id => `<button data-full="${id}">${esc(byId[id].title)}</button>`).join("")}</div>`;
  explainShow(`<div class="ex-kicker">Architecture tour · ${i + 1}/${P.items.length}</div><div class="ex-title">${esc(st.title)}</div><div class="ex-body">${st.text.filter(Boolean).map(t => `<p>${rich(t)}</p>`).join("")}${chips}</div>${exFoot(null)}`);
}
explain.addEventListener("click", ev => {
  const f = ev.target.closest("[data-full]"); if (f){ select(f.dataset.full, false); return; }
  if (ev.target.closest("[data-min]")){ explain.classList.toggle("min"); ev.target.textContent = explain.classList.contains("min") ? "Show text" : "Hide text"; return; }
  const a = ev.target.closest("[data-goto]"); if (a){ ev.preventDefault(); select(a.dataset.goto, true); } });
PL.play.onclick = togglePlay;
document.getElementById("plNext").onclick = next;
document.getElementById("plPrev").onclick = prev;
document.getElementById("plRestart").onclick = restart;
document.getElementById("plClose").onclick = () => exitPlayer(false);
document.getElementById("startMain").onclick = () => openFlow(window.MAP.MAIN_FLOW, true);
document.getElementById("startTour").onclick = openTour;

// ---------- keyboard ----------
document.addEventListener("keydown", ev => {
  if (ev.target.matches("input,select,textarea") || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const onButton = ev.target.matches("button, [role=button]");
  if (ev.key === " " && P && !onButton){ ev.preventDefault(); togglePlay(); }
  else if (ev.key === "ArrowRight" && P){ ev.preventDefault(); next(); }
  else if (ev.key === "ArrowLeft" && P){ ev.preventDefault(); prev(); }
  else if ((ev.key === "r" || ev.key === "R") && P) restart();
  else if (ev.key === "+" || ev.key === "=") zoomBy(1.3);
  else if (ev.key === "-") zoomBy(1/1.3);
  else if (ev.key === "0") fitAll();
  else if (ev.key === "Escape"){ if (P) exitPlayer(false); else { if (activeFlow) setFlow(null); clearSelection(); } }
});
// ---------- search ----------
const search = document.getElementById("search");
function searchHits(){ const q = search.value.trim().toLowerCase(), hits = [];
  svg.classList.toggle("searching", !!q);
  for (const n of NODES){ const hay = [n.title, n.sub, ...(n.lines||[]), JSON.stringify(n.d||{})].join(" ").toLowerCase(); const m = !!q && hay.includes(q);
    n.g.classList.toggle("match", m); if (m) hits.push(n.id); }
  return hits; }
let searchT = 0;
search.addEventListener("input", () => { const hits = searchHits(); clearTimeout(searchT);
  if (hits.length && hits.length <= 12) searchT = setTimeout(() => focusNodes(hits, 1.1), 180); });   // let typing settle before moving
search.addEventListener("keydown", ev => { if (ev.key === "Enter"){ const hits = searchHits(); if (hits.length) select(hits[0], true); }
  if (ev.key === "Escape"){ search.value = ""; searchHits(); search.blur(); } });
// ---------- deep links ----------
function setHash(){ const h = activeFlow ? "#flow=" + activeFlow : selected ? "#node=" + selected : ""; try { history.replaceState(null, "", h || location.pathname); } catch(e){} }
function readHash(){ const m = location.hash.match(/^#(flow|node)=([a-z0-9_]+)/); if (!m) return false;
  if (m[1] === "flow" && flowById[m[2]]) { openFlow(m[2], false); return true; } if (m[1] === "node" && byId[m[2]]) { select(m[2], true); return true; } return false; }
// ---------- start ----------
fitBox(BOUNDS, 30); renderPane(); readHash();
window.__map = {view: () => view, NODES, EDGES, setFlow, select, fitBox, BOUNDS, openFlow, openTour, exitPlayer, go, play, pause,
  player: () => P && {mode: P.mode, i: P.i, playing: P.playing, stepDone: P.stepDone}, linkFor,
  zoomTo: (k, x, y) => { stopCam(); const r = srect(); view = {k, x: r.width/2 - x*k, y: r.height/2 - y*k}; apply(); }};
})();
