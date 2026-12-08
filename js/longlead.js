// Long-lead equipment: the procurement part of the planner. It reads the plan and the data pack through
// window.TTFT (packages and public projects live in the pack) and never changes the plan itself.
import { plan, DEFAULT_INPUTS, addMonths, fmtMonth, exportRows } from "./model.js";
import { toCsv, toJson, toXlsx, saveBlob, packLines, unpackLines, statusPdf } from "./exports.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const HASH0 = location.hash; // read before the planner rewrites the address
const DAY = 86400000, WEEK = 7 * DAY, W_PER_M = 52.1775 / 12;
const VIEWS = { supply: "Supply chain", project: "Project team", exec: "Executive", finance: "Finance" };
const VIEW_NOTE = { supply: "Supply chain sees everything: every package, every order and every supplier.", project: "Project team sees what touches the schedule: the order-by board, and only the orders that need action.", exec: "Executive sees the short version: the headline numbers, anything red or amber, the money and the brief.", finance: "Finance sees the money: rent at risk each week, what each late order costs, and where equipment prices are heading." };
const PLAN_ID = "your-plan", PORT_ID = "portfolio";
// plan rows that are not one catalogue package: what they are, in one line
const TASK_INFO = { genlead: { does: "The onsite power plant that carries the first racks before the grid connection is ready.", makers: { gas_turbine: "GE Vernova, Siemens Energy, Solar Turbines", recip: "Wartsila, INNIO Jenbacher, Caterpillar", fuel_cell: "Bloom Energy", solar_bess: "First Solar, Tesla, Fluence" } }, gpulead: { does: "The tenant's AI server racks. They gate first token, but the tenant buys them, not the developer.", makers: "NVIDIA systems built by Dell, Supermicro, HPE" } };

let D = null, FEEDS = null, booted = false;
const S = { proj: PORT_ID, view: "supply", allow: {}, lines: [], example: false, pinned: false };

// ---------------------------------------------------------------------------------------------------------
// dates
// ---------------------------------------------------------------------------------------------------------
function asOf() { const q = new URLSearchParams(location.search).get("asof"); const d = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? new Date(q + "T12:00:00") : new Date(); d.setHours(12, 0, 0, 0); return d; }
const pd = (s) => new Date(s + "T12:00:00");
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fd = (d) => `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`;
const fmy = (d) => `${MON[d.getMonth()]} ${d.getFullYear()}`;
// whole calendar days, so a daylight-saving hour never shifts a date or a week count
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + Math.round(n)); return x; };
const addW = (d, w) => addD(d, w * 7);
const days = (a, b) => Math.round((b - a) / DAY);
const weeks = (a, b) => days(a, b) / 7;
// same month rounding as the planner (addMonths), so an exported date always falls in the month shown on screen
const ymToDate = (ym, months) => { const [y, m] = addMonths(ym, months).split("-").map(Number); return new Date(y, m - 1, 1, 12); };
const wk = (n) => `${Math.abs(Math.round(n))} ${Math.abs(Math.round(n)) === 1 ? "week" : "weeks"}`;
const money = (m) => m >= 1000 ? `$${(m / 1000).toFixed(2)}B` : m >= 100 ? `$${m.toFixed(0)}M` : `$${m.toFixed(1)}M`;
const fread = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) ? fd(pd(s)) : s;
const short = (n) => n.split(/,| \(/)[0];

// ---------------------------------------------------------------------------------------------------------
// the register: one row per long-lead package
// ---------------------------------------------------------------------------------------------------------
function project(id = S.proj) { return id === PLAN_ID || id === PORT_ID ? null : D.projects.find(p => p.id === id) || null; }
function val(id) { return window.TTFT.pack.byId.get(id); }
function srcTip(id) { const v = val(id); return `${v.quote ? `"${v.quote}" ` : ""}${v.publisher}, ${v.source_title}. Published ${v.published}; read ${fread(v.accessed)}.`; }
function tip(kind, text, label) { return ` <button type="button" class="tag ${kind} has-tip" data-tip="${esc(text)}">${label || kind}</button>`; }

// commissioning allowance before handover, in weeks: the planner's own Level 3 to Level 5 durations for a 100 MW hall
function defaultAllowance() {
  const T = window.TTFT; const r = plan(T.pack, { ...DEFAULT_INPUTS, ...(T.pack.json.defaults || {}), levers: {}, stress: null });
  const m = (id) => { const t = r.tasks.find(x => x.id === id); return t ? t.months : 0; };
  return Math.round((m("cx34") + m("cx5")) * W_PER_M);
}
function allowance(p) { return S.allow[p.id] ?? defaultAllowance(); }

function buildRegister(id = S.proj === PORT_ID ? PLAN_ID : S.proj) { return norm(rawRegister(id)); }
function rawRegister(id) {
  const today = asOf(); const p = project(id);
  if (p) {
    const delivery = pd(p.delivery.date), al = allowance(p), ros = addW(delivery, -al), left = weeks(today, ros);
    const rows = D.packages.map(L => {
      const pub = L.group === "Power" ? p.public_status.power : null;
      const mHi = left - L.high, mLo = left - L.low;
      const status = pub ? "public" : mLo < 0 ? "order" : mHi < 0 ? "closing" : "open";
      return { id: L.id, name: L.name, does: L.does, makers: L.makers, group: L.group, low: L.low, high: L.high, open: !!L.open_high, lead: L, need: ros, orderBy: addW(ros, -L.high), orderLast: addW(ros, -L.low), margin: mHi, marginLo: mLo, status, pub };
    });
    return { kind: "public", id: p.id, p, today, delivery, al, ros, left, rows, rentWeek: p.contract_busd * 1000 / p.term_years / 52.1775, title: p.name };
  }
  const R = window.TTFT.plan, inp = R.inputs;
  const rows = R.tasks.filter(t => t.lead).map(t => {
    const L = D.packages.find(x => x.task === t.id) || null;
    const order = ymToDate(inp.start, t.es), arrive = ymToDate(inp.start, t.ef), need = ymToDate(inp.start, t.ef + t.float);
    const lab = { order: fmtMonth(addMonths(inp.start, t.es)), arrive: fmtMonth(addMonths(inp.start, t.ef)), need: fmtMonth(addMonths(inp.start, t.ef + t.float)) };
    const fl = t.float * W_PER_M, tenant = t.id === "gpulead";
    const status = tenant ? "tenant" : t.critical ? "critical" : fl < 0.5 ? "gate" : fl < 13 ? "tight" : "float";
    const info = TASK_INFO[t.id]; return { id: t.id, does: L ? L.does : info ? info.does : "", makers: L ? L.makers : info ? (typeof info.makers === "string" ? info.makers : info.makers[inp.bridge] || "") : "", name: t.label.replace(/, order and lead time$/, "").replace(/ order and allocation$/, ""), group: t.stage, weeksLead: t.months * W_PER_M, lead: L, order, arrive, need, lab, float: fl, status, critical: t.critical, tenant };
  });
  const live = ymToDate(inp.start, R.firstToken);
  return { kind: "plan", id: PLAN_ID, today, rows, rentWeek: R.lease.rentYear / 52.1775, delivery: live, liveLab: fmtMonth(R.liveDate), title: `Your plan: ${inp.mw} MW, ${inp.state}`, R };
}

const RAGOF = { public: "grey", order: "red", closing: "amber", open: "green", critical: "red", tight: "amber", gate: "amber", float: "green", tenant: "grey" };
// the same few fields for every row, whichever kind of project it is, so the board, the PDFs and the exports agree
function norm(reg) {
  for (const r of reg.rows) {
    r.rag = RAGOF[r.status]; r.statusText = STATUS[r.status][1];
    if (reg.kind === "public") { r.big = r.status === "public" ? "On record" : fd(r.orderBy); r.bigDate = r.status === "public" ? null : r.orderBy; r.b0 = r.orderBy; r.b1 = r.orderLast; r.b2 = reg.ros; r.leadText = `${r.low} to ${r.high}${r.open ? "+" : ""} weeks`; }
    else { r.big = r.lab.order; r.bigDate = r.order; r.b0 = r.order; r.b1 = r.arrive; r.b2 = r.need; r.leadText = `${Math.round(r.weeksLead)} weeks`; }
  }
  return reg;
}
const STATUS = {
  public: ["st-pub", "Public record"], order: ["st-red", "Must already be on order"], closing: ["st-amber", "Order window closing"], open: ["st-green", "Can still be ordered"],
  critical: ["st-red", "Critical, no float"], tight: ["st-amber", "Tight"], gate: ["st-amber", "Gates full power"], float: ["st-green", "Has spare time"], tenant: ["st-pub", "Tenant's order"],
};
function chip(k, extra) { const [c, t] = STATUS[k]; return `<span class="chip ${c}">${t}${extra ? `<i>${esc(extra)}</i>` : ""}</span>`; }

// ---------------------------------------------------------------------------------------------------------
// order lines: the tracker (example rows are invented and say so; a CSV replaces them)
// ---------------------------------------------------------------------------------------------------------
const LINE_COLS = ["line", "package", "description", "supplier", "po_date", "promised_ex_works", "forecast_ex_works", "transit_days", "need_on_site"];
const lsKey = (id = S.proj) => `ttft-ll-lines-${id}`;
function storedLines(id) { if (id === S.proj) return { lines: S.lines, example: S.example }; try { const j = JSON.parse(localStorage.getItem(lsKey(id)) || "null"); if (j && Array.isArray(j.lines)) return { lines: j.lines, example: !!j.example }; } catch (e) { /* blocked */ } return { lines: [], example: false }; }
function loadLines() { S.lines = []; S.example = false; S.pinned = false; if (S.proj === PORT_ID) return; try { const j = JSON.parse(localStorage.getItem(lsKey()) || "null"); if (j && Array.isArray(j.lines)) { S.lines = j.lines; S.example = !!j.example; } } catch (e) { /* storage may be blocked */ } }
function stored() { try { return localStorage.getItem(lsKey()); } catch (e) { return null; } }
function saveLines() { if (S.proj === PORT_ID) return; try { localStorage.setItem(lsKey(), JSON.stringify({ lines: S.lines, example: S.example })); } catch (e) { /* in-memory only */ } }
function exampleLines(reg) {
  const buffers = [8, 4, 10, 3, 6, 2, 12, 5, 9, 4, 7, 3, 11, 6], slips = [0, 21, -7, 63, 0, 35, 0, 14, 0, 91, 0, 28, -5, 0], sup = "ABCDEF";
  const rows = reg.rows.filter(r => r.status !== "public" && !r.tenant);
  return rows.map((r, i) => {
    const lead = reg.kind === "plan" ? r.weeksLead : (r.low + r.high) / 2, need = r.need;
    const po = addW(need, -(lead + buffers[i % buffers.length])), promised = addW(po, lead), forecast = addD(promised, slips[i % slips.length]);
    return { line: `EX-${String(i + 1).padStart(3, "0")}`, package: r.id, description: r.name, supplier: `Supplier ${sup[(i * 2 + (i > 6 ? 1 : 0)) % sup.length]}`, po_date: iso(po), promised_ex_works: iso(promised), forecast_ex_works: iso(forecast), transit_days: 14, need_on_site: iso(need) };
  });
}
function lineCalc(l, reg) {
  const today = reg.today, po = pd(l.po_date), promised = pd(l.promised_ex_works), forecast = pd(l.forecast_ex_works), transit = Number(l.transit_days) || 0;
  const need = l.need_on_site ? pd(l.need_on_site) : (reg.rows.find(r => r.id === l.package) || {}).need || reg.delivery;
  const arrive = addD(forecast, transit), floatD = days(arrive, need), slipD = days(promised, forecast);
  const stage = today < po ? "To order" : today < addD(forecast, -21) ? "In manufacture" : today < forecast ? "Factory test" : today < arrive ? "In transit" : "On site";
  const rag = floatD < 0 ? "red" : floatD < 28 ? "amber" : "green";
  return { ...l, need, arrive, promisedOn: addD(promised, transit), floatD, slipD, stage, rag, exposure: floatD < 0 ? (-floatD / 7) * reg.rentWeek : 0 };
}
function csvCell(v) { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some(x => x !== "")) rows.push(row); row = []; } else cell += c; }
  row.push(cell); if (row.some(x => x !== "")) rows.push(row);
  return rows;
}
function importCsv(text) {
  const rows = parseCsv(text); if (rows.length < 2) throw new Error("The file has no rows.");
  const head = rows[0].map(h => h.trim().toLowerCase()); const miss = ["line", "supplier", "po_date", "promised_ex_works", "forecast_ex_works"].filter(c => !head.includes(c));
  if (miss.length) throw new Error(`Missing column${miss.length > 1 ? "s" : ""}: ${miss.join(", ")}.`);
  const okDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(pd(s));
  const out = [];
  rows.slice(1).forEach((r, n) => { const o = {}; head.forEach((h, i) => { if (LINE_COLS.includes(h)) o[h] = (r[i] || "").trim(); });
    for (const k of ["po_date", "promised_ex_works", "forecast_ex_works"]) if (!okDate(o[k])) throw new Error(`Row ${n + 2}: ${k} must be a date written YYYY-MM-DD.`);
    if (o.need_on_site && !okDate(o.need_on_site)) throw new Error(`Row ${n + 2}: need_on_site must be a date written YYYY-MM-DD.`);
    o.transit_days = Math.max(0, Math.round(Number(o.transit_days) || 0)); out.push(o); });
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// render
// ---------------------------------------------------------------------------------------------------------
const RAGC = { red: "st-red", amber: "st-amber", green: "st-green", grey: "st-pub" };
const dur = (d) => { const a = Math.abs(Math.round(d)); return a < 14 ? `${a} ${a === 1 ? "day" : "days"}` : wk(a / 7); };
const calcFor = (reg, lines) => lines.map(l => lineCalc(l, reg));
function shown() { const v = $("#view-longlead"); return v && !v.hidden; }

function render() {
  if (!D || !window.TTFT || !window.TTFT.plan) return;
  renderFeeds(); renderBeginner();
  if (!shown()) return;
  const sel = $("#ll-proj"); if (sel.value !== S.proj) sel.value = S.proj;
  for (const b of document.querySelectorAll("#ll-view button")) b.setAttribute("aria-pressed", String(b.dataset.v === S.view));
  const root = $("#orders"); root.dataset.view = S.view; root.dataset.scope = S.proj === PORT_ID ? "portfolio" : "project";
  $("#ll-viewnote").textContent = VIEW_NOTE[S.view];
  const today = asOf(); $("#ll-asof").textContent = `As of ${fd(today)}. ${S.proj === PORT_ID ? "Four public projects, modelled from public facts and market lead times." : S.proj === PLAN_ID ? "Dates come from the plan in the Planner tab." : "Modelled from public facts and market lead times; not the developer's own schedule."}`;
  if (S.proj === PORT_ID) return renderPortfolio();
  $("#ll-port-card").hidden = true;
  const reg = buildRegister(), calc = calcFor(reg, S.lines);
  renderFacts(reg); renderKpis(reg, calc); renderBoard(reg); renderLines(reg, calc); renderSuppliers(calc); renderFin([{ reg, calc }]); $("#ll-brief").textContent = briefText(reg, calc);
}

// Beginner: the three orders that leave the least room, in plain words, always for the plan on screen
function renderBeginner() {
  const el = $("#ll-beg-list"); if (!el) return; const reg = buildRegister(PLAN_ID);
  const rows = reg.rows.filter(r => !r.tenant).sort((a, b) => a.float - b.float).slice(0, 3);
  el.innerHTML = rows.map(r => `<li><b>${esc(r.name)}</b><span>Order by ${r.lab.order}. ${r.critical ? "No spare time: every week it is late moves the first-output date by a week." : r.status === "gate" ? "No spare time against full power: a late delivery moves the date the whole site has grid power, though not first output." : `It arrives ${r.lab.arrive} and is needed by ${r.lab.need}, so it can slip ${wk(r.float)} before the date moves.`}</span></li>`).join("");
  const j = $("#ll-jump-t"); if (j) { const first = reg.rows.filter(r => !r.tenant).sort((a, b) => a.order - b.order)[0]; j.textContent = `${reg.rows.length} packages for this plan${first ? `; the first order is ${first.name.toLowerCase()}, due ${first.lab.order}` : ""}. Each order is tracked against the date the site needs it, next to four public projects.`; }
}

function portfolioData() { return D.projects.map(p => { const reg = buildRegister(p.id), st = storedLines(p.id), calc = calcFor(reg, st.lines); return { reg, calc, example: st.example }; }); }
function renderPortfolio() {
  const all = portfolioData(); const today = asOf();
  for (const id of ["ll-reg-card", "ll-lines-card", "ll-sup-card", "ll-facts-card"]) $("#" + id).hidden = true;
  $("#ll-port-card").hidden = false;
  const past = all.reduce((a, x) => a + x.reg.rows.filter(r => r.status === "order").length, 0), tracked = all.reduce((a, x) => a + x.reg.rows.filter(r => r.status !== "public").length, 0);
  const mw = all.reduce((a, x) => a + (x.reg.p.it_mw || 0), 0), rent = all.reduce((a, x) => a + x.reg.rentWeek, 0), value = all.reduce((a, x) => a + x.reg.p.contract_busd, 0);
  const next = [...all].sort((a, b) => a.reg.delivery - b.reg.delivery)[0];
  const cells = S.view === "finance"
    ? [["Contracted value, base terms", `$${value.toFixed(1)}B`, `${all.length} leases, public figures`], ["Rent at risk per week of delay", money(rent), "All four projects late together"], ["Largest single project", money(Math.max(...all.map(x => x.reg.rentWeek))), "Per week of delay"], ["Late order lines loaded", String(all.reduce((a, x) => a + x.calc.filter(l => l.rag === "red").length, 0)), "Across every project"]]
    : [["Projects", String(all.length), `${mw.toLocaleString("en-US")} MW of IT load disclosed`], ["Next delivery", `${Math.max(0, Math.round(weeks(today, next.reg.delivery)))} weeks`, `${next.reg.p.name}, ${next.reg.p.delivery.quarter}`], ["Packages past their order window", `${past} of ${tracked}`, "At market lead times, these must already be on order"], ["Rent at risk per week of delay", money(rent), "All four projects, base-term average"]];
  $("#ll-kpis").innerHTML = cells.map(([a, b, c]) => `<div><span>${esc(a)}</span><b>${esc(b)}</b><em>${esc(c)}</em></div>`).join("");
  $("#ll-port").innerHTML = `<div class="pf-row pf-head"><span>Project</span><span>First delivery</span><span>Packages past order window</span><span>Next order-by date</span><span>Rent per week late</span><span></span></div>` + all.map(({ reg, calc }) => { const p = reg.p, flagged = reg.rows.filter(r => r.status === "order").length, tr = reg.rows.filter(r => r.status !== "public").length;
    const nextRow = reg.rows.filter(r => r.status === "closing" || r.status === "open").sort((a, b) => (a.status === "closing" ? a.orderLast : a.orderBy) - (b.status === "closing" ? b.orderLast : b.orderBy))[0]; const rag = flagged > tr / 2 ? "red" : flagged ? "amber" : "green"; const late = calc.filter(l => l.rag === "red").length;
    return `<button type="button" class="pf-row" data-proj="${esc(p.id)}"><span class="pf-name"><i class="bd-dot ${RAGC[rag]}"></i><span><b>${esc(p.name)}</b><em>${esc(p.where)}${p.it_mw ? ` · ${p.it_mw} MW IT` : ""}</em></span></span><span class="pf-big"><b>${esc(p.delivery.quarter)}</b><em>${Math.max(0, Math.round(weeks(today, reg.delivery)))} weeks away</em></span><span class="pf-big"><b>${flagged} of ${tr}</b><em>${calc.length ? `${late} of ${calc.length} loaded orders late` : "No orders loaded"}</em></span><span class="pf-big"><b>${nextRow ? fd(nextRow.status === "closing" ? nextRow.orderLast : nextRow.orderBy) : "All past"}</b><em>${nextRow ? esc(short(nextRow.name)) : "Every window has closed"}</em></span><span class="pf-big"><b>${money(reg.rentWeek)}</b><em>$${p.contract_busd.toFixed(1)}B over ${p.term_years} years</em></span><span class="pf-go">Open</span></button>`; }).join("");
  $("#ll-port-note").textContent = `Public facts only, from releases by ${D.developerNote}. Order dates are worked out from those facts and market lead times read on ${D.readLabel}. They are not the developer's own schedule or order data, and this page is independent of the company.`;
  renderFin(all);
  $("#ll-brief").textContent = [`Portfolio brief. As of ${fd(today)}.`, ...all.map(({ reg }) => { const f = reg.rows.filter(r => r.status === "order").length, c = reg.rows.filter(r => r.status === "closing"); return `${reg.p.name}: ${reg.p.delivery.label.toLowerCase()} in ${reg.p.delivery.quarter}, ${Math.max(0, Math.round(weeks(today, reg.delivery)))} weeks away. ${f} packages are past their order window at market lead times${c.length ? `; closing next: ${c.map(r => short(r.name)).join(", ")}` : ""}. A week of delay is about ${money(reg.rentWeek)} of rent.`; }), "Worked out from public facts and market lead times. Not the developer's own schedule or order data."].join("\n\n");
}

function renderFacts(reg) {
  const el = $("#ll-facts"); $("#ll-facts-card").hidden = false;
  if (reg.kind === "public") { const p = reg.p; $("#ll-facts-t").textContent = `${p.name}: public facts`;
    el.innerHTML = `<dl class="ll-dl">${p.facts.map(f => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}${tip("sourced", srcTip(f.id), "source")}</dd></div>`).join("")}</dl>
      <p class="note">Public facts only, each read on ${esc(fread(val(p.facts[0].id).accessed))} from a release by ${esc(D.developerNote)}. The dates and risks on this page are worked out from those facts and market lead times. They are not ${esc(p.developer)}'s own schedule or order data, and this page is independent of the company.</p>`;
  } else { const i = reg.R.inputs; $("#ll-facts-t").textContent = "Your plan: where the dates come from";
    el.innerHTML = `<dl class="ll-dl"><div><dt>Plan</dt><dd>${i.mw} MW of IT load, ${esc(i.state)}</dd></div><div><dt>Project start</dt><dd>${fmy(ymToDate(i.start, 0))}</dd></div><div><dt>First token</dt><dd>${reg.liveLab}${tip("derived", "The end of the planner's critical path for these inputs.")}</dd></div><div><dt>Orders released</dt><dd>When the design is half done${tip("derived", "The planner releases long-lead orders from the basis of design, half way through the design package.")}</dd></div></dl>
      <p class="note">Order, arrival and need dates come straight from the critical path in the Planner tab, so this board and the Gantt chart always agree.</p>`;
  }
}

function renderKpis(reg, calc) {
  const el = $("#ll-kpis"); const late = calc.filter(l => l.rag === "red"), worst = late.reduce((m, l) => Math.max(m, -l.floatD), 0), worstCost = late.reduce((m, l) => Math.max(m, l.exposure), 0);
  const cells = [];
  if (reg.kind === "public") {
    const flagged = reg.rows.filter(r => r.status === "order").length, tracked = reg.rows.filter(r => r.status !== "public").length;
    cells.push([`${reg.p.delivery.label}, ${reg.p.delivery.quarter}`, `${Math.max(0, Math.round(weeks(reg.today, reg.delivery)))} weeks away`, `End of quarter used: ${fd(reg.delivery)}`]);
    cells.push(["Packages past their order window", `${flagged} of ${tracked}`, "At market lead times, these must already be on order"]);
  } else {
    const crit = reg.rows.filter(r => r.critical).length;
    cells.push(["First token", reg.liveLab, `${reg.R.firstToken.toFixed(1)} months from start`]);
    cells.push(["Packages on the critical path", `${crit} of ${reg.rows.length}`, crit ? "A slip here moves first token day for day" : "The utility wait sets the date, not a package"]);
  }
  cells.push(["Order lines late against need", calc.length ? `${late.length} of ${calc.length}` : "No orders loaded", calc.length ? (late.length ? `Worst is ${dur(worst)} late` : "Every line arrives before it is needed") : "Load a CSV or the example rows"]);
  cells.push(["Rent at risk per week of delay", money(reg.rentWeek), reg.kind === "public" ? "Contract value over the base term, per week" : "Planner rent a year, per week"]);
  if (S.view === "finance") { cells[0] = reg.kind === "public" ? ["Contract value, base term", `$${reg.p.contract_busd.toFixed(1)}B`, `${reg.p.term_years} years, public figure`] : ["Rent a year", money(reg.R.lease.rentYear), "Planner estimate, triple net"]; cells[1] = ["Worst late order, cost of its delay", late.length ? money(worstCost) : "None", late.length ? "Weeks late times rent per week" : "No loaded order is late"]; }
  el.innerHTML = cells.map(([a, b, c], i) => `<div><span>${esc(a)}${i === 3 ? tip("derived", reg.kind === "public" ? `$${reg.p.contract_busd.toFixed(1)} billion over ${reg.p.term_years} years, divided by 52.18 weeks a year. It is the average over the term, with the 3% yearly escalator inside it, so first-year rent is lower.` : "The planner's rent a year for this plan, divided by 52.18.") : ""}</span><b>${esc(b)}</b><em>${esc(c)}</em></div>`).join("");
}

// The order-by board: one line per package, the date in large type, a today marker, red / amber / green. Detail sits in the dropdown.
function renderBoard(reg) {
  $("#ll-reg-card").hidden = false; const pub = reg.kind === "public";
  $("#ll-allow").hidden = !pub;
  if (pub) { $("#ll-al").value = reg.al; $("#ll-al-v").textContent = wk(reg.al); $("#ll-al-note").textContent = `Equipment has to be on site, installed and tested before handover. With ${wk(reg.al)} allowed, it is required on site by ${fd(reg.ros)}. The default, ${wk(defaultAllowance())}, is the planner's own Level 3 to Level 5 testing time for a 100 MW hall; move it to match the project.`; }
  let rows = [...reg.rows].sort((a, b) => (a.bigDate ? 0 : 1) - (b.bigDate ? 0 : 1) || (a.bigDate || 0) - (b.bigDate || 0));
  const hidden = S.view === "exec" ? rows.filter(r => r.rag === "green" || r.rag === "grey").length : 0; if (S.view === "exec") rows = rows.filter(r => r.rag === "red" || r.rag === "amber");
  const dated = reg.rows.filter(r => r.bigDate); const lo = Math.min(reg.today, ...dated.map(r => +r.b0)), hi = Math.max(+reg.today, ...dated.map(r => +r.b2), +reg.delivery); const t0 = lo - (hi - lo) * 0.03, t1 = hi + (hi - lo) * 0.03;
  const px = (d) => Math.max(0, Math.min(100, (d - t0) / (t1 - t0) * 100)).toFixed(2);
  const todayX = px(reg.today);
  const track = (r) => { if (!r.bigDate) return `<span class="bd-track bd-none"></span>`;
    const a = px(r.b0), b = px(r.b1), c = px(r.b2);
    return `<span class="bd-track" aria-hidden="true">${pub ? `<i class="bd-bar bd-window ${RAGC[r.rag]}" style="left:${a}%;width:${Math.max(0.6, b - a).toFixed(2)}%"></i><i class="bd-bar ${RAGC[r.rag]}" style="left:${b}%;width:${Math.max(0.6, c - b).toFixed(2)}%"></i>` : `<i class="bd-bar ${RAGC[r.rag]}" style="left:${a}%;width:${Math.max(0.6, b - a).toFixed(2)}%"></i><i class="bd-float" style="left:${b}%;width:${Math.max(0, c - b).toFixed(2)}%"></i>`}<i class="bd-today" style="left:${todayX}%"></i></span>`; };
  const more = (r) => { const L = r.lead; const src = L ? `${tip("sourced", srcTip(L.value), "source")}` : "";
    const cells = pub ? (r.status === "public" ? [["Status", esc(r.pub.text) + tip("sourced", srcTip(r.pub.fact), "source")], ["Market lead time", `${r.leadText}${src}`]] : [["Market lead time", `${r.leadText}${src}`], ["Order by, if the lead time runs long", fd(r.orderBy)], ["Latest order, if it runs short", fd(r.orderLast)], ["Required on site", fd(r.need)], ["Room today", r.margin >= 0 ? `${wk(r.margin)} before the window opens to risk` : r.marginLo < 0 ? `${wk(-r.marginLo)} past even the short lead time` : `${wk(-r.margin)} into the window`]])
      : [["Lead time in the plan", `${r.leadText}${L ? ` (market range ${L.low} to ${L.high}${L.open_high ? "+" : ""} weeks${src})` : ""}`], ["Order by", r.lab.order], ["Arrives", r.lab.arrive], ["Needed by", r.lab.need], ["Spare time", r.critical ? "None: it is on the critical path" : wk(r.float)]];
    if (r.makers) cells.push(["Example makers", esc(r.makers)]);
    return `<div class="bd-more"><dl class="ll-dl">${cells.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl></div>`; };
  const sub = (r) => pub ? (r.status === "order" ? "Must already be on order" : r.status === "closing" ? `Window closes ${fd(r.orderLast)}` : r.status === "open" ? `${wk(r.margin)} of room` : "From the public record") : (r.tenant ? "Bought by the tenant" : r.critical ? "No spare time" : `${wk(r.float)} spare`);
  $("#ll-board-t").textContent = pub ? `${reg.p.name}: one line per package` : "Your plan: one line per package";
  $("#ll-board").innerHTML = `<div class="bd-row bd-head"><span></span><span>Package</span><span>Order by</span><span class="bd-axis"><i style="left:${todayX}%">Today</i><b style="left:${px(reg.delivery)}%">${pub ? esc(reg.p.delivery.quarter) : "First token"}</b></span><span>Status</span><span></span></div>` + rows.map(r => `<details class="bd-item"><summary class="bd-row"><i class="bd-dot ${RAGC[r.rag]}"></i><span class="bd-name"><b>${esc(r.name)}</b><em>${esc(r.does || "")}</em></span><span class="bd-date"><b>${esc(r.big)}</b><em>${esc(sub(r))}</em></span>${track(r)}<span class="bd-chip">${chip(r.status)}</span><i class="bd-caret" aria-hidden="true"></i></summary>${more(r)}</details>`).join("") + (hidden ? `<p class="note">${hidden} more packages are on track or already on record. Supply chain view lists them.</p>` : "") + (rows.length ? "" : `<p class="empty">Nothing is red or amber for this project.</p>`);
  $("#ll-reg-note").innerHTML = pub ? `"Order by" is the required-on-site date less the long end of the market lead time; open a line for the short end, the source and example makers. Lead times read on ${esc(D.readLabel)}. A package past its window is not a claim that the project is late: it means the equipment has to be on order already, which the developer's own releases may confirm.` : `Bars run from the order date to arrival; the thin line after a bar is spare time before the site needs it. Open a line for the detail.`;
}

// Delivery performance: each order is one line with three markers. Slip = promised to expected. Float = expected to needed.
function renderLines(reg, calc) {
  $("#ll-lines-card").hidden = false; $("#ll-ex-banner").hidden = !(S.example && calc.length);
  const has = calc.length > 0; $("#ll-lines-empty").hidden = has; $("#ll-lines-wrap").hidden = !has; $("#ll-clear").hidden = !has;
  if (!has) { $("#ll-lines-empty-t").innerHTML = `No orders loaded for this project. <b>Load CSV</b> takes one row per order (columns: <code>${LINE_COLS.slice(0, 8).join("</code>, <code>")}</code>). <b>Example rows</b> shows how it works with invented orders. Rows stay in this browser unless you share a link that carries them.`; return; }
  let list = [...calc].sort((a, b) => a.floatD - b.floatD); const total = list.length; if (S.view === "project" || S.view === "finance") list = list.filter(l => l.rag !== "green");
  const all = calc.flatMap(l => [+l.promisedOn, +l.arrive, +l.need]); const lo = Math.min(...all), hi = Math.max(...all), t0 = lo - (hi - lo) * 0.04, t1 = hi + (hi - lo) * 0.04; const px = (d) => Math.max(0, Math.min(100, (d - t0) / (t1 - t0) * 100)).toFixed(2);
  const row = (l) => { const p = +px(l.promisedOn), e = +px(l.arrive), n = +px(l.need); const slipW = l.slipD === 0 ? "No slip" : l.slipD > 0 ? `Slip ${dur(l.slipD)}` : `${dur(l.slipD)} early`; const floatW = l.floatD >= 0 ? `Float ${dur(l.floatD)}` : `Late by ${dur(l.floatD)}`;
    return `<details class="dp-item"><summary class="dp-row"><span class="dp-name"><i class="bd-dot ${RAGC[l.rag]}"></i><span><b>${esc(l.line)} ${esc(short(String(l.description || l.package)))}</b><em>${esc(l.supplier)} · ${esc(l.stage)}</em></span></span>
      <span class="dp-track" aria-hidden="true"><i class="dp-seg dp-slip" style="left:${Math.min(p, e)}%;width:${Math.abs(e - p).toFixed(2)}%"></i><i class="dp-seg ${l.floatD >= 0 ? "dp-float" : "dp-late"}" style="left:${Math.min(e, n)}%;width:${Math.abs(n - e).toFixed(2)}%"></i><i class="dp-m dp-promised" style="left:${p}%"></i><i class="dp-m dp-need" style="left:${n}%"></i><i class="dp-m dp-expected ${RAGC[l.rag]}" style="left:${e}%"></i></span>
      <span class="dp-words"><b class="${l.slipD > 0 ? "w-slip" : ""}">${slipW}</b><b class="${l.floatD < 0 ? "w-late" : l.floatD < 28 ? "w-tight" : "w-ok"}">${floatW}</b></span><i class="bd-caret" aria-hidden="true"></i></summary>
      <div class="bd-more"><dl class="ll-dl"><div><dt>Promised on site</dt><dd>${fd(l.promisedOn)}</dd></div><div><dt>Now expected on site</dt><dd>${fd(l.arrive)}</dd></div><div><dt>Needed by</dt><dd>${fd(l.need)}</dd></div><div><dt>Slip, in words</dt><dd>${l.slipD > 0 ? `The supplier now expects to ship ${dur(l.slipD)} later than promised.` : l.slipD < 0 ? `The supplier expects to ship ${dur(l.slipD)} sooner than promised.` : "The supplier still expects to ship on the promised date."}</dd></div><div><dt>Float, in words</dt><dd>${l.floatD >= 0 ? `It arrives ${dur(l.floatD)} before the site needs it.` : `It arrives ${dur(l.floatD)} after the site needs it. That delay is worth about ${money(l.exposure)} of rent.`}</dd></div><div><dt>Order placed</dt><dd>${fd(pd(l.po_date))}, ${Number(l.transit_days) || 0} days in transit</dd></div><div><dt>Update the supplier's forecast</dt><dd><input class="ll-date" type="date" value="${esc(l.forecast_ex_works)}" data-line="${esc(l.line)}" aria-label="Forecast ex-works date for ${esc(l.line)}"></dd></div></dl></div></details>`; };
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => { const d = new Date(t0 + (t1 - t0) * f); return `<i style="left:${(f * 100).toFixed(0)}%">${fmy(d)}</i>`; }).join("");
  $("#ll-lines").innerHTML = `<div class="dp-row dp-head"><span>Order</span><span class="dp-axis">${ticks}</span><span>In words</span><span></span></div>` + (list.length ? list.map(row).join("") : `<p class="empty">Every loaded order arrives with four weeks or more to spare. Supply chain view lists all ${total}.</p>`);
  $("#ll-lines-note").textContent = `${list.length} of ${total} orders shown, most urgent first. All three markers are on-site dates: ex-works plus transit. Red means it arrives after the site needs it; amber means under four weeks of float.`;
}

function renderSuppliers(calc) {
  const card = $("#ll-sup-card"); if (!calc.length) { card.hidden = true; return; } card.hidden = false;
  const by = new Map(); for (const l of calc) { if (!by.has(l.supplier)) by.set(l.supplier, []); by.get(l.supplier).push(l); }
  $("#ll-sup").innerHTML = [...by.entries()].map(([s, ls]) => { const on = ls.filter(l => l.slipD <= 0).length, avg = ls.reduce((a, l) => a + l.slipD, 0) / ls.length, worst = ls.reduce((m, l) => l.slipD > m.slipD ? l : m, ls[0]); return { s, n: ls.length, on, avg, worst }; }).sort((a, b) => b.avg - a.avg)
    .map(x => `<tr><td>${esc(x.s)}</td><td class="r">${x.n}</td><td class="r">${x.on} of ${x.n}</td><td class="r">${x.avg > 0 ? dur(x.avg) : "None"}</td><td class="r">${x.worst.slipD > 0 ? `${esc(x.worst.line)}, ${dur(x.worst.slipD)}` : "None"}</td></tr>`).join("");
}

// Finance: what a week costs, what each late order costs, and where equipment prices are heading
function renderFin(list) {
  const rowsP = list.map(({ reg }) => `<tr><td>${esc(reg.kind === "public" ? reg.p.name : "Your plan")}</td><td class="r">${reg.kind === "public" ? `$${reg.p.contract_busd.toFixed(1)}B` : money(reg.R.lease.rentYear * reg.R.lease.termYears)}</td><td class="r">${reg.kind === "public" ? reg.p.term_years : reg.R.lease.termYears} years</td><td class="r">${money(reg.rentWeek)}</td><td class="r">${money(reg.rentWeek * 52.1775 / 12)}</td></tr>`).join("");
  const late = list.flatMap(({ reg, calc }) => calc.filter(l => l.rag === "red").map(l => ({ l, reg }))).sort((a, b) => b.l.exposure - a.l.exposure).slice(0, 8);
  const feeds = FEEDS && FEEDS.series ? FEEDS.series.slice(0, 6).map(s => `<tr><td>${esc(s.label)}</td><td class="r">${s.yoy_pct > 0 ? "+" : ""}${s.yoy_pct.toFixed(1)}%</td><td>${esc(s.latest.period)}</td></tr>`).join("") : "";
  $("#ll-fin").innerHTML = `<div class="tbl-wrap"><table class="tbl ll-tbl"><thead><tr><th>Project</th><th class="r">Lease value, base term</th><th class="r">Term</th><th class="r">Rent per week late</th><th class="r">Rent per month late</th></tr></thead><tbody>${rowsP}</tbody></table></div>
    <details class="fin-more"${S.view === "finance" ? " open" : ""}><summary>Late orders, by what the delay costs</summary>${late.length ? `<div class="tbl-wrap"><table class="tbl ll-tbl"><thead><tr><th>Order</th><th>Project</th><th class="r">Late by</th><th class="r">Rent at risk</th></tr></thead><tbody>${late.map(({ l, reg }) => `<tr><td>${esc(l.line)} ${esc(short(String(l.description || l.package)))}<span class="rg2">${esc(l.supplier)}</span></td><td>${esc(reg.kind === "public" ? reg.p.name : "Your plan")}</td><td class="r">${dur(l.floatD)}</td><td class="r">${money(l.exposure)}</td></tr>`).join("")}</tbody></table></div><p class="note">Rent at risk is the weeks an order arrives after its need date times the project's rent per week. Late orders overlap, so the project's exposure is its worst line, not the sum.</p>` : `<p class="note">No loaded order arrives after its need date.</p>`}</details>
    ${feeds ? `<details class="fin-more"><summary>Equipment prices, change over a year</summary><div class="tbl-wrap"><table class="tbl ll-tbl"><thead><tr><th>Producer price index</th><th class="r">Year on year</th><th>Latest month</th></tr></thead><tbody>${feeds}</tbody></table></div><p class="note">US Bureau of Labor Statistics, the federal statistics agency. A price index is not a lead time, but both move with the same order books.</p></details>` : ""}
    <p class="note">${list.some(x => x.reg.kind === "public") ? "Rent per week is the public contract value over the base term, divided evenly. It is an average, not the lease's own rent schedule." : "Rent comes from the planner's estimate for this plan."}</p>`;
}

function briefText(reg, calc) {
  const out = []; const late = calc.filter(l => l.rag === "red").sort((a, b) => a.floatD - b.floatD), amber = calc.filter(l => l.rag === "amber");
  out.push(`Long-lead brief: ${reg.title}. As of ${fd(reg.today)}.`);
  if (reg.kind === "public") { const p = reg.p, must = reg.rows.filter(r => r.status === "order"), closing = reg.rows.filter(r => r.status === "closing"), open = reg.rows.filter(r => r.status === "open");
    out.push(`Target: ${(p.delivery.label[0].toLowerCase() + p.delivery.label.slice(1))} in ${p.delivery.quarter} (public), ${Math.max(0, Math.round(weeks(reg.today, reg.delivery)))} weeks away. With ${reg.al} weeks allowed for commissioning, equipment is required on site by ${fd(reg.ros)}.`);
    out.push(`At market lead times read on ${D.readLabel}, ${must.length} of ${must.length + closing.length + open.length} packages can no longer be bought new and arrive in time, so they have to be on order, reserved or in stock already${must.length ? `: ${must.slice(0, 4).map(r => short(r.name)).join("; ")}${must.length > 4 ? "; and others" : ""}` : ""}.`);
    if (closing.length) out.push(`Order window closing: ${closing.map(r => `${short(r.name)} (order by ${fd(r.orderLast)} at the latest)`).join("; ")}.`);
    if (open.length) out.push(`Can still be ordered: ${open.map(r => `${short(r.name)} (${wk(r.margin)} spare)`).join("; ")}.`);
  } else { const crit = reg.rows.filter(r => r.critical), tight = reg.rows.filter(r => r.status === "tight");
    out.push(`First token ${reg.liveLab}, ${reg.R.firstToken.toFixed(1)} months from start.`);
    out.push(crit.length ? `On the critical path: ${crit.map(r => `${r.name} (order by ${r.lab.order})`).join("; ")}.` : "No equipment package is on the critical path for this plan.");
    const gate = reg.rows.filter(r => r.status === "gate"); if (gate.length) out.push(`Gates full power, no float: ${gate.map(r => `${r.name} (order by ${r.lab.order})`).join("; ")}.`);
    if (tight.length) out.push(`Under a quarter of float: ${tight.map(r => `${r.name} (${wk(r.float)})`).join("; ")}.`);
  }
  if (calc.length) {
    out.push(`Orders: ${calc.length} lines tracked${S.example ? " (example rows, invented)" : ""}; ${late.length} late against the need date and ${amber.length} with under four weeks of float.`);
    if (late.length) out.push(`Act first on: ${late.slice(0, 3).map(l => `${l.line} ${short(String(l.description || l.package))} from ${l.supplier}, ${wk(-l.floatD / 7)} late, forecast ${fd(pd(l.forecast_ex_works))} against a promise of ${fd(pd(l.promised_ex_works))}`).join("; ")}.`);
  }
  out.push(`Each week of delay to handover is about ${money(reg.rentWeek)} of rent (derived).`);
  out.push(reg.kind === "public" ? "Worked out from public facts and market lead times. Not the developer's own schedule or order data." : "Worked out from the planner's dated data pack. A planning figure, not a quote.");
  return out.join("\n\n");
}
function briefData(reg, calc) {
  return { project: reg.title, as_of: iso(reg.today), basis: reg.kind === "public" ? "public facts and market lead times; not the developer's own data" : "planner model and dated data pack", rent_at_risk_per_week_usd_m: +reg.rentWeek.toFixed(2),
    packages: reg.rows.map(r => reg.kind === "public" ? { package: r.name, lead_weeks: [r.low, r.high], latest_order: [iso(r.orderBy), iso(r.orderLast)], required_on_site: iso(r.need), status: STATUS[r.status][1] } : { package: r.name, lead_weeks: Math.round(r.weeksLead), order_by: iso(r.order), arrives: iso(r.arrive), needed_by: iso(r.need), float_weeks: Math.round(r.float), status: STATUS[r.status][1] }),
    order_lines: calc.map(l => ({ line: l.line, package: l.description || l.package, supplier: l.supplier, stage: l.stage, promised_ex_works: l.promised_ex_works, forecast_ex_works: l.forecast_ex_works, need_on_site: iso(l.need), float_days: l.floatD, slip_days: l.slipD })), example_rows: S.example };
}

function renderFeeds() {
  const card = $("#ll-feeds-card"); if (!FEEDS || !FEEDS.series || !FEEDS.series.length) { card.hidden = true; return; }
  card.hidden = false;
  $("#ll-feeds").innerHTML = FEEDS.series.map(s => `<tr><td>${esc(s.label)}<span class="rg2">${esc(s.id)}</span></td><td class="r">${s.latest.value.toFixed(1)}${s.latest.preliminary ? tip("", "Preliminary: the Bureau of Labor Statistics revises each index for up to four months.", "prelim") : ""}</td><td>${esc(s.latest.period)}</td><td class="r">${s.yoy_pct > 0 ? "+" : ""}${s.yoy_pct.toFixed(1)}%</td></tr>`).join("");
  $("#ll-feeds-note").innerHTML = `US Bureau of Labor Statistics, the federal statistics agency, producer price indexes by industry (not seasonally adjusted). Fetched ${esc(fread(FEEDS.fetched))} (UTC) from the public API by <code>scripts/refresh_feeds.py</code>; a scheduled GitHub Action re-runs it each week and commits <a href="data/feeds.json">data/feeds.json</a> only when a figure changes. A price index is not a lead time, but both move with the same order books.`;
}


// ---------------------------------------------------------------------------------------------------------
// tables for export: one tidy layout for Excel, CSV and JSON
// ---------------------------------------------------------------------------------------------------------
function scopeIds(scope = S.proj) { return scope === PORT_ID ? D.projects.map(p => p.id) : [scope]; }
function tables(scope = S.proj, full = false) {
  const ids = scopeIds(scope); const today = iso(asOf()); const P = window.TTFT.pack;
  const projects = { name: "projects", columns: ["project_id", "project", "developer", "location", "it_mw", "utility_mw", "milestone", "milestone_date", "required_on_site", "contract_usd_bn", "term_years", "rent_per_week_usd_m", "packages_tracked", "packages_to_act_on", "as_of", "basis"], rows: [] };
  const packages = { name: "packages", columns: ["project_id", "package_id", "package", "trade", "what_it_does", "example_makers", "lead_weeks_low", "lead_weeks_high", "order_by", "latest_order", "arrives", "needed_on_site", "spare_weeks", "status", "rag", "lead_time_source", "lead_time_published", "lead_time_read"], rows: [] };
  const lines = { name: "order_lines", columns: ["project_id", "line", "package_id", "description", "supplier", "stage", "po_date", "promised_ex_works", "forecast_ex_works", "transit_days", "promised_on_site", "expected_on_site", "needed_on_site", "slip_days", "float_days", "rag", "rent_at_risk_usd_m", "example_row"], rows: [] };
  const srcIds = new Set();
  for (const id of ids) {
    const reg = buildRegister(id), st = storedLines(id), calc = calcFor(reg, st.lines), pub = reg.kind === "public";
    projects.rows.push(pub ? [id, reg.p.name, reg.p.developer, reg.p.where, reg.p.it_mw ?? "", reg.p.utility_mw ?? "", `${reg.p.delivery.label}, ${reg.p.delivery.quarter}`, iso(reg.delivery), iso(reg.ros), reg.p.contract_busd, reg.p.term_years, +reg.rentWeek.toFixed(2), reg.rows.filter(r => r.status !== "public").length, reg.rows.filter(r => r.rag === "red").length, today, "public facts and market lead times; not the developer's own data"]
      : [id, reg.title, "", reg.R.inputs.state, reg.R.inputs.mw, "", "First token", iso(reg.delivery), "", "", reg.R.lease.termYears, +reg.rentWeek.toFixed(2), reg.rows.length, reg.rows.filter(r => r.rag === "red").length, today, "planner model and dated data pack"]);
    for (const r of reg.rows) { const v = r.lead ? val(r.lead.value) : null; if (v) srcIds.add(v.id);
      packages.rows.push(pub ? [id, r.id, r.name, r.group, r.does || "", r.makers || "", r.low, r.high, r.status === "public" ? "" : iso(r.orderBy), r.status === "public" ? "" : iso(r.orderLast), "", iso(r.need), r.status === "public" ? "" : Math.round(r.margin), r.statusText, r.rag, v ? v.source_url : "", v ? String(v.published) : "", v ? v.accessed : ""]
        : [id, r.id, r.name, r.group, r.does || "", r.makers || "", r.lead ? r.lead.low : Math.round(r.weeksLead), r.lead ? r.lead.high : Math.round(r.weeksLead), iso(r.order), "", iso(r.arrive), iso(r.need), Math.round(r.float), r.statusText, r.rag, v ? v.source_url : "", v ? String(v.published) : "", v ? v.accessed : ""]); }
    if (pub) for (const f of reg.p.facts) srcIds.add(f.id);
    for (const l of calc) lines.rows.push([id, l.line, l.package, l.description || "", l.supplier, l.stage, l.po_date, l.promised_ex_works, l.forecast_ex_works, Number(l.transit_days) || 0, iso(l.promisedOn), iso(l.arrive), iso(l.need), l.slipD, l.floatD, l.rag, +l.exposure.toFixed(2), st.example]);
  }
  const vals = full ? P.json.values : P.json.values.filter(v => srcIds.has(v.id));
  const sources = { name: "sources", columns: ["value_id", "label", "value", "low", "high", "unit", "kind", "publisher", "source_title", "source_url", "published", "read"], rows: vals.map(v => [v.id, v.label, v.value ?? v.text ?? "", v.low ?? "", v.high ?? "", v.unit || "", v.kind, v.publisher || "", v.source_title || "", v.source_url || "", String(v.published || ""), v.accessed || ""]) };
  const out = [projects, packages, lines, sources];
  if (full) { const R = window.TTFT.plan, rows = exportRows(P, R.inputs, R).filter(r => !String(r[0]).startsWith("pack:") && r[0] !== "task");
    out.splice(3, 0, { name: "plan", columns: ["type", "id", "value", "low", "high", "unit", "kind"], rows: rows.slice(1).map(r => r.slice(0, 7).map(x => x !== "" && x != null && !isNaN(Number(x)) && typeof x !== "boolean" ? Number(x) : x)) },
      { name: "plan_tasks", columns: ["task_id", "task", "stage", "start_month", "end_month", "start_date", "end_date", "float_months", "critical"], rows: R.tasks.map(t => [t.id, t.label, t.stage, +t.es.toFixed(2), +t.ef.toFixed(2), iso(ymToDate(R.inputs.start, t.es)), iso(ymToDate(R.inputs.start, t.ef)), +(+t.float || 0).toFixed(2), !!t.critical]) }); }
  return out;
}
const fileStem = (scope = S.proj) => `time-to-first-token-${scope}-${iso(asOf())}`;
function exportXlsx(scope = S.proj, full = false) { saveBlob(`${fileStem(scope)}.xlsx`, toXlsx(tables(scope, full))); toast("Excel workbook downloaded"); }
function exportJson(scope = S.proj, full = false) { download(`${fileStem(scope)}.json`, toJson(tables(scope, full), { tool: "Time to First Token", data_pack: window.TTFT.pack.json.version, as_of: iso(asOf()), scope, note: "Public projects are modelled from public facts and market lead times; they are not the developer's own data." }), "application/json"); }
function statusCtx(id) {
  const reg = buildRegister(id), st = storedLines(id), calc = calcFor(reg, st.lines).sort((a, b) => a.floatD - b.floatD), pub = reg.kind === "public";
  const late = calc.filter(l => l.rag === "red"); const order = { red: 0, amber: 1, green: 2, grey: 3 };
  return { title: pub ? reg.p.name : `Your plan: ${reg.R.inputs.mw} MW, ${reg.R.inputs.state}`, where: pub ? `${reg.p.where}. ${reg.p.delivery.label}, ${reg.p.delivery.quarter}.` : `First token ${reg.liveLab}, ${reg.R.firstToken.toFixed(0)} months from start.`, asOf: fd(reg.today), example: st.example,
    kpis: pub ? [[`${reg.p.delivery.label}`, `${Math.max(0, Math.round(weeks(reg.today, reg.delivery)))} weeks`, reg.p.delivery.quarter], ["Past order window", `${reg.rows.filter(r => r.status === "order").length} of ${reg.rows.filter(r => r.status !== "public").length}`, "Packages, at market lead times"], ["Orders late", calc.length ? `${late.length} of ${calc.length}` : "None loaded", st.example ? "Example rows" : "Against need date"], ["Rent per week late", money(reg.rentWeek), "Base-term average"]]
      : [["First token", reg.liveLab, `${reg.R.firstToken.toFixed(0)} months`], ["On the critical path", `${reg.rows.filter(r => r.critical).length} of ${reg.rows.length}`, "Packages"], ["Orders late", calc.length ? `${late.length} of ${calc.length}` : "None loaded", st.example ? "Example rows" : "Against need date"], ["Rent per week late", money(reg.rentWeek), "Planner estimate"]],
    rows: [...reg.rows].sort((a, b) => order[a.rag] - order[b.rag] || (a.bigDate || 0) - (b.bigDate || 0)).map(r => ({ name: r.name, orderBy: r.big, lead: r.leadText, status: r.statusText, rag: r.rag })),
    lines: calc.filter(l => l.rag !== "green").map(l => ({ line: l.line, what: short(String(l.description || l.package)), supplier: l.supplier, promised: fd(l.promisedOn), expected: fd(l.arrive), need: fd(l.need), slip: l.slipD > 0 ? dur(l.slipD) : "None", float: l.floatD >= 0 ? dur(l.floatD) : `Late ${dur(l.floatD)}`, rag: l.rag })),
    note: pub ? `Worked out from public facts in releases by ${D.developerNote} and market lead times read on ${D.readLabel}. Not the developer's own schedule or order data. A package past its order window means the equipment has to be on order already.` : "Worked out from the planner's dated data pack. A planning figure, not a quote.",
    foot: `Time to First Token, an independent project. Data pack ${window.TTFT.pack.json.version}. builtbyaarya.github.io/time-to-first-token` };
}
async function exportStatus(scope = S.proj) { toast("Building the PDF"); try { const doc = await statusPdf(scopeIds(scope).map(statusCtx)); doc.save(`status-${scope}-${iso(asOf())}.pdf`); toast("Status PDF downloaded"); } catch (e) { console.error(e); toast("The PDF could not be built: " + e.message); } }

// ---------------------------------------------------------------------------------------------------------
// url, wiring
// ---------------------------------------------------------------------------------------------------------
function ownParams(q) {
  q.set("proj", S.proj);
  if (S.view !== "supply") q.set("view", S.view); else q.delete("view");
  const p = project(); if (p && S.allow[p.id] != null) q.set("al", S.allow[p.id]); else q.delete("al");
  q.delete("v"); return q;
}
function writeUrl() { const q = ownParams(new URLSearchParams(location.search)); history.replaceState(null, "", location.pathname + "?" + q + (location.hash.startsWith("#o=") ? "" : location.hash)); }
// a link that reopens exactly this: tab, project, team view, allowance, and the orders loaded here
async function viewLink() {
  const q = ownParams(new URLSearchParams(location.search)); q.set("m", "e"); q.set("tab", "longlead");
  let hash = ""; if (S.proj !== PORT_ID && S.lines.length) hash = "#o=" + await packLines({ p: S.proj, e: S.example ? 1 : 0, l: S.lines.map(l => LINE_COLS.map(c => l[c] ?? "")) });
  return `${location.origin}${location.pathname}?${q}${hash}`;
}
function readUrl() {
  const q = new URLSearchParams(location.search);
  const pr = q.get("proj"); if (pr && (pr === PLAN_ID || pr === PORT_ID || D.projects.some(p => p.id === pr))) S.proj = pr;
  const v = q.get("view"); if (v && VIEWS[v]) S.view = v;
  const al = Number(q.get("al")); if (q.has("al") && isFinite(al) && project()) S.allow[S.proj] = Math.max(0, Math.min(52, Math.round(al)));
}
async function readHashLines() {
  const m = /[#&]o=([A-Za-z0-9_-]+)/.exec(HASH0); if (!m) return; const j = await unpackLines(m[1]); if (!j || !Array.isArray(j.l) || j.p !== S.proj) return;
  try { S.lines = j.l.map(a => Object.fromEntries(LINE_COLS.map((c, i) => [c, a[i]]))).filter(l => /^\d{4}-\d{2}-\d{2}$/.test(l.po_date) && /^\d{4}-\d{2}-\d{2}$/.test(l.promised_ex_works) && /^\d{4}-\d{2}-\d{2}$/.test(l.forecast_ex_works)); S.example = !!j.e; S.pinned = true; } catch (e) { /* a broken link just opens without orders */ }
}
function download(name, text, type) { saveBlob(name, new Blob([text], { type })); toast(`${name} downloaded`); }
let toastT = 0; function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2200); }
async function copy(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast(done); } catch (e2) { toast("Copy is blocked in this browser"); } ta.remove(); } }
function linesTable() { const ls = S.lines.length ? S.lines : [{ line: "PO-0001", package: "mv_swgr", description: "Medium-voltage switchgear, lineup A", supplier: "Supplier name", po_date: "2026-01-15", promised_ex_works: "2027-02-01", forecast_ex_works: "2027-02-15", transit_days: 14, need_on_site: "2027-04-01" }]; return { columns: LINE_COLS, rows: ls.map(l => LINE_COLS.map(c => l[c] ?? "")) }; }
function seedPlanExamples() { if (S.proj === PLAN_ID && !S.pinned && (S.example || (!S.lines.length && stored() == null))) { S.lines = exampleLines(buildRegister()); S.example = true; } }
function setProject(id) { S.proj = id; loadLines(); seedPlanExamples(); render(); writeUrl(); scrollTo({ top: 0 }); }

function bind() {
  const sel = $("#ll-proj");
  sel.innerHTML = `<option value="${PORT_ID}">Portfolio: all four projects</option><optgroup label="Public projects, modelled from public facts">${D.projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.developer)})</option>`).join("")}</optgroup><optgroup label="Planner"><option value="${PLAN_ID}">Your plan, from the Planner tab</option></optgroup>`;
  sel.addEventListener("change", () => setProject(sel.value));
  $("#ll-port").addEventListener("click", (e) => { const b = e.target.closest("[data-proj]"); if (b) setProject(b.dataset.proj); });
  $("#ll-view").addEventListener("click", (e) => { const b = e.target.closest("button[data-v]"); if (!b) return; S.view = b.dataset.v; render(); writeUrl(); });
  $("#ll-al").addEventListener("input", () => { const p = project(); if (!p) return; S.allow[p.id] = Number($("#ll-al").value); if (S.example && !S.pinned) S.lines = exampleLines(buildRegister()); render(); writeUrl(); });
  $("#ll-lines").addEventListener("change", (e) => { const inp = e.target.closest(".ll-date"); if (!inp || !/^\d{4}-\d{2}-\d{2}$/.test(inp.value)) return; const l = S.lines.find(x => x.line === inp.dataset.line); if (l) { l.forecast_ex_works = inp.value; saveLines(); render(); } });
  $("#ll-ex").addEventListener("click", () => { S.pinned = false; S.lines = exampleLines(buildRegister()); S.example = true; saveLines(); render(); });
  $("#ll-clear").addEventListener("click", () => { S.pinned = false; S.lines = []; S.example = false; saveLines(); render(); });
  $("#ll-file").addEventListener("change", async (e) => { const f = e.target.files[0]; if (!f) return; try { S.lines = importCsv(await f.text()); S.example = false; S.pinned = false; saveLines(); render(); toast(`${S.lines.length} order lines loaded`); } catch (err) { toast(err.message); } e.target.value = ""; });
  for (const b of document.querySelectorAll("[data-ll-pick]")) b.addEventListener("click", () => $("#ll-file").click());
  const menu = $("#ll-export-menu"), mb = $("#ll-export"); const close = () => { menu.hidden = true; mb.setAttribute("aria-expanded", "false"); };
  mb.addEventListener("click", (e) => { e.stopPropagation(); const open = menu.hidden; menu.hidden = !open; mb.setAttribute("aria-expanded", String(open)); });
  document.addEventListener("click", (e) => { if (!menu.hidden && !menu.contains(e.target)) close(); }); document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  for (const b of menu.querySelectorAll("button")) b.addEventListener("click", close);
  $("#ll-x-xlsx").addEventListener("click", () => exportXlsx());
  $("#ll-x-reg").addEventListener("click", () => download(`packages-${S.proj}-${iso(asOf())}.csv`, toCsv(tables()[1]), "text/csv"));
  $("#ll-x-lines").addEventListener("click", () => { const t = tables()[2]; if (t.rows.length) download(`order-lines-${S.proj}-${iso(asOf())}.csv`, toCsv(t), "text/csv"); else download("order-lines-template.csv", toCsv(linesTable()), "text/csv"); });
  $("#ll-x-json").addEventListener("click", () => exportJson());
  $("#ll-x-pdf").addEventListener("click", () => exportStatus());
  $("#ll-copy").addEventListener("click", () => copy($("#ll-brief").textContent, "Brief copied"));
  $("#ll-prompt").addEventListener("click", () => { const reg = buildRegister(), calc = calcFor(reg, S.proj === PORT_ID ? [] : S.lines);
    copy(`You are helping a supply chain team write this week's long-lead risk report for a data center project. Use only the data below. Write a short report for the project team: what changed, the three lines to act on and why, and one question for each supplier that is slipping. Do not invent dates, suppliers or numbers. Say plainly where the data is modelled or is an example.\n\nDATA (JSON):\n${JSON.stringify(briefData(reg, calc), null, 1)}`, "Prompt and data copied"); });
  $("#ll-link").addEventListener("click", async () => copy(await viewLink(), "Link copied: it reopens this exact view"));
  if (navigator.share) { const sb = $("#ll-share"); sb.hidden = false; sb.addEventListener("click", async () => { try { await navigator.share({ title: "Time to First Token: long-lead equipment", text: $("#orders-t").textContent, url: await viewLink() }); } catch (e) { /* closed the sheet */ } }); }
  const jump = $("#ll-open"); if (jump) jump.addEventListener("click", () => { S.proj = PLAN_ID; loadLines(); seedPlanExamples(); window.TTFT.showTab("longlead"); });
  const refresh = () => { if (S.proj === PLAN_ID && S.example && !S.pinned) S.lines = exampleLines(buildRegister()); else seedPlanExamples(); render(); };
  document.addEventListener("ttft:plan", refresh);
  document.addEventListener("ttft:results", () => { refresh(); });
  document.addEventListener("ttft:tab", (e) => { if (e.detail === "longlead") { seedPlanExamples(); render(); writeUrl(); } });
}

function fromPack() {
  const P = window.TTFT.pack, j = P.json;
  if (!Array.isArray(j.packages) || !Array.isArray(j.projects)) throw new Error("the data pack has no long-lead packages");
  const packages = j.packages.map(p => { const v = P.byId.get(p.value); if (!v) throw new Error(`missing pack value ${p.value}`); return { id: p.id, name: p.name, does: p.does || "", makers: p.makers || "", group: p.trade, task: p.task || null, value: p.value, low: v.weeks_low, high: v.weeks_high, open_high: !!v.weeks_open }; });
  const reads = [...new Set(packages.map(p => P.byId.get(p.value).accessed))].sort();
  return { packages, projects: j.projects, developerNote: j.developer_note || "the developer", readLabel: reads.length === 1 ? fread(reads[0]) : `${fread(reads[0])} to ${fread(reads[reads.length - 1])}` };
}
async function boot() {
  if (booted) return; booted = true;
  try { D = fromPack(); } catch (e) { console.error(e); $("#ll-error").hidden = false; const b = $("#ll-beg"); if (b) b.hidden = true; return; }
  try { const b = await fetch("data/feeds.json", { cache: "no-cache" }); FEEDS = b.ok ? await b.json() : null; } catch (e) { FEEDS = null; }
  readUrl(); bind(); loadLines(); await readHashLines(); seedPlanExamples();
  window.TTFT.longlead = { get state() { return S; }, get data() { return D; }, register: buildRegister, brief: () => { const reg = buildRegister(); return briefText(reg, calcFor(reg, S.lines)); }, lines: () => { const reg = buildRegister(); return calcFor(reg, S.lines); }, setProject, viewLink, tables, exportXlsx, exportJson, exportStatus, statusCtx, toCsvFlat: null, ready: true };
  render();
  document.dispatchEvent(new Event("ttft:longlead"));
}
if (window.TTFT && window.TTFT.ready) boot(); else document.addEventListener("ttft:ready", boot);
