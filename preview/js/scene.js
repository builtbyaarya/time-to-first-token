// Time to First Token: the 3D site.
// The site is drawn from the site plan in layout.js: every yard has its own zone, nothing overlaps, and the
// transmission line lands on the substation gantry. One fixed sun; the camera moves, the light never does.
// The build plays as a calm construction time-lapse: site prep, foundations, structure, then equipment arriving
// yard by yard. Nothing pops: every part eases in.
import * as THREE from "three";
import { STAGES } from "./model.js";
import { siteLayout, PARCEL, BLD, hallSpan, ROW_OFFSETS, RACKS_PER_ROW, RACK_PITCH, RACK_Z0, RACK_W, RACK_D } from "./layout.js";

const C = {
  bg: 0xf7f5f0, ground: 0xfffdf6, earth: 0xd9c9a6, graded: 0xe6e0d0, gravel: 0xd8d1bf, road: 0x9c9a94, roadLine: 0xe9e6dc,
  concrete: 0xcfcac0, floor: 0xe9e7e1, steel: 0x7a8794, wall: 0xf4f1e9, roof: 0xd5dbdc, dark: 0x3a3d44, cab: 0x4a7389,
  rack: 0x30343b, rackEmpty: 0xa9afb5, rackFace: 0x7b838f, cooler: 0xbdd1d6, pipe: 0x3b82b0, accent: 0x2f9a7e, glass: 0xc7e0ee,
  panel: 0x27457a, fence: 0xa3a99f, flag: 0xff5a1f, tower: 0x87909a, line: 0x5f646b, cold: 0xcfe3ee, hot: 0xeccdbd,
  xfmr: 0x6a8576, gen: 0xd6aa52, ups: 0x566580, cdu: 0x2f9488, pipeHot: 0xc4614a, turbine: 0xcbbb93, fan: 0x59646d, battery: 0xf1efe8, crane: 0xe0a02c,
};
const ease = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10); // smootherstep: no visible start or stop
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const sub = (p, a, b) => ease(clamp01((p - a) / (b - a)));
// item i of n starts a little after item i-1, so a yard fills in as a sequence, not all at once
const stagger = (p, i, n, span = 0.5) => { const s = n > 1 ? (i / (n - 1)) * (1 - span) : 0; return ease(clamp01((p - s) / span)); };

export class Site {
  constructor(canvas, opts = {}) {
    this.canvas = canvas; this.opts = opts;
    this.config = { power: "grid", bridge: "gas_turbine", cool: "liquid", mw: 100, redund: "n1" };
    this.time = 0; this.plan = null; this.cut = 0; this.cutTarget = 0; this.live = 0; this.held = null;
    this.needs = true; this.dirty = true; this.frames = 0; this.lastT = 0; this.fps = 0; this.triangles = 0; this.clock = 0;
    this.reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.weak = (navigator.hardwareConcurrency || 4) <= 2 || (navigator.deviceMemory && navigator.deviceMemory <= 2);
    this.phone = Math.min(innerWidth, innerHeight) < 640;
    this.ok = this._init();
  }

  _init() {
    let renderer;
    try {
      const probe = document.createElement("canvas"); if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) return false;
      renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.weak, alpha: false, powerPreference: "high-performance" });
    } catch (e) { return false; }
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.weak ? 1 : 2));
    renderer.setClearColor(C.bg, 1);
    renderer.shadowMap.enabled = !this.weak; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.localClippingEnabled = true;
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(C.bg);
    this.camera = new THREE.PerspectiveCamera(34, 1, 1, 1600);
    this.orbit = { theta: -0.75, phi: 0.98, dist: 205, target: new THREE.Vector3(0, 1, 3) };
    this._applyOrbit();

    // ---- the one fixed sun ----
    const sun = this.sun = new THREE.DirectionalLight(0xfff4e6, 2.6);
    sun.position.set(-78, 112, 54); sun.target.position.set(-12, 0, 0); scene.add(sun.target);
    sun.castShadow = !this.weak;
    const sc = sun.shadow.camera; sc.left = -98; sc.right = 98; sc.top = 80; sc.bottom = -80; sc.near = 20; sc.far = 320;
    const sm = this.phone ? 2048 : 4096; sun.shadow.mapSize.set(sm, sm);
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.12; sun.shadow.radius = 3;
    scene.add(sun);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d6cf, 0.85));
    scene.add(new THREE.AmbientLight(0xffffff, 0.25));

    // ---- section view: a level cut that lifts the roof off, so the halls and electrical rooms can be read from above ----
    this.clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 60);

    this._build();
    this._bindInput();
    this._resize();
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this._resize()).observe(this.canvas);
    addEventListener("resize", () => this._resize());
    this._loop();
    return true;
  }

  // ---------------------------------------------------------------------------------------------------
  // geometry helpers
  // ---------------------------------------------------------------------------------------------------
  _mat(color, extra = {}) {
    const { clipped, ...rest } = extra;
    const metal = color === C.steel || color === C.fan || color === C.tower;
    const m = new THREE.MeshStandardMaterial({ color, roughness: metal ? 0.55 : 0.85, metalness: metal ? 0.35 : 0.02, ...rest });
    if (clipped) { m.clippingPlanes = [this.clip]; m.clipShadows = true; }
    return m;
  }
  _box(w, h, d, color, extra = {}) {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0);
    const m = new THREE.Mesh(g, this._mat(color, extra)); m.castShadow = true; m.receiveShadow = true; this.triangles += 12; return m;
  }
  _cyl(r, h, color, extra = {}, seg = 14) {
    const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(0, h / 2, 0);
    const m = new THREE.Mesh(g, this._mat(color, extra)); m.castShadow = true; m.receiveShadow = true; this.triangles += seg * 4; return m;
  }
  _flat(z, color, y = 0.02) { // a ground pad for a zone
    const m = new THREE.Mesh(new THREE.PlaneGeometry(z.x1 - z.x0, z.z1 - z.z0), this._mat(color, { transparent: true, opacity: 0 }));
    m.rotation.x = -Math.PI / 2; m.position.set((z.x0 + z.x1) / 2, y, (z.z0 + z.z1) / 2); m.receiveShadow = true; m.userData.pad = true; this.triangles += 2; return m;
  }
  _inst(geo, color, count, extra = {}) {
    const m = new THREE.InstancedMesh(geo, this._mat(color, extra), count); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    this.triangles += (geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3) * count; return m;
  }
  _label(text, x, y, z, w = 15) {
    const cv = document.createElement("canvas"); cv.width = 640; cv.height = 128; const c = cv.getContext("2d");
    c.font = "600 54px 'IBM Plex Sans', system-ui, sans-serif"; const tw = Math.min(600, c.measureText(text).width + 64);
    c.fillStyle = "rgba(255,255,255,0.94)"; c.beginPath(); const x0 = (640 - tw) / 2; c.roundRect ? c.roundRect(x0, 14, tw, 100, 50) : c.rect(x0, 14, tw, 100); c.fill();
    c.strokeStyle = "rgba(31,92,82,0.35)"; c.lineWidth = 3; c.stroke();
    c.fillStyle = "#1c3f39"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(text, 320, 66, 560);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    s.scale.set(w, w / 5, 1); s.position.set(x, y, z); s.renderOrder = 10; s.visible = false; this.labelGroup.add(s); return s;
  }
  // a part eases in: it fades up and settles the last little way onto its pad, like a crane set-down in a time-lapse
  _appear(o, k, lift = 1.4) {
    if (k <= 0.004) { if (o.visible) o.visible = false; return; }
    o.visible = true; o.position.y = (o.userData.y0 || 0) + (1 - k) * lift;
    const a = Math.round(Math.min(1, k * 1.5) * 50) / 50;
    if (o.userData.a === a) return; o.userData.a = a;
    o.traverse((m) => { if (!m.material || m.userData.own) return; m.material.transparent = a < 1; m.material.opacity = a; m.castShadow = a > 0.7 && !m.userData.pad && !m.userData.noShadow; });
  }

  // ---- one piece of yard equipment, built at the origin with its footprint (w along x, d along z) ----
  _unit(kind, w, d) {
    const u = new THREE.Group(); const add = (m, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); u.add(m); return m; };
    const fan = (r, x, y, z) => { const f = add(this._cyl(r, 0.22, C.fan, {}, 18), x, y, z); const hub = add(this._cyl(r * 0.25, 0.3, C.dark, {}, 8), x, y, z); const blade = add(this._box(r * 1.7, 0.05, r * 0.28, C.cooler), x, y + 0.24, z); blade.userData.spin = true; this.fans.push(blade); return f; };
    if (kind === "gen") { add(this._box(w, 0.4, d * 0.9, C.dark)); add(this._box(w * 0.94, 2.3, d, C.gen), 0, 0.4); add(this._box(0.5, 1.9, d * 0.9, C.steel), w * 0.47, 0.5); add(this._cyl(0.2, 1.3, C.steel, {}, 8), -w * 0.3, 2.7, 0.3); }
    else if (kind === "xfmr") { add(this._box(1.8, 2.2, 1.4, C.xfmr)); for (const s of [-1, 1]) add(this._box(0.5, 1.8, 1.3, C.steel), s * 1.2, 0.15); for (let b = 0; b < 3; b++) add(this._cyl(0.1, 0.9, C.wall, {}, 6), -0.5 + b * 0.5, 2.2); add(this._cyl(0.28, 1.1, C.xfmr, {}, 10), 0.55, 2.2, -0.4).rotation.z = Math.PI / 2; }
    else if (kind === "firewall") add(this._box(w, 3.2, d, C.concrete));
    else if (kind === "gantry") { for (const s of [-1, 0, 1]) add(this._cyl(0.14, 5.2, C.steel, {}, 8), s * (w / 2 - 0.3)); add(this._box(w, 0.2, 0.25, C.steel), 0, 5.0); for (let i = 0; i < 3; i++) add(this._cyl(0.09, 0.7, C.wall, {}, 6), -1.6 + i * 1.6, 5.2); }
    else if (kind === "control") { add(this._box(w, 2.5, d, C.wall)); add(this._box(w + 0.3, 0.18, d + 0.3, C.roof), 0, 2.5); add(this._box(0.7, 1.7, 0.05, C.dark), -w * 0.25, 0, d / 2); }
    else if (kind === "drycooler") { for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(this._box(0.16, 0.7, 0.16, C.steel), sx * (w / 2 - 0.2), 0, sz * (d / 2 - 0.2)); add(this._box(w, 1.6, d, C.cooler), 0, 0.7); fan(0.95, -w / 4, 2.3, 0); fan(0.95, w / 4, 2.3, 0); }
    else if (kind === "ctower") { add(this._box(w, 3.4, d, C.cooler)); add(this._box(w + 0.2, 0.5, d + 0.2, C.concrete)); fan(1.5, 0, 3.4, 0); }
    else if (kind === "chiller") { add(this._box(w, 0.3, d * 0.9, C.dark)); add(this._box(w, 2.1, d, C.cooler), 0, 0.3); for (let i = 0; i < 3; i++) fan(0.85, -w / 3 + i * w / 3, 2.4, 0); }
    else if (kind === "turbine") { add(this._box(8, 2.6, 2.6, C.turbine), 1.7); add(this._box(2.4, 3.4, 2.8, C.cab), -4.5); add(this._cyl(0.7, 5, C.steel, {}, 12), 4.2, 2.6); }
    else if (kind === "engine") { add(this._box(w, 2.4, d, C.gen)); add(this._cyl(0.18, 2.6, C.steel, {}, 8), w * 0.35, 2.4); add(this._box(1.1, 0.5, d * 0.8, C.steel), -w * 0.3, 2.4); }
    else if (kind === "cell") { add(this._box(w, 2.0, d, C.cab)); add(this._box(w * 0.8, 0.12, d * 0.8, C.steel), 0, 2.0); }
    else if (kind === "battery") { add(this._box(w, 2.6, d, C.battery)); for (let i = 0; i < 4; i++) add(this._box(0.04, 2.1, 0.03, C.fence), -w / 2 + (i + 0.5) * w / 4, 0.25, d / 2); add(this._box(w * 0.9, 0.25, d * 0.5, C.steel), 0, 2.6); }
    else if (kind === "pcs") { add(this._box(w, 1.9, d, C.ups)); add(this._box(w * 0.5, 0.3, d * 0.7, C.steel), 0, 1.9); }
    return u;
  }

  _build() {
    const S = this.scene; this.fans = []; this.units = []; this.pads = {};
    const B = BLD; const BW = B.x1 - B.x0, BD = B.z1 - B.z0, BH = B.h; const bcx = (B.x0 + B.x1) / 2, bcz = (B.z0 + B.z1) / 2;
    this.B = { BW, BD, BH };
    this.labelGroup = new THREE.Group(); S.add(this.labelGroup); this.labels = [];
    const L0 = siteLayout({ power: "grid" });

    // ---- ground: open land that fades into the page, the parcel, then one pad per zone ----
    // (open land beyond the parcel is simply the page colour: the renderer clears to it, so there is no backdrop plane at all)
    const parcel = this.parcel = new THREE.Mesh(new THREE.PlaneGeometry(PARCEL.x1 - PARCEL.x0, PARCEL.z1 - PARCEL.z0), this._mat(C.earth, { transparent: true, opacity: 0 }));
    parcel.rotation.x = -Math.PI / 2; parcel.position.y = 0.0; parcel.receiveShadow = true; S.add(parcel);
    const zoneColor = (z) => z.kind === "road" ? C.road : z.id === "parking" ? C.road : z.id === "building" ? C.concrete : z.id === "solarPlot" ? C.graded : C.gravel;
    const padFor = (z) => { if (this.pads[z.id]) return this.pads[z.id]; const p = this._flat(z, zoneColor(z), z.kind === "road" ? 0.035 : 0.025); p.visible = false; S.add(p); this.pads[z.id] = p; return p; };
    for (const z of L0.zones) if (z.id !== "building" && z.id !== "gatehouse") padFor(z);
    const Lw = siteLayout({ power: "bridge", bridge: "solar_bess" }); for (const z of Lw.zones) if (z.id === "westYard" || z.id === "solarPlot") padFor(z);
    // road centre line and parking bays, so the road reads as a road
    this.roadMarks = new THREE.Group(); S.add(this.roadMarks);
    for (let z = -20; z < 44; z += 4) { const d = this._box(0.18, 0.02, 1.8, C.roadLine); d.position.set(-27, 0.04, z); d.castShadow = false; d.userData.noShadow = true; this.roadMarks.add(d); }
    for (let x = -22; x < 34; x += 4) { const d = this._box(1.8, 0.02, 0.18, C.roadLine); d.position.set(x, 0.04, 17.5); d.castShadow = false; d.userData.noShadow = true; this.roadMarks.add(d); }
    for (let x = -16; x <= 4.01; x += 2) { const d = this._box(0.1, 0.02, 2.4, C.roadLine); d.position.set(x, 0.04, 26.2); d.castShadow = false; d.userData.noShadow = true; this.roadMarks.add(d); }
    // survey stakes at the four corners
    this.stakes = new THREE.Group(); S.add(this.stakes);
    for (const [x, z] of [[PARCEL.x0, PARCEL.z0], [PARCEL.x1, PARCEL.z0], [PARCEL.x1, PARCEL.z1], [PARCEL.x0, PARCEL.z1]]) { const s = this._cyl(0.1, 1.6, C.fence, {}, 6); s.position.set(x, 0, z); this.stakes.add(s); const f = this._box(0.7, 0.4, 0.03, C.flag); f.position.set(x + 0.35, 1.2, z); this.stakes.add(f); }
    // perimeter fence with a gate where the access road comes in
    const gate = L0.zones.find(z => z.id === "roadA");
    const pts = [];
    for (let x = PARCEL.x0; x <= PARCEL.x1; x += 2) { pts.push([x, PARCEL.z0]); if (x < gate.x0 - 0.1 || x > gate.x1 + 0.1) pts.push([x, PARCEL.z1]); }
    for (let z = PARCEL.z0 + 2; z <= PARCEL.z1 - 2; z += 2) { pts.push([PARCEL.x0, z]); pts.push([PARCEL.x1, z]); }
    pts.sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0])); this.postPts = pts;
    const postGeo = new THREE.BoxGeometry(0.14, 1.8, 0.14); postGeo.translate(0, 0.9, 0);
    this.posts = this._inst(postGeo, C.fence, pts.length); S.add(this.posts);
    this.rails = new THREE.Group(); S.add(this.rails);
    const rail = (x0, z0, x1, z1) => { for (const y of [0.7, 1.5]) { const r = this._box(Math.abs(x1 - x0) + 0.06, 0.05, Math.abs(z1 - z0) + 0.06, C.fence); r.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); r.userData.noShadow = true; this.rails.add(r); } };
    rail(PARCEL.x0, PARCEL.z0, PARCEL.x1, PARCEL.z0); rail(PARCEL.x0, PARCEL.z0, PARCEL.x0, PARCEL.z1); rail(PARCEL.x1, PARCEL.z0, PARCEL.x1, PARCEL.z1);
    rail(PARCEL.x0, PARCEL.z1, gate.x0, PARCEL.z1); rail(gate.x1, PARCEL.z1, PARCEL.x1, PARCEL.z1);
    // gatehouse and the permit sign
    const gh = L0.zones.find(z => z.id === "gatehouse"); this.gatehouse = this._unit("control", gh.x1 - gh.x0, gh.z1 - gh.z0); this.gatehouse.position.set((gh.x0 + gh.x1) / 2, 0, (gh.z0 + gh.z1) / 2); S.add(this.gatehouse);
    const sign = this.sign = new THREE.Group(); sign.add(this._cyl(0.09, 2.4, C.steel, {}, 6)); const sb = this._box(3.0, 1.5, 0.1, C.wall); sb.position.y = 1.7; sign.add(sb); sign.position.set(-21.5, 0, 32.5); S.add(sign);

    // ---- power: the line comes in from the north and lands on the substation gantry ----
    this.towers = [];
    for (const t of L0.towers) {
      const g = new THREE.Group(); const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.7, 13, 6), this._mat(C.tower)); mast.position.y = 6.5; mast.castShadow = true; g.add(mast);
      for (const [y, w] of [[10.2, 6.2], [12.2, 4.4]]) { const arm = this._box(w, 0.22, 0.22, C.tower); arm.position.y = y; g.add(arm); }
      g.position.set(t.x, 0, t.z); S.add(g); this.towers.push(g);
    }
    const lp = []; const span = (x0, y0, z0, x1, y1, z1, sag) => { for (let k = 0; k < 10; k++) { const a = k / 10, b = (k + 1) / 10; lp.push(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a - Math.sin(a * Math.PI) * sag, z0 + (z1 - z0) * a, x0 + (x1 - x0) * b, y0 + (y1 - y0) * b - Math.sin(b * Math.PI) * sag, z0 + (z1 - z0) * b); } };
    const [t0, t1] = L0.towers; const e = L0.lineEnd;
    for (const dx of [-2.6, 0, 2.6]) { span(t1.x + dx, 10.2, t1.z - 40, t1.x + dx, 10.2, t1.z, 1.6); span(t1.x + dx, 10.2, t1.z, t0.x + dx, 10.2, t0.z, 1.2); span(t0.x + dx, 10.2, t0.z, e.x + dx * 0.62, 5.6, e.z, 0.7); }
    const xf = L0.objects.filter(o => o.kind === "xfmr"); for (const o of xf) span(o.cx, 5.0, e.z, o.cx, 3.1, o.cz, 0.15); // droppers from the bus to each transformer
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
    this.wires = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: C.line, transparent: true, opacity: 0 })); S.add(this.wires);
    const mkUnits = (L, zone, key, store) => { for (const o of L.objects.filter(o => o.zone === zone && !o.hall && o.hall !== 0)) { const u = this._unit(o.kind, o.w, o.d); u.position.set(o.cx, 0, o.cz); S.add(u); store.push({ u, kind: o.kind, key }); } };
    this.subUnits = []; mkUnits(L0, "substation", "sub", this.subUnits);
    // substation's own fence
    const sz = L0.zones.find(z => z.id === "substation"); this.subFence = new THREE.Group(); S.add(this.subFence);
    for (const [x0, z0, x1, z1] of [[sz.x0, sz.z0, sz.x1, sz.z0], [sz.x0, sz.z1, sz.x1 - 5.5, sz.z1], [sz.x0, sz.z0, sz.x0, sz.z1], [sz.x1, sz.z0, sz.x1, sz.z1]]) { const r = this._box(Math.abs(x1 - x0) + 0.08, 1.5, Math.abs(z1 - z0) + 0.08, C.fence, { transparent: true, opacity: 0.45 }); r.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); r.userData.own = true; r.castShadow = false; this.subFence.add(r); }
    // standby generators: one aligned row, four or six depending on redundancy
    this.genSets = {}; for (const r of ["n1", "2n"]) { const arr = []; mkUnits(siteLayout({ redund: r }), "genYard", "gen", arr); this.genSets[r] = arr; }
    // cooling yard, one set per cooling choice
    this.coolSets = {}; for (const c of ["liquid", "liquid_tower", "air"]) { const arr = []; mkUnits(siteLayout({ cool: c }), "coolYard", "cool", arr); this.coolSets[c] = arr; }
    // onsite generation yard on the west side, one set per choice; solar sits on its own set-back plot
    this.onsiteSets = {}; for (const b of ["gas_turbine", "recip", "fuel_cell", "solar_bess"]) { const arr = []; mkUnits(siteLayout({ power: "bridge", bridge: b }), "westYard", "onsite", arr); this.onsiteSets[b] = arr; }
    const pvs = Lw.objects.filter(o => o.kind === "pv"); this.pvPts = pvs.map(o => [o.cx, o.cz]);
    const pg = new THREE.BoxGeometry(pvs[0].w, 0.08, 2.3); pg.rotateX(0.42); pg.translate(0, 1.1, 0); this.pv = this._inst(pg, C.panel, pvs.length, { roughness: 0.35, metalness: 0.3 }); S.add(this.pv);
    const lgGeo = new THREE.BoxGeometry(0.12, 1.0, 0.12); lgGeo.translate(0, 0.5, 0); this.pvLegs = this._inst(lgGeo, C.steel, pvs.length * 4); S.add(this.pvLegs);
    const sp = Lw.zones.find(z => z.id === "solarPlot"); this.solarFence = new THREE.Group(); S.add(this.solarFence);
    for (const [x0, z0, x1, z1] of [[sp.x0, sp.z0, sp.x1, sp.z0], [sp.x0, sp.z1, sp.x1, sp.z1], [sp.x0, sp.z0, sp.x0, sp.z1], [sp.x1, sp.z0, sp.x1, sp.z1]]) { const r = this._box(Math.abs(x1 - x0) + 0.08, 1.3, Math.abs(z1 - z0) + 0.08, C.fence, { transparent: true, opacity: 0.4 }); r.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); r.userData.own = true; r.castShadow = false; this.solarFence.add(r); }
    // the buried collector from the solar plot to the battery yard, drawn as a trench line on the ground
    const tr = this.trench = this._box(sp.x1 - -44 > 0 ? (-44 - sp.x1) : 10, 0.02, 0.5, C.gravel); tr.position.set((sp.x1 + -44) / 2, 0.03, 6); tr.castShadow = false; tr.userData.noShadow = true; S.add(tr);

    // ---- the building: three data halls with an electrical room beside each ----
    const bld = this.bld = new THREE.Group(); S.add(bld);
    const slab = this.slab = this._box(BW + 1.2, 0.3, BD + 1.2, C.concrete); slab.position.set(bcx, 0, bcz); bld.add(slab);
    const hallZ0 = B.gallery, hallD = B.z1 - B.gallery, hallCz = (B.gallery + B.z1) / 2;
    this.aisles = []; this.cont = []; this.trays = []; this.busway = [];
    for (let h = 0; h < B.halls; h++) {
      const s = hallSpan(h);
      const fl = this._box(s.w - 0.5, 0.05, hallD - 0.5, C.floor); fl.position.set(s.cx, 0.3, hallCz); fl.castShadow = false; fl.userData.noShadow = true; bld.add(fl); this.aisles.push({ m: fl, h, order: 0 });
      const rowLen = RACKS_PER_ROW * RACK_PITCH + 0.6, rowCz = RACK_Z0 + (RACKS_PER_ROW - 1) * RACK_PITCH / 2;
      for (const dx of [-5.9, 0, 5.9]) { const a = this._box(dx === 0 ? 3.7 : 1.3, 0.03, rowLen, C.cold); a.position.set(s.cx + dx, 0.35, rowCz); a.castShadow = false; a.userData.noShadow = true; bld.add(a); this.aisles.push({ m: a, h, order: 1 }); }
      for (const dx of [-3.55, 3.55]) {
        const a = this._box(1.0, 0.03, rowLen, C.hot); a.position.set(s.cx + dx, 0.35, rowCz); a.castShadow = false; a.userData.noShadow = true; bld.add(a); this.aisles.push({ m: a, h, order: 1 });
        // hot aisle containment: a clear roof over the aisle between two rows, and doors at both ends
        const g = new THREE.Group(); const top = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, rowLen), new THREE.MeshStandardMaterial({ color: C.glass, transparent: true, opacity: 0, roughness: 0.25, depthWrite: false })); top.position.y = 2.56; g.add(top);
        for (const sgn of [-1, 1]) { const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.2, 0.05), top.material); door.position.set(0, 1.4, sgn * rowLen / 2); g.add(door); }
        g.position.set(s.cx + dx, 0.0, rowCz); bld.add(g); this.cont.push({ g, mat: top.material, h });
      }
      for (const [dx] of ROW_OFFSETS) { const t = this._box(0.45, 0.07, rowLen, C.steel); t.position.set(s.cx + dx, 2.72, rowCz); t.userData.noShadow = true; bld.add(t); this.trays.push({ m: t, h }); }
      const bw = this._box(0.3, 0.2, hallD - 1.5, C.accent); bw.position.set(s.cx, 2.62, hallCz); bw.userData.noShadow = true; bld.add(bw); this.busway.push(bw);
      this.labels.push({ s: this._label(`Data hall ${h + 1}`, s.cx, 4.6, hallCz + 1.5), when: "cut" });
    }
    this.labels.push({ s: this._label("Electrical rooms", bcx, 4.6, (B.z0 + B.gallery) / 2 - 0.4, 14), when: "cut" });
    // structure: perimeter and partition columns (the halls are clear span), roof steel, one roof panel per hall, walls
    this.colPts = []; const xs = []; for (let i = 0; i <= 6; i++) xs.push(B.x0 + i * BW / 6);
    for (const z of [B.z0, B.gallery, B.z1]) for (const x of xs) this.colPts.push([x, z]);
    for (const x of [B.x0, hallSpan(1).x0, hallSpan(2).x0, B.x1]) for (const z of [0.67, 5.83]) this.colPts.push([x, z]);
    const colGeo = new THREE.BoxGeometry(0.4, BH, 0.4); colGeo.translate(0, BH / 2, 0); this.cols = this._inst(colGeo, C.steel, this.colPts.length, { clipped: true }); bld.add(this.cols);
    this.beams = new THREE.Group(); bld.add(this.beams);
    for (const z of [B.z0, B.gallery, B.z1]) { const b = this._box(BW, 0.34, 0.3, C.steel, { clipped: true }); b.position.set(bcx, BH - 0.34, z); this.beams.add(b); }
    for (const x of xs) { const b = this._box(0.3, 0.34, BD, C.steel, { clipped: true }); b.position.set(x, BH - 0.34, bcz); this.beams.add(b); }
    this.roofs = []; for (let h = 0; h < B.halls; h++) { const s = hallSpan(h); const r = this._box(s.w + (h === 0 || h === B.halls - 1 ? 0.3 : 0), 0.36, BD + 0.6, C.roof, { clipped: true }); r.position.set(s.cx + (h === 0 ? -0.15 : h === B.halls - 1 ? 0.15 : 0), BH, bcz); r.userData.y0 = BH; bld.add(r); this.roofs.push(r); }
    this.walls = []; this.caps = []; const wall = (w, d, x, z, hgt = BH, col = C.wall) => { const m = this._box(w, hgt, d, col, { clipped: true }); m.position.set(x, 0, z); bld.add(m); this.walls.push(m);
      const cap = this._box(w, 0.05, d, C.dark, { transparent: true, opacity: 0 }); cap.position.set(x, 2.93, z); cap.castShadow = false; cap.visible = false; cap.userData.own = true; bld.add(cap); this.caps.push(cap); return m; };
    wall(BW, 0.3, bcx, B.z0); wall(0.3, BD, B.x0, bcz); wall(0.3, BD, B.x1, bcz); wall(BW, 0.3, bcx, B.z1);
    this.partitions = [wall(BW - 0.3, 0.2, bcx, B.gallery, BH - 0.4), wall(0.2, BD - 0.3, hallSpan(1).x0, bcz, BH - 0.4), wall(0.2, BD - 0.3, hallSpan(2).x0, bcz, BH - 0.4)];
    // tower crane for the structure stages: arrives with the foundations, leaves once the shell is closed
    const crane = this.crane = new THREE.Group(); crane.add(this._box(1.6, 0.4, 1.6, C.concrete)); const cm = this._box(0.7, 17, 0.7, C.crane); crane.add(cm);
    const jib = this.jib = new THREE.Group(); const j1 = this._box(24, 0.5, 0.5, C.crane); j1.position.set(7, 0, 0); jib.add(j1); const cw = this._box(2.2, 1.2, 1.2, C.concrete); cw.position.set(-4, -0.9, 0); jib.add(cw); const cab = this._box(1.2, 1.2, 1.0, C.wall); cab.position.set(0.9, -1.3, 0.7); jib.add(cab); const hook = this.hook = this._box(0.12, 6, 0.12, C.dark); hook.position.set(12, -6, 0); jib.add(hook); jib.position.y = 17; crane.add(jib);
    crane.position.set(-8, 0, 13); S.add(crane);

    // ---- equipment inside: electrical rooms, CDUs, and the racks ----
    const Li = L0.objects.filter(o => o.hall != null);
    this.elecCabs = []; this.cdus = [];
    for (const o of Li) {
      if (o.kind === "swgr" || o.kind === "ups" || o.kind === "upsbatt") { const g = new THREE.Group(); const c = this._box(o.w - 0.06, o.kind === "swgr" ? 2.3 : 2.0, o.d, o.kind === "swgr" ? C.cab : o.kind === "ups" ? C.ups : C.dark); g.add(c); const st = this._box(o.w - 0.3, 0.12, 0.03, C.wall); st.position.set(0, 1.7, o.d / 2); g.add(st); g.position.set(o.cx, 0.3, o.cz); g.userData.y0 = 0.3; bld.add(g); this.elecCabs.push(g); }
      if (o.kind === "cdu") { const g = new THREE.Group(); g.add(this._box(o.w, 2.0, o.d, C.cdu)); g.position.set(o.cx, 0.3, o.cz); g.userData.y0 = 0.3; bld.add(g); this.cdus.push(g); }
    }
    this.pipes = []; for (let k = 0; k < 2; k++) { const col = k ? C.pipeHot : C.pipe; const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, BW + 2.4, 10), this._mat(col)); p.rotation.z = Math.PI / 2; p.position.set(bcx + 2.2, 2.75 - k * 0.42, B.z1 - 0.45); p.castShadow = true; bld.add(p); this.pipes.push(p);
      const q = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 15, 10), this._mat(col)); q.rotation.x = Math.PI / 2; q.position.set(22.3 + k * 0.45, 2.75 - k * 0.42, 3.05); q.castShadow = true; bld.add(q); this.pipes.push(q); }
    const rows = Li.filter(o => o.kind === "rackrow"); this.rackPts = [];
    for (const r of rows) for (let i = 0; i < RACKS_PER_ROW; i++) this.rackPts.push([r.cx, RACK_Z0 + i * RACK_PITCH, r.face]);
    this.rackN = this.rackPts.length;
    const body = new THREE.BoxGeometry(RACK_D, 2.2, RACK_W); body.translate(0, 1.1, 0);
    this.rackBody = this._inst(body, 0xffffff, this.rackN, { roughness: 0.7 }); bld.add(this.rackBody);
    const door = new THREE.BoxGeometry(0.04, 2.0, RACK_W - 0.1); door.translate(RACK_D / 2 + 0.02, 1.12, 0);
    this.rackDoor = this._inst(door, C.rackFace, this.rackN, { roughness: 0.5, metalness: 0.2 }); this.rackDoor.castShadow = false; bld.add(this.rackDoor);
    const led = new THREE.BoxGeometry(0.05, 0.07, RACK_W - 0.2); led.translate(RACK_D / 2 + 0.03, 1.98, 0);
    this.rackLed = this._inst(led, 0xffffff, this.rackN, { roughness: 0.3, emissive: new THREE.Color(C.accent), emissiveIntensity: 0 }); this.rackLed.castShadow = false; bld.add(this.rackLed);
    const capG = new THREE.BoxGeometry(RACK_D - 0.14, 0.03, RACK_W - 0.14); capG.translate(0, 2.215, 0);
    this.rackCap = this._inst(capG, 0x6f7783, this.rackN, { roughness: 0.6 }); this.rackCap.castShadow = false; bld.add(this.rackCap);
    this.colE = new THREE.Color(C.rackEmpty); this.colL = new THREE.Color(C.rack); this.colT = new THREE.Color();

    // ---- yard labels, shown with the section view so the site reads like a site plan ----
    const seen = new Set(); for (const L of [L0, Lw]) for (const z of L.zones) { if (!z.label || z.id === "building" || seen.has(z.id)) continue; seen.add(z.id); if (z.id === "westYard") continue; this.labels.push({ s: this._label(z.label, (z.x0 + z.x1) / 2, 5.4, z.id === "roadA" ? 36 : (z.z0 + z.z1) / 2, 12), when: z.id, zone: z.id }); }
    this.westLabels = {}; for (const b of ["gas_turbine", "recip", "fuel_cell", "solar_bess"]) { const z = siteLayout({ power: "bridge", bridge: b }).zones.find(z => z.id === "westYard"); this.westLabels[b] = this._label(z.label, (z.x0 + z.x1) / 2, 5.4, (z.z0 + z.z1) / 2, 12); }
    this.coolLabels = {}; for (const c of ["liquid", "liquid_tower", "air"]) { const z = siteLayout({ cool: c }).zones.find(z => z.id === "coolYard"); this.coolLabels[c] = this._label(z.label, (z.x0 + z.x1) / 2, 5.4, (z.z0 + z.z1) / 2, 12); }
    this.labels = this.labels.filter(l => { if (l.zone === "coolYard") { l.s.visible = false; return false; } return true; });

    // ---- commissioning lamps, the heat haze over the coolers, and the first token ----
    this.lamps = {}; const lampGeo = new THREE.SphereGeometry(0.34, 12, 8);
    const mkLamp = (name, x, y, z) => { const m = new THREE.Mesh(lampGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(C.accent), emissiveIntensity: 0, roughness: 0.4 })); m.position.set(x, y, z); m.visible = false; S.add(m); this.lamps[name] = m; };
    mkLamp("substation", e.x, 6.4, e.z); mkLamp("gens", bcx, 4.0, -16); mkLamp("ups", bcx, BH + 1.0, (B.z0 + B.gallery) / 2); mkLamp("cooling", 26.5, 4.6, 2); mkLamp("racks", bcx, BH + 1.0, hallCz);
    const hazeMat = this.hazeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uA: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform float uT; uniform float uA;
        float n(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        void main(){ float y = vUv.y; float w = sin(vUv.x*22.0 + uT*3.0 + sin(y*9.0+uT)*2.0)*0.5+0.5; float v = w * (1.0 - y) * y * 4.0;
          float g = n(floor(vUv*40.0 + uT*8.0)); gl_FragColor = vec4(0.93,0.93,0.92, uA * v * (0.3 + 0.3*g)); }`
    });
    this.haze = []; for (const rot of [0, Math.PI / 2]) { const hz = new THREE.Mesh(new THREE.PlaneGeometry(rot ? 16 : 7, 6), hazeMat); hz.position.set(26.5, 5.6, 2); hz.rotation.y = rot; S.add(hz); this.haze.push(hz); }
    const tok = this.token = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(C.accent), emissiveIntensity: 0, roughness: 0.3, transparent: true, opacity: 0 }));
    tok.position.set(bcx, BH + 3, bcz); tok.castShadow = false; S.add(tok);
    this.update();
  }

  // ---------------------------------------------------------------------------------------------------
  // state in → geometry out
  // ---------------------------------------------------------------------------------------------------
  setPlan(plan, config) {
    const was = this._solar(); this.plan = plan; this.config = { ...this.config, ...config }; this.dirty = true;
    if (was !== this._solar() && !this.userMoved) { this._frame(); }
  }
  setTime(months) { this.time = months; this.dirty = true; }
  setHeld(stage) { this.held = stage; this.dirty = true; }
  setCut(on) { this.cutTarget = on ? 1 : 0; this.needs = true; }
  _solar() { return this.config.power !== "grid" && this.config.bridge === "solar_bess"; }

  progress() {
    const tp = {}; const pl = this.plan; if (!pl) return tp;
    for (const t of pl.tasks) { const slip = t.slip || 0, a = t.es + slip, b = t.ef; tp[t.id] = b <= a ? (this.time >= b ? 1 : 0) : clamp01((this.time - a) / (b - a)); }
    return tp;
  }
  _padIn(id, k) { const p = this.pads[id]; if (!p) return; p.visible = k > 0.004; p.material.opacity = k; p.material.transparent = k < 1; }

  update() {
    const tp = this.progress(); const cfg = this.config; const T = (id) => tp[id] ?? 0;
    const m4 = this._m4 || (this._m4 = new THREE.Matrix4()), pos = this._p || (this._p = new THREE.Vector3()), scl = this._s || (this._s = new THREE.Vector3()), quat = this._q || (this._q = new THREE.Quaternion()), qFlip = this._qf || (this._qf = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
    const onsite = cfg.power !== "grid" ? cfg.bridge : null; const solar = onsite === "solar_bess";
    const redKey = cfg.redund === "n1" ? "n1" : "2n";

    // 1. site prep: stakes with the survey; clearing and grading the parcel; roads; fence
    const G = T("grading"), Sv = T("survey");
    this.stakes.visible = Sv > 0.02 && G < 0.999;
    this.parcel.visible = G > 0.004; this.parcel.material.opacity = sub(G, 0.0, 0.3); this.parcel.material.transparent = G < 0.3;
    this.parcel.material.color.setHex(C.earth).lerp(this.colT.setHex(C.graded), sub(G, 0.3, 0.7));
    for (const id of ["roadA", "roadB", "roadC"]) this._padIn(id, sub(G, 0.5, 0.85));
    this._padIn("parking", sub(G, 0.75, 1)); this._appear(this.roadMarks, sub(G, 0.85, 1), 0);
    const pp = sub(G, 0.45, 0.95), n = this.postPts.length;
    for (let i = 0; i < n; i++) { const k = stagger(pp, i, n, 0.12); pos.set(this.postPts[i][0], 0, this.postPts[i][1]); scl.set(k > 0 ? 1 : 0, k, k > 0 ? 1 : 0); m4.compose(pos, quat.identity(), scl); this.posts.setMatrixAt(i, m4); }
    this.posts.instanceMatrix.needsUpdate = true;
    this._appear(this.rails, sub(G, 0.9, 1), 0); this._appear(this.gatehouse, sub(G, 0.8, 1));
    this._appear(this.sign, sub(T("zoning"), 0.85, 1), 0.8);

    // 2. power: substation pad, towers and the line, the gantry, then the transformers once they have arrived
    const Sb = T("substation"), Lp = T("lpt");
    this._padIn("substation", sub(Sb, 0, 0.2)); this._appear(this.subFence, sub(Sb, 0.1, 0.3), 0);
    this.towers.forEach((t, i) => { const k = sub(Sb, 0.05 + i * 0.08, 0.35 + i * 0.08); t.visible = k > 0.004; t.scale.y = Math.max(0.001, k); });
    this.wires.material.opacity = sub(Sb, 0.45, 0.65) * 0.9; this.wires.visible = Sb > 0.45;
    let xi = 0; for (const { u, kind } of this.subUnits) {
      if (kind === "xfmr") { const i = xi++; this._appear(u, Lp >= 1 ? sub(Sb, 0.5 + i * 0.1, 0.72 + i * 0.1) : 0, 2.2); }
      else if (kind === "gantry") this._appear(u, sub(Sb, 0.25, 0.45), 0.6);
      else this._appear(u, sub(Sb, 0.3, 0.55), 1.0);
    }
    // onsite generation in the west yard; solar on its own plot
    const Gi = T("geninst");
    this._padIn("westYard", onsite ? sub(Gi, 0, 0.15) : 0); this._padIn("solarPlot", solar ? sub(Gi, 0, 0.15) : 0);
    for (const [k, arr] of Object.entries(this.onsiteSets)) arr.forEach(({ u }, i) => this._appear(u, k === onsite ? stagger(sub(Gi, solar ? 0.45 : 0.12, 0.98), i, arr.length, 0.4) : 0, 1.8));
    const pvp = solar ? sub(Gi, 0.1, 0.7) : 0; const np = this.pvPts.length; let li = 0;
    for (let i = 0; i < np; i++) { const k = stagger(pvp, i, np, 0.25); const [x, z] = this.pvPts[i]; pos.set(x, (1 - k) * 0.6, z); scl.set(k, k > 0 ? 1 : 0, k > 0 ? 1 : 0); m4.compose(pos, quat.identity(), scl); this.pv.setMatrixAt(i, m4);
      for (const dx of [-6, -2, 2, 6]) { pos.set(x + dx, 0, z); scl.set(k > 0 ? 1 : 0, k, k > 0 ? 1 : 0); m4.compose(pos, quat, scl); this.pvLegs.setMatrixAt(li++, m4); } }
    this.pv.instanceMatrix.needsUpdate = true; this.pvLegs.instanceMatrix.needsUpdate = true; this.pv.visible = this.pvLegs.visible = solar && pvp > 0;
    this._appear(this.solarFence, solar ? sub(Gi, 0.05, 0.25) : 0, 0); this._appear(this.trench, solar ? sub(Gi, 0.4, 0.6) : 0, 0);

    // 3. foundations and structure, with the crane on site while steel goes up
    const Fd = T("foundations"), Sh = T("shell"), E = T("electrical");
    const sk = sub(Fd, 0.1, 0.9); this.slab.visible = sk > 0.004; this.slab.scale.y = Math.max(0.001, sk);
    const cp = sub(Sh, 0.0, 0.42), nc = this.colPts.length;
    for (let i = 0; i < nc; i++) { const k = stagger(cp, i, nc, 0.3); pos.set(this.colPts[i][0], 0.3, this.colPts[i][1]); scl.set(k > 0 ? 1 : 0, k, k > 0 ? 1 : 0); m4.compose(pos, quat.identity(), scl); this.cols.setMatrixAt(i, m4); }
    this.cols.instanceMatrix.needsUpdate = true;
    this._appear(this.beams, sub(Sh, 0.36, 0.55), 1.2);
    this.roofs.forEach((r, i) => this._appear(r, sub(Sh, 0.5 + i * 0.07, 0.68 + i * 0.07), 2.4));
    this.walls.forEach((w, i) => { const k = i < 4 ? sub(Sh, 0.62 + i * 0.05, 0.86 + i * 0.045) : sub(Sh, 0.7, 0.95); w.visible = k > 0.004; w.scale.y = Math.max(0.001, k); });
    const craneK = Math.min(sub(Fd, 0.0, 0.25), 1 - sub(E, 0.0, 0.25)); this._appear(this.crane, craneK, 0); this.jib.rotation.y = 0.6 + (Fd * 0.8 + Sh * 2.4); this.hook.scale.y = 0.6 + 0.4 * Math.sin((Fd + Sh) * 9);

    // 4. equipment arrives: electrical rooms and generators, then cooling, then the white space
    this.elecCabs.forEach((c, i) => this._appear(c, stagger(sub(E, 0.08, 0.7), i, this.elecCabs.length, 0.35), 1.0));
    this.busway.forEach((b, i) => { const k = sub(E, 0.6 + i * 0.08, 0.85 + i * 0.05); b.visible = k > 0.004; b.scale.z = Math.max(0.001, k); });
    this._padIn("genYard", sub(E, 0.1, 0.3));
    for (const [k, arr] of Object.entries(this.genSets)) arr.forEach(({ u }, i) => this._appear(u, k === redKey ? stagger(sub(E, 0.3, 0.95), i, arr.length, 0.4) : 0, 2.0));
    const Co = T("mechanical"); const liquid = cfg.cool !== "air";
    this._padIn("coolYard", sub(Co, 0, 0.15));
    for (const [k, arr] of Object.entries(this.coolSets)) arr.forEach(({ u }, i) => this._appear(u, k === cfg.cool ? stagger(sub(Co, 0.08, 0.7), i, arr.length, 0.4) : 0, 2.0));
    this.cdus.forEach((c, i) => this._appear(c, liquid ? stagger(sub(Co, 0.5, 0.9), i, this.cdus.length, 0.4) : 0, 1.0));
    this.pipes.forEach((p, i) => { const k = liquid ? sub(Co, 0.65 + (i % 2) * 0.08, 0.95) : 0; p.visible = k > 0.004; p.scale.y = Math.max(0.001, k); });
    const Wsp = T("whitespace");
    for (const a of this.aisles) this._appear(a.m, sub(Wsp, a.order * 0.12 + a.h * 0.05, 0.3 + a.order * 0.12 + a.h * 0.05), 0);
    for (const t of this.trays) this._appear(t.m, sub(Wsp, 0.25 + t.h * 0.05, 0.5 + t.h * 0.05), 0.5);
    for (const c of this.cont) { const k = sub(Wsp, 0.8 + c.h * 0.04, 1.0); c.g.visible = k > 0.004; c.mat.opacity = 0.3 * k; }
    // racks: cabinets roll in row by row; compute then lights them, row by row
    const N = this.rackN, W = 10; const fe = sub(Wsp, 0.4, 0.98) * (N + W);
    const ps = cfg.phaseShare || 1; const fl = (ease(T("compute")) * ps + (ps < 1 ? ease(T("compute2")) * (1 - ps) : 0)) * (N + W);
    for (let i = 0; i < N; i++) {
      const [x, z, face] = this.rackPts[i]; const ke = ease(clamp01((fe - i) / W)), kl = ease(clamp01((fl - i) / W));
      pos.set(x, 0.33, z); const q = face > 0 ? quat.identity() : qFlip;
      scl.set(ke > 0 ? 1 : 0, ke, ke > 0 ? 1 : 0); m4.compose(pos, q, scl); this.rackBody.setMatrixAt(i, m4);
      this.rackBody.setColorAt(i, this.colT.copy(this.colE).lerp(this.colL, kl));
      scl.set(kl > 0 ? 1 : 0, kl, kl > 0 ? 1 : 0); m4.compose(pos, q, scl); this.rackDoor.setMatrixAt(i, m4); this.rackLed.setMatrixAt(i, m4); this.rackCap.setMatrixAt(i, m4);
    }
    this.rackBody.instanceMatrix.needsUpdate = true; this.rackDoor.instanceMatrix.needsUpdate = true; this.rackLed.instanceMatrix.needsUpdate = true; this.rackCap.instanceMatrix.needsUpdate = true; if (this.rackBody.instanceColor) this.rackBody.instanceColor.needsUpdate = true;

    // 5. commissioning lights each system in turn; then the site goes live
    const C12 = T("cx12"), C34 = T("cx34");
    const lampOn = { substation: sub(C12, 0.2, 0.6), gens: sub(C12, 0.6, 1.0), ups: sub(C34, 0.0, 0.35), cooling: sub(C34, 0.35, 0.7), racks: sub(C34, 0.7, 1.0) };
    for (const [k, on] of Object.entries(lampOn)) { const l = this.lamps[k]; l.visible = on > 0; l.material.emissiveIntensity = 1.6 * on; l.scale.setScalar(0.6 + 0.4 * on); }
    this.ist = T("cx5") > 0 && T("cx5") < 1 ? 1 : 0;
    this.live = T("bringup");
    this.rackLed.material.emissiveIntensity = 2.2 * Math.max(this.ist * 0.5, this.live);
    this.hazeMat.uniforms.uA.value = 0.5 * sub(this.live, 0.1, 0.6); for (const h of this.haze) h.visible = this.live > 0.1;
    const tk = sub(this.live, 0.55, 1.0); this.token.visible = tk > 0.004;
    this.token.material.opacity = tk; this.token.material.emissiveIntensity = 1.2 * tk; this.token.position.y = this.B.BH + 2 + tk * 2; this.token.rotation.y = tk * 1.3;
    this._labels();
    this.dirty = false; this.needs = true;
  }
  _labels() {
    const a = this.cut; const wallsUp = this.walls[0].visible && this.walls[0].scale.y > 0.6; for (const c of this.caps) { c.visible = a > 0.5 && wallsUp; c.material.opacity = clamp01((a - 0.5) * 2); } const cfg = this.config; const onsite = cfg.power !== "grid" ? cfg.bridge : null;
    const set = (s, on) => { const k = on ? a : 0; s.visible = k > 0.02; s.material.opacity = k; };
    for (const l of this.labels) set(l.s, l.when === "cut" || (this.pads[l.zone] && this.pads[l.zone].visible) || l.zone === "gatehouse");
    for (const [k, s] of Object.entries(this.westLabels)) set(s, k === onsite && this.pads.westYard.visible);
    for (const [k, s] of Object.entries(this.coolLabels)) set(s, k === cfg.cool && this.pads.coolYard.visible);
  }

  // ---------------------------------------------------------------------------------------------------
  // camera, input, loop
  // ---------------------------------------------------------------------------------------------------
  _applyOrbit() {
    const o = this.orbit; const c = this.camera;
    c.position.set(o.target.x + o.dist * Math.sin(o.phi) * Math.sin(o.theta), o.target.y + o.dist * Math.cos(o.phi), o.target.z + o.dist * Math.sin(o.phi) * Math.cos(o.theta));
    c.lookAt(o.target); this.needs = true;
  }
  _bindInput() {
    const el = this.canvas; let drag = null; const pts = new Map(); let pinch = 0;
    el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) drag = [e.clientX, e.clientY]; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    el.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this._zoom(pinch / d); pinch = d; return; }
      if (!drag) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; drag = [e.clientX, e.clientY];
      this.orbit.theta -= dx * 0.006; this.orbit.phi = Math.max(0.12, Math.min(1.38, this.orbit.phi - dy * 0.005)); this._applyOrbit(); this.userMoved = true;
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; if (pts.size === 0) drag = null; else { const [a] = [...pts.values()]; drag = a; } };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", (e) => { e.preventDefault(); this._zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  }
  _zoom(f) { this.orbit.dist = Math.max(36, Math.min(520, this.orbit.dist * f)); this._applyOrbit(); this.userMoved = true; }
  fitDist() { const a = (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1); return (this._solar() ? 232 : 168) / Math.min(1, a / 1.25); }
  _home() { return this._solar() ? [-22, 1, 3] : [0, 1, 3]; }
  _frame() { const h = this._home(); this.orbit.target.set(h[0], h[1], h[2]); this.orbit.dist = this.fitDist(); this._applyOrbit(); }
  setView(name) {
    const f = this.fitDist(); const h = this._home();
    const v = { overview: [-0.75, 0.98, f, h], inside: [-0.42, 0.62, 168 * 0.5 / Math.min(1, ((this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1)) / 1.25), [-2, 1, 2]], power: [0.9, 0.95, f * 0.5, [30, 1, -18]] }[name]; if (!v) return;
    this.orbit.theta = v[0]; this.orbit.phi = v[1]; this.orbit.dist = v[2]; this.orbit.target.set(v[3][0], v[3][1], v[3][2]); this.userMoved = name !== "overview"; this._applyOrbit();
  }
  _resize() {
    const w = this.canvas.clientWidth || 600, h = this.canvas.clientHeight || 400;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (!this.userMoved) this._frame(); this.needs = true;
  }
  _loop() {
    const tick = (t) => {
      requestAnimationFrame(tick);
      const rawDt = (t - (this.lastT || t)) / 1000; const dt = Math.min(0.05, rawDt); this.lastT = t;
      if (Math.abs(this.cut - this.cutTarget) > 0.001) { const step = this.reduced ? 1 : Math.max(0.05, Math.min(1, rawDt * 3)); this.cut += (this.cutTarget - this.cut) * step; if (Math.abs(this.cut - this.cutTarget) < 0.01) this.cut = this.cutTarget; this.clip.constant = this.cut <= 0.001 ? 60 : 2.95 + (1 - this.cut) * (this.B.BH + 1.2 - 2.95); this._labels(); this.needs = true; }
      if (this.drift && !this.userMoved && !this.reduced) { this.orbit.theta += dt * 0.012; this._applyOrbit(); }
      if (this.dirty) this.update();
      const animating = this.live > 0.1 || this.ist > 0;
      if (animating && !this.reduced) {
        this.hazeMat.uniforms.uT.value += dt; this.clock += dt;
        if (this.live > 0.1) for (const f of this.fans) f.rotation.y = this.clock * 5;
        if (this.ist > 0 && this.live < 0.2) { const pulse = 0.5 + 0.5 * Math.sin(t / 240); for (const l of Object.values(this.lamps)) if (l.visible) l.material.emissiveIntensity = 0.8 + 1.4 * pulse * this.ist; this.rackLed.material.emissiveIntensity = 1.2 * pulse * this.ist; }
        this.needs = true;
      }
      if (this.needs) { this.renderer.render(this.scene, this.camera); this.needs = false; this.frames++; }
      if (this.opts.onFrame) this.opts.onFrame(t);
    };
    requestAnimationFrame(tick);
  }
  still(w = 1200, h = 630, months = null) { // a still of the site for the share card and the PDFs
    const r = this.renderer, c = this.canvas; if (!r) return null;
    const o = this.orbit; const keep = { time: this.time, theta: o.theta, phi: o.phi, dist: o.dist, tx: o.target.x, ty: o.target.y, tz: o.target.z, pr: r.getPixelRatio(), cut: this.cut, clip: this.clip.constant };
    if (months != null) this.time = months;
    this.cut = 0; this.clip.constant = 60; this.dirty = true; this.update();
    const hm = this._home(); o.target.set(hm[0], hm[1], hm[2]); o.theta = -0.75; o.phi = 0.98; o.dist = (this._solar() ? 250 : 180) / Math.min(1, (w / h) / 1.25); this._applyOrbit();
    r.setPixelRatio(1); r.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    r.render(this.scene, this.camera);
    const out = document.createElement("canvas"); out.width = w; out.height = h; out.getContext("2d").drawImage(c, 0, 0, w, h);
    this.time = keep.time; this.cut = keep.cut; this.clip.constant = keep.clip; o.theta = keep.theta; o.phi = keep.phi; o.dist = keep.dist; o.target.set(keep.tx, keep.ty, keep.tz); this._applyOrbit();
    r.setPixelRatio(keep.pr); const cw = c.clientWidth || 600, ch = c.clientHeight || 400; r.setSize(cw, ch, false); this.camera.aspect = cw / ch; this.camera.updateProjectionMatrix();
    this.dirty = true; this.update(); this.needs = true;
    return out;
  }
}

// ---------------------------------------------------------------------------------------------------
// flat fallback: the same site plan, drawn with 2D canvas, for browsers without WebGL
// ---------------------------------------------------------------------------------------------------
export function drawFallback(canvas, plan, time, cfg) {
  const x = canvas.getContext("2d"); const W = canvas.width, H = canvas.height; x.clearRect(0, 0, W, H);
  x.fillStyle = "#f7f5f0"; x.fillRect(0, 0, W, H);
  const p = {}; for (const s of STAGES) { const a = plan.stageStart[s.id], b = plan.stageEnd[s.id]; p[s.id] = b <= a ? (time >= b ? 1 : 0) : clamp01((time - a) / (b - a)); }
  const L = siteLayout(cfg); const k = L.solar ? 3.5 : 5.2, ox = L.solar ? 22 : 0;
  const iso = (px, pz, py = 0) => [W / 2 + (px + ox - pz) * k, H * 0.58 + (px + ox + pz) * k * 0.5 - py * k];
  const poly = (pts, fill) => { x.beginPath(); pts.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.closePath(); x.fillStyle = fill; x.fill(); };
  const box = (o, h, top, side) => { const a = iso(o.x0, o.z0, h), b = iso(o.x1, o.z0, h), c = iso(o.x1, o.z1, h), d = iso(o.x0, o.z1, h); if (h > 0) { poly([d, c, iso(o.x1, o.z1), iso(o.x0, o.z1)], side); poly([c, b, iso(o.x1, o.z0), iso(o.x1, o.z1)], side); } poly([a, b, c, d], top); };
  box(L.parcel, 0, p.land > 0.5 ? "#e6e0d0" : "#dcd0b4");
  const stageOf = { substation: "power", westYard: "power", solarPlot: "power", genYard: "electrical", coolYard: "cooling", building: "shell" };
  for (const z of L.zones) { if (z.kind === "road" || z.id === "parking") { if (p.land > 0.6) box(z, 0, "#a9a7a1"); } else if (z.id !== "building" && z.id !== "gatehouse" && p[stageOf[z.id]] > 0.05) box(z, 0, "#d8d1bf"); }
  const col = { gen: ["#e0b765", "#c79a45"], xfmr: ["#7d9889", "#62796c"], drycooler: ["#cfdfe3", "#b4c7cc"], ctower: ["#cfdfe3", "#b4c7cc"], chiller: ["#cfdfe3", "#b4c7cc"], turbine: ["#d8c9a3", "#bfae84"], engine: ["#e0b765", "#c79a45"], cell: ["#5f869b", "#4a6c7f"], battery: ["#f4f2ec", "#dcd9d0"], pcs: ["#6c7a94", "#566580"], pv: ["#3c5c93", "#27457a"], control: ["#f4f1e9", "#dedbd2"], firewall: ["#cfcac0", "#b9b4aa"] };
  const hgt = { gen: 2.6, xfmr: 2.4, drycooler: 2.3, ctower: 3.6, chiller: 2.4, turbine: 2.8, engine: 2.4, cell: 2, battery: 2.6, pcs: 1.9, pv: 1.2, control: 2.5, firewall: 3.2 };
  const objs = L.objects.filter(o => o.hall == null && col[o.kind]).sort((a, b) => (a.cx + a.cz) - (b.cx + b.cz));
  const bh = BLD.h * clamp01(p.shell * 1.4); let drewB = false;
  const drawB = () => { if (drewB) return; drewB = true; if (p.shell > 0.05) box(BLD, bh, "#dfe4e4", "#f1eee6"); };
  for (const o of objs) { if (o.cx + o.cz > (BLD.x1 + BLD.z1) / 2 + 6) drawB(); if (p[stageOf[o.zone]] > 0.4) box(o, hgt[o.kind], col[o.kind][0], col[o.kind][1]); }
  drawB();
  x.fillStyle = "#75746e"; x.font = "12px 'IBM Plex Sans', system-ui, sans-serif"; x.fillText("Flat view", 16, 24);
}
