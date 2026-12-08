// Time to First Token: the site plan, as plain data.
// Every yard has its own zone with clearances, like a real site plan. The 3D scene draws exactly what this
// file returns, and scripts/check_layout.mjs fails the build if any two footprints intersect.
// Units are scene units (about 3 m each). x runs west to east, z runs north to south; the gate is on the south side.

export const PARCEL = { x0: -46, x1: 46, z0: -30, z1: 30 };
export const BLD = { x0: -22, x1: 18, z0: -9, z1: 11, h: 6, gallery: -4.5, halls: 3 };

const rect = (id, kind, x0, x1, z0, z1, extra = {}) => ({ id, kind, x0, x1, z0, z1, ...extra });
const at = (id, kind, cx, cz, w, d, extra = {}) => rect(id, kind, cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, { cx, cz, w, d, ...extra });

export function hallSpan(i) { const w = (BLD.x1 - BLD.x0) / BLD.halls; return { x0: BLD.x0 + i * w, x1: BLD.x0 + (i + 1) * w, cx: BLD.x0 + (i + 0.5) * w, w }; }
export const ROW_OFFSETS = [[-4.6, -1], [-2.5, 1], [2.5, -1], [4.6, 1]]; // x offset from the hall centre, and which way the rack fronts face
export const RACKS_PER_ROW = 16, RACK_PITCH = 0.78, RACK_Z0 = -2.9, RACK_W = 0.64, RACK_D = 1.1;

export function siteLayout(cfg = {}) {
  const power = cfg.power || "grid", bridge = cfg.bridge || "gas_turbine", cool = cfg.cool || "liquid", redund = cfg.redund || "n1";
  const onsite = power !== "grid" ? bridge : null;
  const solar = onsite === "solar_bess";
  const zones = [
    rect("building", "building", BLD.x0, BLD.x1, BLD.z0, BLD.z1, { label: "Data halls" }),
    rect("genYard", "yard", -22, 18, -19.5, -12.5, { label: "Generator yard" }),
    rect("substation", "yard", 24, 43, -28, -12, { label: "Substation" }),
    rect("coolYard", "yard", 21.5, 31.5, -7, 11, { label: cool === "air" ? "Chiller yard" : cool === "liquid_tower" ? "Cooling towers" : "Dry cooler yard" }),
    rect("roadA", "road", -29.5, -24.5, -22, 44, { label: "Access road" }),
    rect("roadB", "road", -24.5, 39, 15, 20),
    rect("roadC", "road", 34, 39, -9, 15),
    rect("gatehouse", "small", -23.5, -20.5, 25, 28, { label: "Gate" }),
    rect("parking", "pad", -16, 4, 22, 27.5),
  ];
  if (onsite) zones.push(rect("westYard", "yard", -44, -31, -22, 10, { label: solar ? "Battery yard" : onsite === "fuel_cell" ? "Fuel cell yard" : onsite === "recip" ? "Engine yard" : "Turbine yard" }));
  if (solar) zones.push(rect("solarPlot", "yard", -90, -54, -24, 24, { label: "Solar field", offsite: true }));

  const objects = [];
  const put = (zone, o) => { o.zone = zone; objects.push(o); return o; };
  // generator yard: standby generators in one aligned row
  const nGen = redund === "n1" ? 4 : 6;
  for (let i = 0; i < nGen; i++) put("genYard", at(`gen${i}`, "gen", -22 + 40 * (i + 0.5) / nGen, -16, 4.6, 2.0));
  // substation: three transformers with fire walls between them, the bus gantry the line lands on, a control house
  for (let i = 0; i < 3; i++) put("substation", at(`xfmr${i}`, "xfmr", 28.5 + i * 5, -17, 2.9, 1.6));
  for (let i = 0; i < 2; i++) put("substation", at(`firewall${i}`, "firewall", 31 + i * 5, -17, 0.3, 3.0));
  put("substation", at("gantry", "gantry", 33.5, -24, 13, 0.6));
  put("substation", at("control", "control", 40, -13.8, 4, 2.6));
  // cooling yard
  if (cool === "liquid") for (let i = 0; i < 5; i++) put("coolYard", at(`cooler${i}`, "drycooler", 26.5, -4.5 + i * 3.4, 6.0, 2.4));
  else if (cool === "liquid_tower") for (let i = 0; i < 3; i++) put("coolYard", at(`tower${i}`, "ctower", 26.5, -3.5 + i * 5.5, 4.2, 4.2));
  else for (let i = 0; i < 4; i++) put("coolYard", at(`chiller${i}`, "chiller", 26.5, -4 + i * 4, 7.0, 2.6));
  // onsite generation, in its own yard on the west side
  if (onsite === "gas_turbine") for (let i = 0; i < 3; i++) put("westYard", at(`turbine${i}`, "turbine", -37.5, -15 + i * 9, 11.4, 2.8));
  if (onsite === "recip") for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) put("westYard", at(`engine${r * 2 + c}`, "engine", c ? -34.4 : -40.6, -18 + r * 7, 5.0, 2.2));
  if (onsite === "fuel_cell") for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) put("westYard", at(`cell${r * 6 + i}`, "cell", -42 + i * 1.9, -15 + r * 6, 1.6, 1.1));
  if (solar) {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) put("westYard", at(`battery${r * 2 + c}`, "battery", c ? -34.4 : -40.6, -16 + r * 6, 5.2, 2.4));
    for (let i = 0; i < 3; i++) put("westYard", at(`pcs${i}`, "pcs", -41 + i * 3.5, 6, 2.2, 1.6));
    for (let r = 0; r < 10; r++) for (let c = 0; c < 2; c++) put("solarPlot", at(`pv${r * 2 + c}`, "pv", c ? -63 : -81, -21 + r * 4.4, 16.5, 2.2));
  }
  // inside the building: three data halls, each with four rack rows in hot and cold aisles, and an electrical room beside each hall
  for (let h = 0; h < BLD.halls; h++) {
    const s = hallSpan(h);
    ROW_OFFSETS.forEach(([dx, face], r) => put("building", at(`hall${h}row${r}`, "rackrow", s.cx + dx, RACK_Z0 + (RACKS_PER_ROW - 1) * RACK_PITCH / 2, RACK_D, RACKS_PER_ROW * RACK_PITCH, { hall: h, face })));
    for (let k = 0; k < 2; k++) put("building", at(`hall${h}cdu${k}`, "cdu", s.cx + (k ? 3.55 : -3.55), 10.15, 1.6, 0.9, { hall: h }));
    for (let i = 0; i < 5; i++) put("building", at(`hall${h}swgr${i}`, "swgr", s.cx - 4.4 + i * 1.3, -8.1, 1.2, 0.9, { hall: h }));
    for (let i = 0; i < 3; i++) put("building", at(`hall${h}ups${i}`, "ups", s.cx - 4.4 + i * 1.2, -5.7, 1.0, 0.9, { hall: h }));
    for (let i = 0; i < 3; i++) put("building", at(`hall${h}batt${i}`, "upsbatt", s.cx + 1.6 + i * 1.1, -5.7, 0.9, 0.9, { hall: h }));
  }
  // the transmission line: two towers off site to the north, the last span lands on the substation gantry
  const towers = [{ x: 33.5, z: -42 }, { x: 33.5, z: -58 }];
  const lineEnd = { x: 33.5, z: -24 };
  return { parcel: PARCEL, building: BLD, zones, objects, towers, lineEnd, onsite, solar, cool, nGen };
}

// ---- the automated check: no two footprints may intersect, and everything sits inside its own zone ----
const hit = (a, b, gap = 0) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.z0 < b.z1 + gap && b.z0 < a.z1 + gap;
const inside = (a, b) => a.x0 >= b.x0 - 1e-9 && a.x1 <= b.x1 + 1e-9 && a.z0 >= b.z0 - 1e-9 && a.z1 <= b.z1 + 1e-9;
export function checkLayout(L) {
  const fails = [];
  const roads = (z) => z.kind === "road";
  for (let i = 0; i < L.zones.length; i++) for (let j = i + 1; j < L.zones.length; j++) {
    const a = L.zones[i], b = L.zones[j];
    if (roads(a) && roads(b)) { if (hit(a, b)) fails.push(`roads ${a.id} and ${b.id} overlap`); continue; } // road segments may touch end to end
    if (hit(a, b, 1.0)) fails.push(`zones ${a.id} and ${b.id} are closer than the 1.0 clearance`);
  }
  for (const z of L.zones) if (!z.offsite && !inside(z, { ...L.parcel, z1: z.id === "roadA" ? 1e9 : L.parcel.z1 })) fails.push(`zone ${z.id} leaves the parcel`);
  for (const z of L.zones) if (z.offsite && hit(z, L.parcel, 6)) fails.push(`${z.id} is not set back from the fence`);
  const zone = Object.fromEntries(L.zones.map(z => [z.id, z]));
  for (const o of L.objects) { if (!zone[o.zone]) fails.push(`${o.id} has no zone`); else if (!inside(o, zone[o.zone])) fails.push(`${o.id} sticks out of ${o.zone}`); }
  for (let i = 0; i < L.objects.length; i++) for (let j = i + 1; j < L.objects.length; j++) if (hit(L.objects[i], L.objects[j])) fails.push(`${L.objects[i].id} and ${L.objects[j].id} overlap`);
  // interior: equipment stays in its own hall or electrical room, never through a partition
  for (const o of L.objects) if (o.hall != null) { const s = hallSpan(o.hall); if (o.x0 < s.x0 + 0.2 || o.x1 > s.x1 - 0.2) fails.push(`${o.id} crosses a hall partition`); const room = o.kind === "rackrow" || o.kind === "cdu"; if (room ? o.z0 < BLD.gallery + 0.2 : o.z1 > BLD.gallery - 0.2) fails.push(`${o.id} is in the wrong room`); }
  // the line ends on the gantry inside the substation, and the towers stand clear of every zone
  const sub = zone.substation; if (!(L.lineEnd.x > sub.x0 && L.lineEnd.x < sub.x1 && L.lineEnd.z > sub.z0 && L.lineEnd.z < sub.z1)) fails.push("the power line does not end in the substation");
  for (const t of L.towers) for (const z of L.zones) if (hit({ x0: t.x - 1, x1: t.x + 1, z0: t.z - 1, z1: t.z + 1 }, z)) fails.push(`a tower stands in ${z.id}`);
  return fails;
}
export function allConfigs() {
  const out = [];
  for (const power of ["grid", "bridge", "hybrid"]) for (const bridge of ["gas_turbine", "recip", "fuel_cell", "solar_bess"]) for (const cool of ["liquid", "liquid_tower", "air"]) for (const redund of ["n1", "2n", "tier4"]) out.push({ power, bridge, cool, redund });
  return out;
}
