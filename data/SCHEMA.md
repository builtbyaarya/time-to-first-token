# Data pack schema (data/pack.json)

Every number the planner or the report uses lives here. No value without a source.

{
  "version": "2026.12.06",                   // the date of the newest research pass
  "accessed": "2026-12-06",                  // the newest read date in the pack
  "values": [
    {
      "id": "lead_lpt_months",                 // snake_case, unique
      "label": "Large power transformer lead time",
      "category": "lead_time | interconnection | permit | construction | commissioning | capex | opex | energy | cooling | compute | lease | risk | context | project",
      "value": 30,                             // central value used in calculations (number)
      "low": 24, "high": 48,                   // optional range; if given, UI shows "range"
      "unit": "months",
      "kind": "sourced | derived | assumption", // sourced = read off the source; derived = arithmetic on sourced values (say how in note); assumption = ours, labelled in UI
      "scope": "US",                           // or ISO/state code, e.g. "ERCOT", "VA"
      "source_title": "...",
      "source_url": "https://...",             // the exact page/PDF; must resolve
      "publisher": "U.S. Department of Energy",
      "published": "2025-04",                  // YYYY or YYYY-MM or YYYY-MM-DD; "undated" or "n.d." where the page gives none
      "accessed": "2026-10-24",
      "quote": "<= 15 words from the source showing the number",
      "note": "how the value was read or derived"
    }
  ]
}

Added in 2026.12.06:

- `reads`: how many sourced and derived values carry each read date. A value's `accessed` date moves only when its page was opened again and the quoted passage the value rests on was still there, word for word; the dated logs are `data/research/reread_*.json`.
- Lead-time values may carry `weeks_low`, `weeks_high` and `weeks_open` (the range in weeks as the source gives it).
- Category `project`: a public fact about a named project. `value` is 0 and the fact is in `text`.
- `packages`: the 14 long-lead packages of the order book. Each has `id`, `name`, `trade`, `value` (the id of its lead-time value) and `task` (the planner task it belongs to, or null).
- `projects`: the named public projects. Each has `delivery` (label, quarter, date), `contract_busd`, `term_years`, `facts` (label, value, id of the pack value) and `public_status`.
- `developer_note`: the few words that say what the named developer is.
