// Time to First Token: exports that leave the page. Excel, CSV and JSON in one tidy layout (one table per
// subject, one row per thing, snake_case headers, ISO dates) so they drop straight into Power BI or SQL;
// and the two PDFs, drawn in the browser so nobody waits on an email.

// ---------------------------------------------------------------------------------------------------------
// CSV and Excel
// ---------------------------------------------------------------------------------------------------------
export function csvCell(v) { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
export function toCsv(table) { return [table.columns, ...table.rows].map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n"; }
// one flat file for people who want a single CSV: every table stacked, with the table name in the first column
export function toFlatCsv(tables) {
  const out = [["table", "row", "field", "value"]];
  for (const t of tables) t.rows.forEach((r, i) => t.columns.forEach((c, j) => { if (r[j] !== "" && r[j] != null) out.push([t.name, i + 1, c, r[j]]); }));
  return out.map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
export function toJson(tables, meta) {
  const o = { ...meta, tables: {} };
  for (const t of tables) o.tables[t.name] = t.rows.map(r => Object.fromEntries(t.columns.map((c, i) => [c, r[i] ?? null])));
  return JSON.stringify(o, null, 1);
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files) { // stored (no compression): small, simple, and every spreadsheet program reads it
  const enc = new TextEncoder(); const parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === "string" ? enc.encode(f.data) : f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, 0, true); h.setUint16(12, 0x21, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name); off += 30 + name.length + data.length;
  }
  const csize = central.reduce((a, b) => a + b.length, 0);
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
const xe = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const colName = (i) => { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
export function toXlsx(tables) {
  const sheet = (t) => {
    const all = [t.columns, ...t.rows];
    const widths = t.columns.map((c, i) => Math.min(60, Math.max(10, ...all.slice(0, 200).map(r => String(r[i] ?? "").length + 2))));
    const rows = all.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => { const ref = colName(ci) + (ri + 1); if (v === "" || v == null) return ""; if (ri > 0 && typeof v === "number" && isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`; if (ri > 0 && typeof v === "boolean") return `<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`; return `<c r="${ref}" t="inlineStr"${ri === 0 ? ' s="1"' : ""}><is><t xml:space="preserve">${xe(v)}</t></is></c>`; }).join("")}</row>`).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData><autoFilter ref="A1:${colName(t.columns.length - 1)}${all.length}"/></worksheet>`;
  };
  const files = [
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables.map((t, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${tables.map((t, i) => `<sheet name="${xe(t.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((t, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${tables.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>` },
    ...tables.map((t, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheet(t) })),
  ];
  return zip(files);
}
export function saveBlob(name, blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800); }

// ---------------------------------------------------------------------------------------------------------
// order lines carried inside a link (so a shared link reopens the same loaded orders)
// ---------------------------------------------------------------------------------------------------------
const b64u = (bytes) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (s) => { const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/")); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
export async function packLines(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream !== "undefined") { try { const buf = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer(); return "z" + b64u(new Uint8Array(buf)); } catch (e) { /* fall through */ } }
  return "j" + b64u(raw);
}
export async function unpackLines(s) {
  if (!s) return null;
  try {
    const bytes = unb64u(s.slice(1));
    if (s[0] === "z") { const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer(); return JSON.parse(new TextDecoder().decode(buf)); }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) { return null; }
}

// ---------------------------------------------------------------------------------------------------------
// PDFs (jsPDF, loaded only when someone asks for a PDF)
// ---------------------------------------------------------------------------------------------------------
let pdfLib = null;
function loadPdf() {
  if (pdfLib) return pdfLib;
  pdfLib = new Promise((res, rej) => { if (window.jspdf) return res(window.jspdf.jsPDF); const s = document.createElement("script"); s.src = new URL("./vendor/jspdf/jspdf.umd.min.js", import.meta.url).href; s.onload = () => res(window.jspdf.jsPDF); s.onerror = () => { pdfLib = null; rej(new Error("The PDF library did not load")); }; document.head.appendChild(s); });
  return pdfLib;
}
const INK = [23, 24, 27], INK2 = [69, 71, 77], MUTED = [117, 116, 110], LINE = [227, 223, 213], ACCENT = [30, 92, 79], ACCENT2 = [47, 154, 126], OXIDE = [180, 71, 27], AMBER = [201, 154, 58], PAPER = [244, 242, 236], SOFT = [227, 238, 233];
const RAG = { red: OXIDE, amber: AMBER, green: ACCENT2, grey: [169, 166, 156] };
const clean = (s) => String(s ?? "").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[^\x00-\xFF]/g, "");

class Doc {
  constructor(JsPDF, o = {}) { this.d = new JsPDF({ unit: "pt", format: "letter", orientation: o.landscape ? "landscape" : "portrait" }); this.W = this.d.internal.pageSize.getWidth(); this.H = this.d.internal.pageSize.getHeight(); this.M = 48; this.y = this.M; this.foot = o.foot || ""; this.head = o.head || ""; this.pages = 1; }
  get cw() { return this.W - 2 * this.M; }
  font(size, style = "normal", color = INK) { this.d.setFont("helvetica", style); this.d.setFontSize(size); this.d.setTextColor(...color); }
  text(s, x, y, o = {}) { this.font(o.size || 10, o.style, o.color); const lines = o.w ? this.d.splitTextToSize(clean(s), o.w) : [clean(s)]; this.d.text(lines, x, y, { align: o.align || "left", lineHeightFactor: o.lh || 1.35 }); return y + lines.length * (o.size || 10) * (o.lh || 1.35); }
  para(s, o = {}) { this.need((o.size || 10) * 2.8); this.y = this.text(s, o.x ?? this.M, this.y + (o.size || 10), { w: o.w ?? this.cw, ...o }) - (o.size || 10) + (o.gap ?? 8); }
  rule(y = this.y, color = LINE) { this.d.setDrawColor(...color); this.d.setLineWidth(0.7); this.d.line(this.M, y, this.W - this.M, y); }
  rect(x, y, w, h, color, r = 0) { this.d.setFillColor(...color); r ? this.d.roundedRect(x, y, w, h, r, r, "F") : this.d.rect(x, y, w, h, "F"); }
  need(h) { if (this.y + h > this.H - this.M - 18) this.page(); }
  page() { this.d.addPage(); this.pages++; this.y = this.M + (this.head ? 18 : 0); }
  section(eyebrow, title) { this.need(70); this.y += 6; this.text(eyebrow.toUpperCase(), this.M, this.y + 8, { size: 8, style: "bold", color: ACCENT2 }); this.d.setCharSpace(0); this.y = this.text(title, this.M, this.y + 30, { size: 19, color: INK }) - 10; this.d.setFont("helvetica", "normal"); }
  kpis(cells, h = 58) { this.need(h + 10); const n = cells.length, w = this.cw / n; this.d.setDrawColor(...LINE); this.d.setLineWidth(0.7); this.d.roundedRect(this.M, this.y, this.cw, h, 6, 6, "S");
    cells.forEach(([a, b, c], i) => { const x = this.M + i * w; if (i) this.d.line(x, this.y, x, this.y + h); this.text(a, x + 10, this.y + 15, { size: 7.5, color: MUTED, w: w - 16 }); this.text(b, x + 10, this.y + 35, { size: 14, style: "bold", color: i === 0 ? ACCENT : INK }); if (c) this.text(c, x + 10, this.y + 48, { size: 7, color: MUTED, w: w - 16 }); });
    this.y += h + 14; }
  // cols: [{t, w (share), align, rag}] rows: arrays of strings; a cell may be {t, rag, bold}
  table(cols, rows, o = {}) {
    const size = o.size || 8.5, pad = 5, total = cols.reduce((a, c) => a + c.w, 0), ws = cols.map(c => c.w / total * this.cw);
    const header = () => { this.rect(this.M, this.y, this.cw, 18, PAPER, 3); let x = this.M; cols.forEach((c, i) => { this.text(c.t, c.align === "right" ? x + ws[i] - pad : x + pad, this.y + 12, { size: 7.5, style: "bold", color: MUTED, align: c.align }); x += ws[i]; }); this.y += 18; };
    this.need(40); header();
    for (const r of rows) {
      const cells = r.map((c, i) => { const o2 = typeof c === "object" && c ? c : { t: c }; this.font(size, o2.bold ? "bold" : "normal"); return { ...o2, lines: this.d.splitTextToSize(clean(o2.t), ws[i] - 2 * pad - (o2.rag ? 10 : 0)) }; });
      const h = Math.max(...cells.map(c => c.lines.length)) * size * 1.3 + 8;
      if (this.y + h > this.H - this.M - 18) { this.page(); header(); }
      let x = this.M; cells.forEach((c, i) => { const al = cols[i].align; if (c.rag) { this.d.setFillColor(...(RAG[c.rag] || RAG.grey)); this.d.circle(x + pad + 3, this.y + 10, 3, "F"); }
        this.font(size, c.bold ? "bold" : "normal", c.color || INK); this.d.text(c.lines, al === "right" ? x + ws[i] - pad : x + pad + (c.rag ? 10 : 0), this.y + 12.5, { align: al || "left", lineHeightFactor: 1.3 }); x += ws[i]; });
      this.y += h; this.d.setDrawColor(...LINE); this.d.setLineWidth(0.5); this.d.line(this.M, this.y, this.W - this.M, this.y);
    }
    this.y += 12;
  }
  finish() { const n = this.d.getNumberOfPages(); for (let i = 1; i <= n; i++) { this.d.setPage(i); this.d.setDrawColor(...LINE); this.d.setLineWidth(0.5); this.d.line(this.M, this.H - this.M + 6, this.W - this.M, this.H - this.M + 6); this.text(this.foot, this.M, this.H - this.M + 20, { size: 7, color: MUTED, w: this.cw - 60 }); this.text(`${i} of ${n}`, this.W - this.M, this.H - this.M + 20, { size: 7, color: MUTED, align: "right" }); if (this.head && i > 1) this.text(this.head, this.M, this.M - 6, { size: 7.5, color: MUTED }); } return this.d; }
}

const musd = (x) => x >= 1000 ? `$${(x / 1000).toFixed(x >= 10000 ? 0 : 1)}B` : x >= 10 ? `$${x.toFixed(0)}M` : `$${x.toFixed(1)}M`;
const midv = (r) => (r[0] + r[1]) / 2;

// The feasibility study for the plan on screen. ctx: { R, inp, pack, still (canvas or null), labels, reg (plan register), whatSets, link, fmtMonth, addMonths }
export async function studyPdf(ctx) {
  const JsPDF = await loadPdf(); const { R, inp, pack, reg, labels: Lb } = ctx; const fm = ctx.fmtMonth, am = ctx.addMonths;
  const made = new Date().toISOString().slice(0, 10);
  const D = new Doc(JsPDF, { head: `Feasibility study: ${inp.mw} MW, ${Lb.state}`, foot: `Time to First Token, an independent student project. Data pack ${pack.json.version}. A planning study from public, dated sources: not a quote, and not affiliated with any developer named in it.` });
  // ---- cover ----
  D.rect(0, 0, D.W, 300, PAPER);
  if (ctx.still) { try { const iw = D.W, ih = iw * ctx.still.height / ctx.still.width; D.d.addImage(ctx.still.toDataURL("image/jpeg", 0.9), "JPEG", 0, 300 - ih > 0 ? 0 : 300 - ih, iw, ih); } catch (e) { /* the cover works without the picture */ } }
  D.rect(0, 300, D.W, 1, LINE);
  D.text("FEASIBILITY STUDY", D.M, 338, { size: 8.5, style: "bold", color: ACCENT2 });
  D.text(`${inp.mw} MW AI data center, ${Lb.state}`, D.M, 372, { size: 26 });
  D.text(`${Lb.power}. ${Lb.redund}. ${Lb.cool}. ${R.racks.toLocaleString("en-US")} racks at ${inp.density} kW.`, D.M, 392, { size: 10.5, color: INK2, w: D.cw });
  D.y = 416;
  D.kpis([["First token", fm(R.liveDate), `${R.firstToken.toFixed(0)} months from a ${fm(inp.start)} start`], ["Build cost", musd(midv(R.costs.site)), `Range ${musd(R.costs.site[0])} to ${musd(R.costs.site[1])}`], ["Rent a year", musd(R.lease.rentYear), `${(R.lease.share * 100).toFixed(1)}% of build cost`], ["Rent lost per month late", musd(R.lease.perMonth), "Developer's view"]], 64);
  D.text("WHAT SETS THE DATE", D.M, D.y + 10, { size: 8, style: "bold", color: MUTED }); D.y += 16;
  D.para(ctx.whatSets, { size: 12, lh: 1.45, gap: 14 });
  D.rect(D.M, D.y, D.cw, 0.7, LINE); D.y += 14;
  const rowsIn = [["Location", `${Lb.state}, ${R.iso}`], ["IT load", `${inp.mw} MW`], ["Power", Lb.power], ["Redundancy", Lb.redund], ["Cooling", `${Lb.cool}, annual PUE ${R.energy.pue.toFixed(2)}`], ["Compute", `${Lb.gpu}, ${inp.density} kW a rack`], ["Schedule", `Start ${fm(inp.start)}, target ${fm(inp.target)}`]];
  const half = D.cw / 2; rowsIn.forEach((r, i) => { const x = D.M + (i % 2) * half, y = D.y + Math.floor(i / 2) * 26; D.text(r[0], x, y + 8, { size: 7.5, color: MUTED }); D.text(r[1], x, y + 20, { size: 10, w: half - 12 }); }); D.y += Math.ceil(rowsIn.length / 2) * 26 + 8;
  D.text(`Made ${made} in the browser from the plan at`, D.M, D.H - D.M - 22, { size: 8, color: MUTED }); D.text(ctx.link.length > 110 ? ctx.link.slice(0, 107) + "..." : ctx.link, D.M, D.H - D.M - 10, { size: 8, color: ACCENT });
  // ---- schedule ----
  D.page(); D.section("Schedule", "The critical path");
  D.para(`First token lands in ${fm(R.liveDate)}, ${R.firstToken.toFixed(1)} months after the start. ${R.firstToken - R.targetMonths > 0.5 ? `That is ${Math.round(R.firstToken - R.targetMonths)} months after the ${fm(inp.target)} target.` : `That meets the ${fm(inp.target)} target.`} Dark bars set the date. Green bars are equipment on order. A thin line after a bar is spare time.`, { color: INK2 });
  const tasks = R.tasks.filter(t => t.months > 0.05); const gx = D.M + 190, gw = D.cw - 190 - 40, span = Math.max(R.end, R.targetMonths) + 1, X = (m) => gx + m / span * gw; const rh = Math.min(15, (D.H - D.y - 110) / tasks.length);
  const [sy, sm] = inp.start.split("-").map(Number); D.d.setDrawColor(...LINE); D.d.setLineWidth(0.5);
  for (let m = 0; m <= span; m++) { const abs = sy * 12 + sm - 1 + m; if (abs % 12 === 0) { D.d.line(X(m), D.y + 10, X(m), D.y + 16 + tasks.length * rh); D.text(String(Math.floor(abs / 12)), X(m) + 3, D.y + 8, { size: 7, color: MUTED }); } }
  D.y += 16; const g0 = D.y;
  tasks.forEach((t, i) => { const y = g0 + i * rh; D.text(t.label.length > 44 ? t.label.slice(0, 43) + "." : t.label, D.M, y + rh * 0.68, { size: 7.3, style: t.critical ? "bold" : "normal", color: t.critical ? INK : INK2 });
    const col = t.critical ? INK : t.wait ? [201, 214, 223] : t.lead ? ACCENT2 : [169, 166, 156]; D.rect(X(t.es), y + rh * 0.2, Math.max(1.5, X(t.ef) - X(t.es)), rh * 0.56, col, 1.5);
    if (!t.critical && t.float > 0.3 && !t.beyond) { D.d.setDrawColor(...MUTED); D.d.setLineWidth(0.6); D.d.line(X(t.ef), y + rh * 0.48, X(Math.min(span, t.ef + t.float)), y + rh * 0.48); } });
  D.d.setDrawColor(...INK); D.d.setLineWidth(0.8); D.d.line(X(R.firstToken), g0 - 4, X(R.firstToken), g0 + tasks.length * rh + 2); D.text("First token", X(R.firstToken) - 3, g0 + tasks.length * rh + 12, { size: 7, align: "right" });
  D.d.setDrawColor(...ACCENT2); D.d.setLineDashPattern([3, 2], 0); D.d.line(X(R.targetMonths), g0 - 4, X(R.targetMonths), g0 + tasks.length * rh + 2); D.d.setLineDashPattern([], 0);
  D.y = g0 + tasks.length * rh + 26;
  // ---- cost ----
  D.page(); D.section("Cost", "What it costs to build and to run");
  D.kpis([["Developer's build cost", musd(midv(R.costs.site)), "Land, building, power, cooling"], ["Tenant's GPUs, extra", musd(midv(R.costs.compute)), "Paid by the tenant"], ["Running cost a year", musd(midv(R.energy.opex)), "Steady state"], ["Water a year", R.energy.waterMgal < 0.05 ? "None" : `${R.energy.waterMgal.toFixed(R.energy.waterMgal < 1 ? 2 : 0)}M gal`, `WUE ${R.energy.wue.toFixed(2)} L per kWh`]]);
  D.table([{ t: "Line", w: 5 }, { t: "Low", w: 1.4, align: "right" }, { t: "High", w: 1.4, align: "right" }, { t: "Basis", w: 1.6 }], (R.costs.lines || []).map(l => [l.label, musd(l.lo), musd(l.hi), l.tag || "sourced"]).concat([[{ t: "Developer's build cost", bold: true }, { t: musd(R.costs.site[0]), bold: true }, { t: musd(R.costs.site[1]), bold: true }, ""]]));
  D.para(`Rent: ${musd(R.lease.rentYear)} a year on a ${R.lease.termYears}-year triple-net lease, which is ${(R.lease.share * 100).toFixed(1)}% of the build cost a year. Every month the opening date slips costs the developer about ${musd(R.lease.perMonth)} of rent.`, { color: INK2 });
  // ---- equipment ----
  D.section("Long-lead equipment", "What has to be ordered, and when");
  D.table([{ t: "Package", w: 4.2 }, { t: "Lead time", w: 1.3, align: "right" }, { t: "Order by", w: 1.5 }, { t: "Arrives", w: 1.5 }, { t: "Needed by", w: 1.5 }, { t: "Spare time", w: 1.5, align: "right" }, { t: "Status", w: 2.3 }],
    reg.rows.map(r => [{ t: r.name, bold: r.critical }, `${Math.round(r.weeksLead)} wk`, r.lab.order, r.lab.arrive, r.lab.need, r.critical ? "None" : `${Math.round(r.float)} wk`, { t: r.statusText, rag: r.rag }]));
  // ---- levers and risks ----
  const good = (R.levers || []).filter(l => l.months >= 0.5).sort((a, b) => b.months - a.months).slice(0, 6);
  D.section("Levers", "What buys months back");
  if (good.length) D.table([{ t: "Lever", w: 3.4 }, { t: "Months saved", w: 1.2, align: "right" }, { t: "Cost change", w: 1.4, align: "right" }, { t: "What it means", w: 5 }], good.map(l => [{ t: l.label, bold: true }, l.months.toFixed(0), l.cost <= -1 ? `+${musd(-l.cost)}` : l.cost >= 1 ? `-${musd(l.cost)}` : "about the same", l.desc]));
  else D.para("Nothing in the data pack moves the date for this setup.", { color: INK2 });
  if ((R.risks || []).length) { D.section("Risks", "What could move the date"); D.table([{ t: "Risk", w: 3 }, { t: "Likelihood", w: 1.6 }, { t: "Slip if it hits", w: 1.4, align: "right" }, { t: "Mitigation", w: 5 }], R.risks.map(r => [{ t: r.label, bold: true }, String(r.likelihoodLabel || "").split(":")[0], r.impact >= 0.5 ? `${r.impact.toFixed(0)} months` : "none", r.mitigation])); }
  // ---- sources ----
  D.page(); D.section("Sources", "Where the numbers come from");
  const vals = pack.json.values; const kinds = vals.reduce((a, v) => (a[v.kind] = (a[v.kind] || 0) + 1, a), {});
  D.para(`The data pack (version ${pack.json.version}) holds ${vals.length} values: ${kinds.sourced || 0} read straight off a source, ${kinds.derived || 0} worked out from sourced values, and ${kinds.assumption || 0} assumptions, labelled as such. The sources are listed below with the date each was last read. The full table, with the quoted passage for every value, is on the Data & Sources tab.`, { color: INK2 });
  const groups = new Map(); for (const v of vals) { if (!v.source_url) continue; const g = groups.get(v.source_url) || { ...v, n: 0 }; g.n++; if ((v.accessed || "") > (g.accessed || "")) g.accessed = v.accessed; groups.set(v.source_url, g); }
  D.table([{ t: "Publisher", w: 2.6 }, { t: "Source", w: 5.4 }, { t: "Published", w: 1.2 }, { t: "Read", w: 1.3 }, { t: "Values", w: 0.8, align: "right" }], [...groups.values()].sort((a, b) => a.publisher.localeCompare(b.publisher)).map(g => [g.publisher, g.source_title, String(g.published || ""), g.accessed || "", String(g.n)]), { size: 7.2 });
  return D.finish();
}

// One printable page of status for one project (or the plan). ctx: { title, where, asOf, kpis:[[label,value,sub]], rows:[{name, orderBy, lead, status, rag, note}], lines:[{line, what, supplier, promised, expected, need, slip, float, rag}], note, example }
export async function statusPdf(list) {
  const JsPDF = await loadPdf();
  const D = new Doc(JsPDF, { foot: list[0].foot });
  list.forEach((ctx, pi) => { if (pi) { D.d.addPage(); D.pages++; D.y = D.M; }
  D.text("LONG-LEAD STATUS", D.M, D.M + 4, { size: 8.5, style: "bold", color: ACCENT2 }); D.text(`As of ${ctx.asOf}`, D.W - D.M, D.M + 4, { size: 8.5, color: MUTED, align: "right" });
  D.text(ctx.title, D.M, D.M + 34, { size: 24 }); D.text(ctx.where, D.M, D.M + 50, { size: 10, color: INK2 }); D.y = D.M + 64;
  D.kpis(ctx.kpis, 60);
  D.text("ORDER-BY BOARD", D.M, D.y + 4, { size: 7.5, style: "bold", color: MUTED }); D.y += 10;
  const fits = ctx.lines.length ? 15 : 22; const rows = ctx.rows.slice(0, fits);
  D.table([{ t: "Package", w: 4.4 }, { t: "Order by", w: 1.7 }, { t: "Lead time", w: 1.5 }, { t: "Status", w: 3 }], rows.map(r => [{ t: r.name, bold: r.rag === "red" }, { t: r.orderBy, bold: true }, r.lead, { t: r.status, rag: r.rag }]), { size: 8 });
  if (ctx.rows.length > rows.length) D.para(`${ctx.rows.length - rows.length} more packages are on track and left off this page; the export has all of them.`, { size: 7.5, color: MUTED });
  if (ctx.lines.length) {
    D.text(`ORDERS TO ACT ON${ctx.example ? " (EXAMPLE ROWS, INVENTED)" : ""}`, D.M, D.y + 4, { size: 7.5, style: "bold", color: MUTED }); D.y += 10;
    D.table([{ t: "Order", w: 3.6 }, { t: "Supplier", w: 1.8 }, { t: "Promised", w: 1.5 }, { t: "Now expected", w: 1.6 }, { t: "Needed by", w: 1.5 }, { t: "Slip", w: 1.3 }, { t: "Float", w: 1.9 }], ctx.lines.slice(0, 6).map(l => [`${l.line} ${l.what}`, l.supplier, l.promised, l.expected, l.need, l.slip, { t: l.float, rag: l.rag }]), { size: 7.6 });
  }
  if (D.y < D.H - D.M - 60) D.para(ctx.note, { size: 7.8, color: MUTED });
  });
  return D.finish();
}
