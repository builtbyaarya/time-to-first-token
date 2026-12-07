// Long-lead equipment: the procurement part of the planner. It reads the plan and the data pack through
// window.TTFT (packages and public projects live in the pack) and never changes the plan itself.
import { plan, DEFAULT_INPUTS, addMonths, fmtMonth } from "./model.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const HASH0 = location.hash; // read before the planner rewrites the address
const DAY = 86400000, WEEK = 7 * DAY, W_PER_M = 52.1775 / 12;
const VIEWS = { supply: "Supply chain", project: "Project team", exec: "Executive" };
const PLAN_ID = "your-plan";

let D = null, FEEDS = null, booted = false;
const S = { proj: PLAN_ID, view: "supply", allow: {}, lines: [], example: false };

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
function project() { return S.proj === PLAN_ID ? null : D.projects.find(p => p.id === S.proj) || null; }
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

function buildRegister() {
  const today = asOf(); const p = project();
  if (p) {
    const delivery = pd(p.delivery.date), al = allowance(p), ros = addW(delivery, -al), left = weeks(today, ros);
    const rows = D.packages.map(L => {
      const pub = L.group === "Power" ? p.public_status.power : null;
      const mHi = left - L.high, mLo = left - L.low;
      const status = pub ? "public" : mLo < 0 ? "order" : mHi < 0 ? "closing" : "open";
      return { id: L.id, name: L.name, group: L.group, low: L.low, high: L.high, open: !!L.open_high, lead: L, need: ros, orderBy: addW(ros, -L.high), orderLast: addW(ros, -L.low), margin: mHi, marginLo: mLo, status, pub };
    });
    return { kind: "public", p, today, delivery, al, ros, left, rows, rentWeek: p.contract_busd * 1000 / p.term_years / 52.1775, title: p.name };
  }
  const R = window.TTFT.plan, inp = R.inputs;
  const rows = R.tasks.filter(t => t.lead).map(t => {
    const L = D.packages.find(x => x.task === t.id) || null;
    const order = ymToDate(inp.start, t.es), arrive = ymToDate(inp.start, t.ef), need = ymToDate(inp.start, t.ef + t.float);
    const lab = { order: fmtMonth(addMonths(inp.start, t.es)), arrive: fmtMonth(addMonths(inp.start, t.ef)), need: fmtMonth(addMonths(inp.start, t.ef + t.float)) };
    const fl = t.float * W_PER_M, tenant = t.id === "gpulead";
    const status = tenant ? "tenant" : t.critical ? "critical" : fl < 0.5 ? "gate" : fl < 13 ? "tight" : "float";
    return { id: t.id, name: t.label.replace(/, order and lead time$/, "").replace(/ order and allocation$/, ""), group: t.stage, weeksLead: t.months * W_PER_M, lead: L, order, arrive, need, lab, float: fl, status, critical: t.critical, tenant };
  });
  const live = ymToDate(inp.start, R.firstToken);
  return { kind: "plan", today, rows, rentWeek: R.lease.rentYear / 52.1775, delivery: live, liveLab: fmtMonth(R.liveDate), title: `Your plan: ${inp.mw} MW, ${inp.state}`, R };
}

const STATUS = {
  public: ["st-pub", "Public record"], order: ["st-red", "Must already be on order"], closing: ["st-amber", "Order window closing"], open: ["st-green", "Can still be ordered"],
  critical: ["st-red", "Critical, no float"], tight: ["st-amber", "Tight"], gate: ["st-amber", "Gates full power"], float: ["st-green", "Has float"], tenant: ["st-pub", "Tenant's order"],
};
function chip(k, extra) { const [c, t] = STATUS[k]; return `<span class="chip ${c}">${t}${extra ? `<i>${esc(extra)}</i>` : ""}</span>`; }

// ---------------------------------------------------------------------------------------------------------
// order lines: the tracker (example rows are invented and say so; a CSV replaces them)
// ---------------------------------------------------------------------------------------------------------
const LINE_COLS = ["line", "package", "description", "supplier", "po_date", "promised_ex_works", "forecast_ex_works", "transit_days", "need_on_site"];
const lsKey = () => `ttft-ll-lines-${S.proj}`;
function loadLines() { S.lines = []; S.example = false; try { const j = JSON.parse(localStorage.getItem(lsKey()) || "null"); if (j && Array.isArray(j.lines)) { S.lines = j.lines; S.example = !!j.example; } } catch (e) { /* storage may be blocked */ } }
function stored() { try { return localStorage.getItem(lsKey()); } catch (e) { return null; } }
function saveLines() { try { localStorage.setItem(lsKey(), JSON.stringify({ lines: S.lines, example: S.example })); } catch (e) { /* in-memory only */ } }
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
  return { ...l, need, arrive, floatD, slipD, stage, rag, exposure: floatD < 0 ? (-floatD / 7) * reg.rentWeek : 0 };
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
function render() {
  if (!D || !window.TTFT || !window.TTFT.plan) return;
  renderFeeds();
  if (!window.TTFT.built) return;
  renderBeginner();
  if (window.TTFT.mode !== "engineer") return;
  const reg = buildRegister(), calc = S.lines.map(l => lineCalc(l, reg));
  const sel = $("#ll-proj"); if (sel.value !== S.proj) sel.value = S.proj;
  for (const b of document.querySelectorAll("#ll-view button")) b.setAttribute("aria-pressed", String(b.dataset.v === S.view));
  $("#orders").dataset.view = S.view;
  $("#ll-asof").textContent = `As of ${fd(reg.today)}`;
  renderFacts(reg); renderKpis(reg, calc); renderRegister(reg); renderLines(reg, calc); renderSuppliers(calc); renderBrief(reg, calc);
}

// Beginner: the three orders that leave the least room, in plain words, always for the plan on screen
function renderBeginner() {
  const keep = S.proj; S.proj = PLAN_ID; const reg = buildRegister(); S.proj = keep;
  const rows = reg.rows.filter(r => !r.tenant).sort((a, b) => a.float - b.float).slice(0, 3);
  $("#ll-beg-list").innerHTML = rows.map(r => `<li><b>${esc(r.name)}</b><span>Order by ${r.lab.order}. ${r.critical ? "No spare time: every week it is late moves the first-output date by a week." : r.status === "gate" ? "No spare time against full power: a late delivery moves the date the whole site has grid power, though not first output." : `It arrives ${r.lab.arrive} and is needed by ${r.lab.need}, so it can slip ${wk(r.float)} before the date moves.`}</span></li>`).join("");
}

function renderFacts(reg) {
  const el = $("#ll-facts");
  if (reg.kind === "public") { const p = reg.p;
    el.innerHTML = `<div class="card-h"><div><p class="eyebrow">Project</p><h3>${esc(p.name)}</h3></div><span class="ll-where">${esc(p.where)}</span></div>
      <dl class="ll-dl">${p.facts.map(f => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}${tip("sourced", srcTip(f.id), "source")}</dd></div>`).join("")}</dl>
      <p class="note">Public facts only, each read on ${esc(fread(val(p.facts[0].id).accessed))} from a release by ${esc(D.developerNote)}. The dates and risks below are worked out from those facts and market lead times. They are not ${esc(p.developer)}'s own schedule or order data, and this page is independent of the company.</p>`;
  } else { const i = reg.R.inputs;
    el.innerHTML = `<div class="card-h"><div><p class="eyebrow">Project</p><h3>Your plan</h3></div><span class="ll-where">${i.mw} MW of IT load, ${esc(i.state)}</span></div>
      <dl class="ll-dl"><div><dt>Project start</dt><dd>${fmy(ymToDate(i.start, 0))}</dd></div><div><dt>First token</dt><dd>${reg.liveLab}${tip("derived", "The end of the planner's critical path for these inputs.")}</dd></div><div><dt>Orders released</dt><dd>When the design is half done${tip("derived", "The planner releases long-lead orders from the basis of design, half way through the design package.")}</dd></div></dl>
      <p class="note">Order, arrival and need dates come straight from the critical path above, so this table and the Gantt chart always agree. Change a step and build again, and this part follows.</p>`;
  }
}

function renderKpis(reg, calc) {
  const el = $("#ll-kpis"); const late = calc.filter(l => l.rag === "red"), worst = late.reduce((m, l) => Math.max(m, -l.floatD), 0);
  const cells = [];
  if (reg.kind === "public") {
    const flagged = reg.rows.filter(r => r.status === "order").length, tracked = reg.rows.filter(r => r.status !== "public").length;
    cells.push([`${reg.p.delivery.label}, ${reg.p.delivery.quarter}`, `${Math.max(0, Math.round(weeks(reg.today, reg.delivery)))} weeks away`, `End of quarter used: ${fd(reg.delivery)}`]);
    cells.push(["Packages past their order window", `${flagged} of ${tracked}`, "At market lead times, these must already be on order"]);
  } else {
    const crit = reg.rows.filter(r => r.critical).length;
    cells.push(["First token", reg.liveLab, `${reg.R.firstToken.toFixed(1)} months from start`]);
    cells.push(["Packages on the critical path", `${crit} of ${reg.rows.length}`, "A slip here moves first token day for day"]);
  }
  cells.push(["Order lines late against need", calc.length ? `${late.length} of ${calc.length}` : "No orders loaded", calc.length ? (late.length ? `Worst is ${wk(worst / 7)} late` : "Every line arrives before it is needed") : "Load a CSV or the example rows"]);
  cells.push(["Rent at risk per week of delay", money(reg.rentWeek), reg.kind === "public" ? "Contract value over the base term, per week" : "Planner rent a year, per week"]);
  el.innerHTML = cells.map(([a, b, c], i) => `<div><span>${esc(a)}${i === 3 ? tip("derived", reg.kind === "public" ? `$${reg.p.contract_busd.toFixed(1)} billion over ${reg.p.term_years} years, divided by 52.18 weeks a year. It is the average over the term, with the 3% yearly escalator inside it, so first-year rent is lower.` : "The planner's rent a year for this plan, divided by 52.18.") : ""}</span><b>${esc(b)}</b><em>${esc(c)}</em></div>`).join("");
}

function leadCell(r) { const L = r.lead; if (!L) return ""; return `${L.low} to ${L.high}${L.open_high ? "+" : ""} wk${tip("sourced", srcTip(L.value), "source")}`; }

function renderRegister(reg) {
  const head = $("#ll-reg-head"), body = $("#ll-reg"), tl = $("#ll-timeline"), al = $("#ll-allow");
  if (reg.kind === "public") {
    $("#ll-regwrap").hidden = S.view === "exec";
    al.hidden = false; $("#ll-al").value = reg.al; $("#ll-al-v").textContent = `${reg.al} weeks`;
    $("#ll-al-note").innerHTML = `Equipment has to be on site before commissioning starts. Default: the planner's Level 3 to Level 5 commissioning time for a 100 MW hall, ${defaultAllowance()} weeks${tip("derived", "Start-up and functional tests plus the integrated systems test, from the planner's data pack at 100 MW. It leaves out the time to set and connect each unit, so real need dates are earlier than shown and the risk is understated, not overstated.")}. Required on site: <b>${fd(reg.ros)}</b>.`;
    head.innerHTML = `<tr><th>Package</th><th>Market lead time</th><th>Latest order date</th><th class="r">Margin today</th><th>Status</th></tr>`;
    let g = "";
    body.innerHTML = reg.rows.map(r => { const grp = r.group !== g ? `<tr class="grp"><td colspan="5">${esc(g = r.group)}</td></tr>` : "";
      const mar = r.status === "public" ? "" : r.margin >= 0 ? `${wk(r.margin)} spare` : r.marginLo >= 0 ? `0 to ${wk(r.marginLo)} spare` : `${wk(-r.marginLo)} to ${wk(-r.margin)} short`;
      return `${grp}<tr><td>${esc(r.name)}</td><td>${leadCell(r)}</td><td>${r.status === "public" ? "" : `${fd(r.orderBy)}<span class="rg2">to ${fd(r.orderLast)}</span>`}</td><td class="r">${mar}</td><td>${chip(r.status)}${r.pub ? `<span class="rg2">${esc(r.pub.text)}${tip("sourced", srcTip(r.pub.fact), "source")}</span>` : ""}</td></tr>`; }).join("");
    $("#ll-reg-note").innerHTML = `Latest order date is the required-on-site date less the lead time, at the long and the short end of the range. Margin is the time left today against that range. "Must already be on order" is not a claim that anything is late: it says the package cannot be bought new at market lead times and still arrive, so it is on order, reserved or in stock. Lead times were read on ${esc(D.readLabel)}.`;
    // timeline
    const t0 = Math.min(reg.today, ...reg.rows.filter(r => r.status !== "public").map(r => +r.orderBy)) - 3 * WEEK, t1 = +reg.delivery + 3 * WEEK, pos = (d) => `${(100 * (d - t0) / (t1 - t0)).toFixed(2)}%`;
    tl.innerHTML = `<div class="tl-axis"><span class="tl-today" style="left:${pos(+reg.today)}"><i>Today</i></span><span class="tl-ros" style="left:${pos(+reg.ros)}"><i>On site</i></span><span class="tl-del" style="left:${pos(+reg.delivery)}"><i>${esc(reg.p.delivery.quarter)}</i></span></div>` +
      reg.rows.filter(r => r.status !== "public").map(r => `<div class="tl-row"><span class="tl-name">${esc(r.name)}</span><div class="tl-track"><span class="tl-bar ${STATUS[r.status][0]} long" style="left:${pos(+r.orderBy)};width:${(100 * (r.orderLast - r.orderBy) / (t1 - t0)).toFixed(2)}%"></span><span class="tl-bar ${STATUS[r.status][0]}" style="left:${pos(+r.orderLast)};width:${(100 * (reg.ros - r.orderLast) / (t1 - t0)).toFixed(2)}%"></span><span class="tl-line" style="left:${pos(+reg.today)}"></span><span class="tl-line ros" style="left:${pos(+reg.ros)}"></span></div></div>`).join("");
    tl.hidden = false;
  } else {
    $("#ll-regwrap").hidden = false;
    al.hidden = true; tl.hidden = true;
    head.innerHTML = `<tr><th>Package</th><th>Lead time</th><th>Order by</th><th>Arrives</th><th>Needed by</th><th class="r">Float</th><th>Status</th></tr>`;
    body.innerHTML = reg.rows.map(r => `<tr><td>${esc(r.name)}</td><td>${Math.round(r.weeksLead)} wk${tip("derived", r.id === "switchgear" ? "The longer of the switchgear and UPS lead times in the data pack, since both feed the electrical fit-out (see Data & Sources)." : r.tenant ? "Our assumption, labelled in the data pack: no public allocation lead time exists for these racks." : "The lead time for this package in the data pack (see Data & Sources)." + (r.lead && r.id !== "lpt" ? ` Range: ${r.lead.low} to ${r.lead.high}${r.lead.open_high ? "+" : ""} weeks (${val(r.lead.value).publisher}), read ${fread(val(r.lead.value).accessed)}.` : ""), r.tenant ? "assumption" : "derived")}</td><td>${r.lab.order}</td><td>${r.lab.arrive}</td><td>${r.lab.need}</td><td class="r">${r.critical || r.status === "gate" ? "None" : wk(r.float)}</td><td>${chip(r.status)}</td></tr>`).join("");
    $("#ll-reg-note").textContent = "Float is how long a package can slip before it moves first token. Tight means under 13 weeks, about one quarter." + (reg.rows.some(r => r.status === "gate") ? " \"Gates full power\" marks a package that does not hold first token in this plan, because onsite power serves the first racks, but that sets the date the whole site has grid power." : "") + " The tenant's accelerator order is shown because it gates first token, but it is not the developer's purchase.";
  }
}

function renderLines(reg, calc) {
  const wrap = $("#ll-lines-wrap"), empty = $("#ll-lines-empty"), banner = $("#ll-ex-banner");
  banner.hidden = !S.example; empty.hidden = calc.length > 0; wrap.hidden = calc.length === 0;
  if (!calc.length) { $("#ll-lines-empty-t").textContent = reg.kind === "public" ? "No order data is public for this project, so nothing is shown. Load your own CSV, or load example rows to see how the tracker works." : "No orders loaded. Load your own CSV, or load example rows to see how the tracker works."; return; }
  const show = S.view === "project" ? calc.filter(l => l.rag !== "green") : calc;
  const order = { red: 0, amber: 1, green: 2 };
  $("#ll-lines").innerHTML = (show.length ? show : []).sort((a, b) => order[a.rag] - order[b.rag] || a.floatD - b.floatD).map(l => {
    const fl = l.floatD < 0 ? `${wk(-l.floatD / 7)} late` : `${wk(l.floatD / 7)} float`;
    return `<tr><td>${esc(l.line)}<span class="rg2">${esc(l.description || l.package || "")}</span></td><td>${esc(l.supplier)}</td><td>${esc(l.stage)}</td><td>${fd(pd(l.promised_ex_works))}</td><td><input type="date" class="ll-date" data-line="${esc(l.line)}" value="${esc(l.forecast_ex_works)}" aria-label="Forecast ex-works date for ${esc(l.line)}"><span class="rg2">${l.slipD > 0 ? `${l.slipD} days later than promised` : l.slipD < 0 ? `${-l.slipD} days early` : "As promised"}</span></td><td>${fd(l.need)}</td><td><span class="chip st-${l.rag}">${fl}</span></td><td class="r">${l.exposure ? money(l.exposure) : ""}</td></tr>`; }).join("") || `<tr><td colspan="8" class="muted">No line needs action: every order arrives at least four weeks before it is needed.</td></tr>`;
  $("#ll-lines-note").innerHTML = `Float is the need date less the forecast arrival (forecast ex-works plus transit). Red is late, amber is under four weeks of float. Rent at risk is the weeks late times the rent per week${tip("derived", "It assumes a late package holds up handover by the same number of days and nothing else moves. Lines overlap, so the project's exposure is the worst line, not the sum.")}. Change a forecast date to see the row update.`;
}

function renderSuppliers(calc) {
  const card = $("#ll-sup-card"); card.hidden = calc.length === 0; if (!calc.length) return;
  const by = new Map(); for (const l of calc) { if (!by.has(l.supplier)) by.set(l.supplier, []); by.get(l.supplier).push(l); }
  const rows = [...by.entries()].map(([s, ls]) => ({ s, n: ls.length, on: ls.filter(l => l.slipD <= 0).length, avg: ls.reduce((a, l) => a + l.slipD, 0) / ls.length, worst: Math.min(...ls.map(l => l.floatD)) })).sort((a, b) => b.avg - a.avg);
  $("#ll-sup").innerHTML = rows.map(r => `<tr><td>${esc(r.s)}</td><td class="r">${r.n}</td><td class="r">${Math.round(100 * r.on / r.n)}%</td><td class="r">${r.avg > 0 ? "+" : ""}${Math.round(r.avg)} days</td><td class="r">${r.worst < 0 ? `${wk(-r.worst / 7)} late` : `${wk(r.worst / 7)} float`}</td></tr>`).join("");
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
function renderBrief(reg, calc) { $("#ll-brief").textContent = briefText(reg, calc); }

function renderFeeds() {
  const card = $("#ll-feeds-card"); if (!FEEDS || !FEEDS.series || !FEEDS.series.length) { card.hidden = true; return; }
  card.hidden = false;
  $("#ll-feeds").innerHTML = FEEDS.series.map(s => `<tr><td>${esc(s.label)}<span class="rg2">${esc(s.id)}</span></td><td class="r">${s.latest.value.toFixed(1)}${s.latest.preliminary ? tip("", "Preliminary: the Bureau of Labor Statistics revises each index for up to four months.", "prelim") : ""}</td><td>${esc(s.latest.period)}</td><td class="r">${s.yoy_pct > 0 ? "+" : ""}${s.yoy_pct.toFixed(1)}%</td></tr>`).join("");
  $("#ll-feeds-note").innerHTML = `US Bureau of Labor Statistics, the federal statistics agency, producer price indexes by industry (not seasonally adjusted). Fetched ${esc(fread(FEEDS.fetched))} (UTC) from the public API by <code>scripts/refresh_feeds.py</code>; a scheduled GitHub Action re-runs it each week and commits <a href="data/feeds.json">data/feeds.json</a> only when a figure changes. A price index is not a lead time, but both move with the same order books.`;
}

// ---------------------------------------------------------------------------------------------------------
// url, exports, wiring
// ---------------------------------------------------------------------------------------------------------
function active() { return !!window.TTFT.built && window.TTFT.mode === "engineer" && !$("#view-planner").hidden; }
function ownParams(q) {
  if (S.proj !== PLAN_ID) q.set("proj", S.proj); else q.delete("proj");
  if (S.view !== "supply") q.set("view", S.view); else q.delete("view");
  const p = project(); if (p && S.allow[p.id] != null) q.set("al", S.allow[p.id]); else q.delete("al");
  q.delete("v"); return q;
}
function writeUrl() {
  if (!window.TTFT.built) return;
  const q = ownParams(new URLSearchParams(location.search));
  history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : ""));
}
function viewLink() { const q = ownParams(new URLSearchParams(location.search)); q.set("m", "e"); return `${location.origin}${location.pathname}?${q}#orders`; }
function readUrl() {
  const q = new URLSearchParams(location.search);
  const pr = q.get("proj"); if (pr && (pr === PLAN_ID || D.projects.some(p => p.id === pr))) S.proj = pr;
  const v = q.get("view"); if (v && VIEWS[v]) S.view = v;
  const al = Number(q.get("al")); if (q.has("al") && isFinite(al) && S.proj !== PLAN_ID) S.allow[S.proj] = Math.max(0, Math.min(52, Math.round(al)));
}
function download(name, text, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); toast(`${name} downloaded`); }
let toastT = 0; function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2200); }
async function copy(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast(done); } catch (e2) { toast("Copy is blocked in this browser"); } ta.remove(); } }
function registerCsv(reg) {
  const rows = reg.kind === "public"
    ? [["project", "package", "group", "lead_weeks_low", "lead_weeks_high", "required_on_site", "latest_order_at_long_lead", "latest_order_at_short_lead", "margin_weeks_at_long_lead", "status", "lead_time_source", "lead_time_read"], ...reg.rows.map(r => [reg.title, r.name, r.group, r.low, r.high, iso(r.need), r.status === "public" ? "" : iso(r.orderBy), r.status === "public" ? "" : iso(r.orderLast), r.status === "public" ? "" : Math.round(r.margin), STATUS[r.status][1], val(r.lead.value).source_url, val(r.lead.value).accessed])]
    : [["project", "package", "lead_weeks", "order_by", "arrives", "needed_by", "float_weeks", "status"], ...reg.rows.map(r => [reg.title, r.name, Math.round(r.weeksLead), iso(r.order), iso(r.arrive), iso(r.need), Math.round(r.float), STATUS[r.status][1]])];
  return rows.map(r => r.map(csvCell).join(",")).join("\n") + "\n";
}
function linesCsv() { const ls = S.lines.length ? S.lines : [{ line: "PO-0001", package: "mv_swgr", description: "Medium-voltage switchgear, lineup A", supplier: "Supplier name", po_date: "2026-01-15", promised_ex_works: "2027-02-01", forecast_ex_works: "2027-02-15", transit_days: 14, need_on_site: "2027-04-01" }]; return [LINE_COLS, ...ls.map(l => LINE_COLS.map(c => l[c] ?? ""))].map(r => r.map(csvCell).join(",")).join("\n") + "\n"; }

function setProject(id) { S.proj = id; loadLines(); if (S.proj === PLAN_ID && (S.example || (!S.lines.length && stored() == null)) && window.TTFT.built) { S.lines = exampleLines(buildRegister()); S.example = true; } render(); writeUrl(); }

function bind() {
  const sel = $("#ll-proj");
  sel.innerHTML = `<option value="${PLAN_ID}">Your plan, from the steps above</option><optgroup label="Public projects, modelled from public facts">${D.projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.developer)})</option>`).join("")}</optgroup>`;
  sel.addEventListener("change", () => setProject(sel.value));
  $("#ll-view").addEventListener("click", (e) => { const b = e.target.closest("button[data-v]"); if (!b) return; S.view = b.dataset.v; render(); writeUrl(); });
  $("#ll-al").addEventListener("input", () => { const p = project(); if (!p) return; S.allow[p.id] = Number($("#ll-al").value); if (S.example) S.lines = exampleLines(buildRegister()); render(); writeUrl(); });
  $("#ll-lines").addEventListener("change", (e) => { const inp = e.target.closest(".ll-date"); if (!inp || !/^\d{4}-\d{2}-\d{2}$/.test(inp.value)) return; const l = S.lines.find(x => x.line === inp.dataset.line); if (l) { l.forecast_ex_works = inp.value; saveLines(); render(); } });
  $("#ll-ex").addEventListener("click", () => { S.lines = exampleLines(buildRegister()); S.example = true; saveLines(); render(); });
  $("#ll-clear").addEventListener("click", () => { S.lines = []; S.example = false; saveLines(); render(); });
  $("#ll-file").addEventListener("change", async (e) => { const f = e.target.files[0]; if (!f) return; try { S.lines = importCsv(await f.text()); S.example = false; saveLines(); render(); toast(`${S.lines.length} order lines loaded`); } catch (err) { toast(err.message); } e.target.value = ""; });
  for (const b of document.querySelectorAll("[data-ll-pick]")) b.addEventListener("click", () => $("#ll-file").click());
  $("#ll-x-reg").addEventListener("click", () => download(`long-lead-register-${S.proj}.csv`, registerCsv(buildRegister()), "text/csv"));
  $("#ll-x-lines").addEventListener("click", () => download(S.lines.length ? `order-lines-${S.proj}.csv` : "order-lines-template.csv", linesCsv(), "text/csv"));
  $("#ll-x-json").addEventListener("click", () => { const reg = buildRegister(); download(`long-lead-${S.proj}.json`, JSON.stringify(briefData(reg, S.lines.map(l => lineCalc(l, reg))), null, 1), "application/json"); });
  $("#ll-copy").addEventListener("click", () => { const reg = buildRegister(); copy(briefText(reg, S.lines.map(l => lineCalc(l, reg))), "Brief copied"); });
  $("#ll-prompt").addEventListener("click", () => { const reg = buildRegister(), calc = S.lines.map(l => lineCalc(l, reg));
    copy(`You are helping a supply chain team write this week's long-lead risk report for a data center project. Use only the data below. Write a short report for the project team: what changed, the three lines to act on and why, and one question for each supplier that is slipping. Do not invent dates, suppliers or numbers. Say plainly where the data is modelled or is an example.\n\nDATA (JSON):\n${JSON.stringify(briefData(reg, calc), null, 1)}`, "Prompt and data copied"); });
  $("#ll-link").addEventListener("click", () => { writeUrl(); copy(viewLink(), "Link to this view copied"); });
  const refresh = () => { if (!window.TTFT.built) return; if (S.proj === PLAN_ID && S.example) S.lines = exampleLines(buildRegister()); else if (S.proj === PLAN_ID && !S.lines.length && stored() == null) { S.lines = exampleLines(buildRegister()); S.example = true; } render(); };
  document.addEventListener("ttft:plan", refresh);
  document.addEventListener("ttft:results", () => { refresh(); writeUrl(); });
}

function fromPack() {
  const P = window.TTFT.pack, j = P.json;
  if (!Array.isArray(j.packages) || !Array.isArray(j.projects)) throw new Error("the data pack has no long-lead packages");
  const packages = j.packages.map(p => { const v = P.byId.get(p.value); if (!v) throw new Error(`missing pack value ${p.value}`); return { id: p.id, name: p.name, group: p.trade, task: p.task || null, value: p.value, low: v.weeks_low, high: v.weeks_high, open_high: !!v.weeks_open }; });
  const reads = [...new Set(packages.map(p => P.byId.get(p.value).accessed))].sort();
  return { packages, projects: j.projects, developerNote: j.developer_note || "the developer", readLabel: reads.length === 1 ? fread(reads[0]) : `${fread(reads[0])} to ${fread(reads[reads.length - 1])}` };
}
async function boot() {
  if (booted) return; booted = true;
  try { D = fromPack(); } catch (e) { console.error(e); $("#ll-error").hidden = false; $("#ll-beg").hidden = true; return; }
  try { const b = await fetch("data/feeds.json", { cache: "no-cache" }); FEEDS = b.ok ? await b.json() : null; } catch (e) { FEEDS = null; }
  readUrl(); bind(); loadLines();
  window.TTFT.longlead = { get state() { return S; }, get data() { return D; }, register: buildRegister, brief: () => { const reg = buildRegister(); return briefText(reg, S.lines.map(l => lineCalc(l, reg))); }, lines: () => { const reg = buildRegister(); return S.lines.map(l => lineCalc(l, reg)); }, setProject, viewLink, ready: true };
  render();
  // example rows are always rebuilt from the plan on screen, never reused from an earlier plan
  if (window.TTFT.built) { if (S.proj === PLAN_ID && (S.example || (!S.lines.length && stored() == null))) { S.lines = exampleLines(buildRegister()); S.example = true; } render(); }
  const q = new URLSearchParams(location.search);
  if (HASH0 === "#orders" || location.hash === "#orders" || q.has("proj") || q.has("view") || q.get("v") === "longlead") { if (window.TTFT.mode !== "engineer") window.TTFT.setMode("engineer"); setTimeout(() => { const o = $("#orders"); if (o && o.offsetParent) o.scrollIntoView({ block: "start" }); }, 400); }
  document.dispatchEvent(new Event("ttft:longlead"));
}
if (window.TTFT && window.TTFT.ready) boot(); else document.addEventListener("ttft:ready", boot);
