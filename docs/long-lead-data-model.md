# Long-lead data model

The order book inside the planner ("What has to be ordered, and when") is a small procurement tracker. This page says what it stores, how each figure is worked out, and how the same layout would sit in a company database. The SQL is in `scripts/sql/long_lead_schema.sql`; it was run on SQLite, and its comments say what changes for PostgreSQL.

## The tables

| Table | One row is | Key columns |
|---|---|---|
| `project` | a project or phase | `handover_date`, `commissioning_allowance_weeks`, `rent_per_week_usd` |
| `package` | a kind of long-lead equipment | `name`, `trade` |
| `lead_time_ref` | a market lead time read from a source | `low_weeks`, `high_weeks`, `source_url`, `read_date` |
| `supplier` | a supplier | `name` |
| `order_line` | one purchase order line | `po_date`, `promised_ex_works`, `forecast_ex_works`, `transit_days`, `need_on_site` |
| `supplier_update` | one change to a forecast date | `reported_on`, `forecast_ex_works` |

A date is kept once. Float and slip are never typed in; the view `order_line_status` works them out, so a dashboard, a weekly report and a one-off question all read the same numbers.

## The figures

- Required on site = handover date less the commissioning allowance. The default allowance is the planner's Level 3 to Level 5 commissioning time for a 100 MW hall, 21 weeks. It leaves out the time to set and connect each unit, so real need dates are earlier.
- Latest order date = required on site less the lead time, at the long end and at the short end of the range.
- Margin today = weeks from today to required on site, less the lead time. Below zero at the short end means the package cannot be bought new and still arrive, so it has to be on order, reserved or in stock already. That is a statement about the market, not about any one buyer.
- Slip = forecast ex-works less promised ex-works, in days.
- Float = need on site less forecast arrival (forecast ex-works plus transit), in days. Red is below zero; amber is under 28 days.
- Rent at risk = weeks late times rent per week. For a project it is the worst late line, not the sum, because late lines overlap. Rent per week is the contract value over the base term divided by the term and by 52.18. It is an average, with the yearly escalator inside it.

For "Your plan" the page does not use an allowance. Order, arrival and need dates and float come from the planner's critical-path calculation, so the register and the Gantt chart always agree.

## The files

- `data/pack.json`: the planner's data pack. `packages` lists the 14 long-lead packages and points each at a lead-time value; `projects` lists the named projects and points each fact at a value. Every value has its source, the date it was published and the date it was read. A read date changes only when the page is read again.
- `data/feeds.json`: producer price indexes from the US Bureau of Labor Statistics public API, written by `scripts/refresh_feeds.py`. A scheduled GitHub Action (`.github/workflows/refresh-feeds.yml`) re-runs the script each week and commits the file only when a figure changed.
- Order lines live in the browser only. The page reads and writes a CSV with these columns: `line, package, description, supplier, po_date, promised_ex_works, forecast_ex_works, transit_days, need_on_site`. Dates are written YYYY-MM-DD. Nothing typed or loaded there leaves the device.

Both JSON files sit at fixed addresses on the site, so Excel Power Query or Power BI can read them with "From Web".

## What is real and what is not

- Lead times and project facts are read from public pages and dated.
- Registers for named projects are models built from those public facts. They are not the developer's schedule, and the page has no access to anyone's orders. The site is independent of every company it names.
- The example order lines are invented and say so on screen. Loading a CSV replaces them.
- The three views (Supply chain, Project team, Executive) are links. On a public page that is a convenience, not access control. In a company system the same views would sit behind sign-in with access set per project.
- "Copy as AI prompt" copies the page's own data as JSON with instructions. The page does not call an AI service.
