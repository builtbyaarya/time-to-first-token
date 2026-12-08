# Changelog

## 3.0.1, 8 December 2026

- Levers include hybrid and bridge power on reciprocating gas engines next to the chosen plant. Default plan: hybrid on engines is 40.5 months (15.3 sooner) for about $158M more; engines arrive in about 15 months against about three years for new turbines.
- Vera Rubin is named NVL72 (72 Rubin GPUs, 144 GPU dies), NVIDIA's current name; it was announced as NVL144.
- The commissioning allowance note states its real default (the planner's Level 3 to Level 5 testing time) instead of a wrong figure.

## 3.0.0, 8 December 2026

- App shell: left navigation on wide screens, with Docs and Changelog pages.
- 3D site drawn from a site plan: every yard in its own zone with clearances, the solar field on its own set-back plot, the power line ending on the substation gantry, and an automated check that fails if any two footprints intersect.
- Section view shows three labelled data halls with rack rows in hot and cold aisles and the electrical rooms beside them.
- The build plays as a calm construction time-lapse: site prep, foundations, structure, then equipment arriving yard by yard.
- Long-lead equipment is its own tab: an order-by board with one line per package, delivery performance with promised, now expected and needed-by markers, a portfolio view, and team views for supply chain, project team, executive and finance.
- Share links reopen the same project, view, filters and loaded orders. Exports: Excel, CSV and JSON in one tidy layout, a one-page status PDF, and a feasibility study PDF made in the browser.
- Data pack 2026.12.08: 289 values. The register grows from 14 to 17 packages (smaller substation transformers, pad-mount loop switches, dry-type transformers), each from the same Terrapin lead-time table, re-read on 8 December. River Bend re-checked against Hut 8's own releases: tenant and backstop added, the Q2 2027 first-hall target confirmed in the Q3 2026 results. Each package now carries a one-line description and example makers.
- Critical path: the utility wait is treated as a floor, so transformers carry their real spare time instead of showing as critical. The chart has plain bar styles and a legend.

## 2.3.0, 7 December 2026

One product instead of two tabs, on a re-read data pack. Data pack 2026.12.06: 284 values (191 sourced, 75 derived, 18 assumptions).

One page. The Long-lead tab is gone and its contents sit in the Planner, below the cost model, under "What has to be ordered, and when": the register, the order tracker, the supplier table, the three views and the weekly brief. The flow now reads plan the site, see what has to be ordered when, track the orders, share the right view. Beginner mode gets a short "Order first" card with the three tightest orders. The price watch moved to Data & Sources. The 14 lead times and the four public projects moved into the data pack, so every figure on the page comes from one file. Links from 2.2.0 still open the same project and view.

Data. 146 of the 266 sourced and derived values now carry a read date of 6 December 2026: for 94 the page was fetched again and the quoted passage the value rests on was still there word for word, 25 were updated and 27 are new. The other 120 keep their earlier read date, and Data & Sources shows the date on every row. Twelve values whose quoted passage was found but is only loosely tied to the figure (chart readings and the like) were left on their earlier date. The 18 assumptions have no source to re-read. What moved:

- Electrical lead times now come from Terrapin Construction Group's November 2026 pages: medium-voltage switchgear 52 to 80 weeks, modular UPS 40 to 60, diesel standby generators 62 to 82, gas generator sets 54 to 78. These orders start earlier and have less float, but none of them is on the critical path of the default plan.
- Industrial electricity prices for 18 states and the US average are the US Energy Information Administration's September 2026 figures (Texas 6.99 cents per kWh). The gas price is the 2027 Henry Hub forecast from the November 2026 Short-Term Energy Outlook, $2.88 per MMBtu.
- Hut 8's leases: Beacon Point Phase 1 ($9.8 billion, 352 MW of IT load), Phase 2 and the 200 MW in-house build ($7.2 billion over 18 years) are in the pack beside River Bend.
- The default start month is December 2026.

Results. The default 100 MW Texas plan is still 55.8 months, because large power transformers and the utility wait still set the date and neither figure moved. First token is now August 2031 only because the start month moved by one. Build cost ($1,462M to $1,762M) and rent ($190.5M a year) are unchanged; running costs follow the new energy prices.

The 3D site. More colour and a cleaner finish in the same style: green transformers, amber generators, teal CDUs, a warm return pipe beside the blue supply pipe, and a light metal finish on steel.

Checked before release: 216 automatic checks at laptop and phone size (the page against the command-line model for five plans, every long-lead figure against the data pack, every export, view and link) and three independent audits of the numbers, the page and the documents.

## 2.2.0, 7 December 2026

A third tab, Long-lead, added on top of the planner. The planner, its data pack (2026.11.13) and every result are unchanged: the default 100 MW Texas plan is still 55.8 months.

Long-lead risk. Pick "Your plan" and the tab lists each long-lead package with its order date, arrival, need date and float, taken from the planner's own critical path. Pick a public project and it works backwards from the published delivery quarter: required on site, the latest order date at each end of the market lead-time range, and which packages can no longer be bought new and still arrive. Four projects are included from Hut 8's public releases (Hut 8 builds AI data center campuses and leases them): River Bend, Beacon Point Phase 1 and Phase 2, and the 200 MW in-house build announced on 1 December 2026. These are models from public facts, not the company's data, and the site is independent of it.

Order tracker. One row per order line: promised and forecast ex-works dates, slip, float against the need date, and the rent at risk if it lands late. Forecast dates can be edited on the page, a CSV can be loaded and saved, and a supplier table shows on-time share and average slip. The example rows are invented and labelled.

Views and sharing. Supply chain, Project team and Executive views, each a link that opens on the same project and view.

Brief. A weekly brief written by fixed rules from the tables, with a button that copies the same data as JSON with instructions for an AI assistant.

Data. `data/longlead.json`: 14 lead times and the project facts, read on 6 December 2026 (Terrapin Construction Group's November 2026 lead-time pages, Wood Mackenzie's survey, Hut 8's releases). `data/feeds.json`: five producer price indexes from the US Bureau of Labor Statistics, refreshed weekly by a GitHub Action that needs no keys. `docs/long-lead-data-model.md` and `scripts/sql/long_lead_schema.sql` give the tables and the queries.

Checked before release: 98 side-by-side comparisons of the old and new site (text, numbers, links and screenshots at laptop and phone size) and 135 checks of the new tab.

## 2.1.0, 13 November 2026

Climate-aware cooling and finished sourcing. Data pack 2026.11.13: 257 values (169 sourced, 70 derived, 18 assumptions).

Cooling follows the weather. PUE and water use are now worked out hour by hour from a typical year of weather for each state (NREL TMY3, 8,760 hours, one station per state), through the heat path rack loop, CDU, facility loop, chiller with a free-cooling plate exchanger, and dry coolers or towers. The chiller runs only in the hours the outdoor air cannot do the job. This fixes the old result that dry coolers used less power than towers in every state: towers now save power everywhere and most in hot or humid states (Arizona, Texas, Tennessee, Georgia), and dry coolers save water. Every temperature, approach, fan, pump and chiller figure is sourced (Vertiv, ASHRAE, API Heat Transfer, a University of Stuttgart study of makers' data, Kelvion, ASHRAE 90.1). Engineer mode shows chiller hours, annual PUE and WUE, and two inputs: coolant supply temperature (17 to 45 C, default 32) and the dry cooler or tower approach. Beginner mode shows the resulting PUE and water use. The study has a new Climate and cooling section.

Air can be compared. The DGX B200, NVIDIA's air-cooled system (14.3 kW each, 2 to 4 a rack), is in the pack, so air is selectable at 50 kW a rack or less.

Vera Rubin rack power is marked uncertain: NVIDIA has not published a figure, and second-hand reports run from 120 to 230 kW.

Cooling lead times per equipment type (Terrapin Construction Group, November 2026) replace the single 42-week average: air-cooled chillers, water-cooled chillers, dry coolers, towers, CDUs and fan walls each have their own order in the schedule. A tower plant costs more than a dry-cooler plant, added to the mechanical line.

Sources. Three values that were read through a site quoting another now cite the original (JLL's 2026 outlook for the grid wait and the global cost per MW, Cushman & Wakefield's 2026 cost guide for the 21% rise). Nine assumptions carry a clearer note, five with a context page. Old share links still work.

## 2.0.0, 11 November 2026

A new page and three model fixes. Data pack 2026.11.11: 216 values (141 sourced, 57 derived, 18 assumptions).

The page. A welcome screen where you pick Beginner or Engineer; a slim top bar with the mode switch, Planner and Data & Sources tabs, and a Share menu (copy link, CSV, JSON, share card, and the feasibility study request). The planner is a guided flow of seven steps that each close to a one-line summary, then a Build it button that runs the plan and plays the 3D build. Each step moves on by itself once a choice is made. Beginner sees the first-output date, the months, the build cost and one sentence on what sets the date. Engineer sees, in order: first token with the key landlord figures (rent a year, rent lost per month late, the tenant's GPUs); the full critical path with complete task names; the cost model as a balance sheet (what the developer builds, what it earns, what the tenant pays) with low, mid, high and a running total, plus energy and water; and an Explore section with a look-up box that finds any figure in the plan, and tabs for levers, stress tests, risks and the developer view. Every derived or sourced tag opens a small box saying how the value was worked out and where it came from. Data & Sources is now a searchable page of every value with its source. New look: warm paper, one spruce accent, Instrument Serif with IBM Plex Sans served from the site. Old share links still work; inputs outside the new rules are brought inside them with a note.

Landlord view. GPUs moved out of the headline cost into a tenant's line. New developer view: build cost, rent per year, rent as a share of build cost and rent lost per month of delay, with rent from Hut 8's River Bend and Beacon Point lease releases ($1.86M to $1.91M per MW a year) and River Bend's $3.25B construction notes as the check case (14.4% a year).

Rack density sets the cooling. Density is bounded to each rack's published range; air cooling is off above the Uptime Institute's 50 kW ceiling and for racks NVIDIA sells liquid cooled only (all three in the pack). Liquid halls send about 10% of heat to air (Lenovo; 15% in Vertiv's datasheet), sized as 500 kW fan walls (Vertiv), with their own order in the schedule.

Cooling numbers. PUE and WUE now come from LBNL's 2024 report, Figure 4.4, for each exact design: liquid with dry coolers 1.09 and no water; liquid with towers 1.13 and 1.96 L/kWh; air on air-cooled chillers 1.59 and about 0.05 L/kWh. Construction capex now uses Turner & Townsend's 2026-27 range for advanced US AI facilities, $14 to $16 per watt, in place of the wider $8.9M to $23.3M per MW for construction (land keeps the old source). First-output dates are unchanged (the default 100 MW Texas plan is still 55.8 months); build cost, PUE and water change. The feasibility study generator (`scripts/make_report.py`) uses the new model and describes the landlord split.

## 1.1.0 release fixes, 26 October 2026

Play now builds the site on every screen. On 120 Hz displays (recent MacBook Pros and iPhones) the build stayed at month 0 after pressing Play, because each frame's step was smaller than one notch of the timeline slider and was rounded away; time is now kept exactly and the slider only shows it. A tap on Play in the first second no longer gets cancelled by the autoplay. The year labels on the schedule chart sit in the middle of their own year instead of beside the January line. three.js is now served from the site itself (js/vendor/three, MIT), so the 3D scene also works on networks that block outside script CDNs, and the month boxes accept only YYYY-MM on browsers that show them as plain text. Four new Playwright checks (53 in all). The data pack, the model and the three sample studies are unchanged (VA 51.2, TX 55.8, IA 61.9 months).

## 1.1.0, 25 October 2026

Share card. A new Export button renders a 1200 x 630 PNG of the finished site under the same fixed sun, with the headline numbers beside it: months to first token, the first-token and full-power dates, facility and power capex, opex, PUE, water, the plan in one line and the critical path. The still is rendered on the page canvas inside one frame, so tone mapping and shadows match the screen, and the scene, camera and time are put back exactly afterwards; without WebGL the card uses the flat site. Three new Playwright checks per viewport and one for the no-WebGL path. The data pack and the model are unchanged (2026.10.24).

## 1.0.0, 24 October 2026

First release. The planner (location, load, power strategy, redundancy, cooling, accelerator generation, dates), the 3D site that builds itself stage by stage under one fixed sun with a section view, the critical-path schedule, speed-to-market levers, capex and opex ranges with PUE and water, the risk register, seven stress tests, CSV and JSON export, the emailed feasibility study built by `scripts/make_report.py`, and data pack 2026.10.24 with 203 values from 92 sources (133 sourced, 54 derived, 16 labelled assumptions).
