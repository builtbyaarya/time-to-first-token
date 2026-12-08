# Time to First Token

A speed-to-market planner for AI data centers. It tells you how many months it takes a site at your location and power plan to serve its first token, which choices buy those months back, what the site costs to build and run, and where every number came from.

In AI, time to first token is how long a model takes to start answering. Here it is how long a site takes to go from bare land to a data center serving its first token.

## What is in version 3.0

- **Planner.** Seven choices give a schedule, its critical path, the build cost and a 3D site drawn from a real site plan (separate yards, three data halls, no overlapping footprints).
- **Long-lead equipment.** An order-by board with one line per package, each order tracked as promised, now expected and needed by, a portfolio view across four public projects, and team views for supply chain, project team, executive and finance.
- **Share and export.** Links reopen the same project, view and loaded orders. Excel, CSV and JSON in one tidy layout for Power BI or SQL, a one-page status PDF and a feasibility study PDF, all made in the browser.
- **Data & Sources.** Every value with its publisher, source and read date, or labelled as an assumption.

Short guide: [docs.html](https://builtbyaarya.github.io/time-to-first-token/docs.html). Releases: [changelog.html](https://builtbyaarya.github.io/time-to-first-token/changelog.html). An independent project, built to be licensed.

![The share card: the finished site with the headline numbers](docs/assets/share-card.png)

## Who it is for

- Developers screening sites and power strategies before they pay study fees, post security and hire advisors.
- Investors and lenders checking whether the schedule and capex in a memo hold up, and how much delay risk to price in.
- EPC and design-build estimators deciding which long-lead items to reserve and where bridge power changes the bid.
- Advisors who need a cited first answer in an afternoon rather than a week of pulling figures into a spreadsheet.

It is a screening tool. It does not replace a utility load study, a queue position, site control, vendor quotes or an owner's engineer; see "What it cannot tell you" below.

## Try it

- Hosted: https://builtbyaarya.github.io/time-to-first-token/ (no sign-up, nothing stored).
- Locally: clone the repo and open `index.html` through any static server, for example `python3 -m http.server`, then `http://localhost:8000/`.
- Share a plan: the Share button at the top right copies a link that carries the inputs, and its Share card item renders a PNG of the finished site with the headline numbers.
- Get the study: enter an email on the page and a feasibility study for your exact inputs arrives as a PDF within a day. Three samples, for 300 MW in Northern Virginia on hybrid power (first token in 51 months), 100 MW in Texas on the grid (56 months) and 1,000 MW in Iowa on bridge power (62 months), are in the release assets.

## Licence, in one line

Code MIT. The data pack snapshot in this repo CC BY 4.0. The weekly refreshed pack, custom studies, a hosted team workspace and an enterprise data licence are sold; see "Commercial use" below and `LICENSE-DATA.md`.

## Contact

Open a GitHub issue on this repo: a number you dispute (with the source), a piece of the build that gates differently in your experience, or a question about commercial use. Issues are answered in the open so the next reader sees the answer too.

## What it does

The page opens on a short welcome where you pick Beginner or Engineer (you can switch any time from the top bar). The planner then walks through seven steps; most move on by themselves once you choose, and each closes to a one-line summary: location, IT load, power (strategy and onsite plant), redundancy (with the Uptime tier it corresponds to), cooling (with the annual PUE and WUE for that state's weather shown live), compute (GPU generation and rack density) and schedule. Press Build it and the site builds itself in 3D: land, permits, power, shell, electrical, cooling, white space, compute, commissioning Level 1 to Level 5, first token. Beginner shows the first-output date, the months, the build cost and one plain sentence on what sets the date. Engineer adds the key landlord figures, the full critical path, the cost model laid out like a balance sheet (low, mid, high and a running total) with energy and water, and an Explore section: a look-up box that finds any figure in the plan, and tabs for a short ranked list of levers ("saves 8 months for $107M more"), stress tests, the risk register and the developer view. Hover or tap any "derived" tag to see how the value was worked out. The Data & Sources tab lists every value in the pack with its source, searchable. The Share menu holds the link, CSV, JSON, the share card and the request for a full feasibility study for your exact inputs, emailed as a PDF.

Two rules come from the hardware. Rack density stays inside the published range of the chosen rack, and air cooling cannot be chosen above the 50 kW per rack ceiling that the Uptime Institute, the data center standards body, gives, or for a rack NVIDIA sells liquid cooled only. GB200, GB300 and Vera Rubin are liquid-only; the DGX B200, NVIDIA's air-cooled eight-GPU system, runs at 28.6 to 57.2 kW a rack, so air can be compared at 50 kW or less. Vera Rubin's rack power is marked uncertain, because NVIDIA has not published one and second-hand reports range from 120 to 230 kW. Liquid halls still send about 10% of their heat to air, so the plan sizes the fan walls for it.

Cooling follows the weather. Each state has a typical year of hourly weather from NREL, the US national renewable energy lab, and the plan runs it through the heat path: rack loop, CDU, facility loop, chiller with a free-cooling exchanger, then dry coolers or cooling towers. Dry coolers work off the dry-bulb temperature and towers off the wet-bulb, which is lower, so towers need the chiller less and use less power, while dry coolers use no water. At the default 32 C facility water, dry coolers come out at a PUE of 1.15 (Wyoming) to 1.32 (Arizona) and towers at about 1.11 everywhere, at 1.8 litres of water per kWh. Engineer mode shows the chiller hours a year and lets you change the coolant supply temperature and the approach.

The landlord view follows how developers such as Hut 8, which builds AI data centers and leases them, actually earn: the developer builds and owns land, building, power and cooling; the tenant signs a 15-year triple-net lease and brings its own GPUs. So the headline cost is the developer's build cost, the GPUs are a separate tenant's line, and the developer view shows the rent per year (from Hut 8's own lease releases), rent as a share of build cost and the rent lost for each month of delay.

Every number comes from a dated, versioned data pack in `data/` with its source, publisher and the date it was read. Nothing is typed in from memory. Assumptions are labelled as assumptions, in the UI and in the study.

![The site building up stage by stage](docs/assets/build.gif)

| Phone, first token | Section view | Desktop |
|---|---|---|
| ![Phone](docs/assets/phone-live.png) | ![Section](docs/assets/section.png) | ![Desktop](docs/assets/desktop.png) |

## From the plan to the purchase orders

The planner works out the dates. The same page then turns them into an order book, under the heading "What has to be ordered, and when".

- Register. One row per long-lead package. For your own plan, the order date, arrival, need date and float come from the planner's critical path. For a public project, the page works backwards from the published delivery quarter to a required-on-site date and the latest order date at market lead times, and marks the packages that can no longer be bought new and still arrive.
- Public projects. River Bend, Beacon Point Phase 1 and Phase 2, and the 200 MW in-house build, from the public releases of Hut 8, which builds AI data center campuses and leases them. Each fact carries its source and read date. These registers are models from public facts. They are not Hut 8's schedule or order data, and this project is independent of the company.
- Order tracker. One row per order line, with slip, float against the need date and the rent at risk if it lands late. Edit a forecast date, load a CSV or save one. A supplier table shows on-time share and average slip. The example rows are invented and labelled.
- Views. Supply chain, Project team and Executive, each a link that opens on the same project and view.
- Brief. A weekly brief written by fixed rules from the tables, and a button that copies the data as JSON with instructions for an AI assistant.
- Kept current. Lead times and project facts sit in the data pack with the date each was read. `data/feeds.json` holds five producer price indexes from the US Bureau of Labor Statistics, shown as a price watch on the Data & Sources tab; a GitHub Action with no secret keys re-reads them weekly and commits only when a figure changed.

Beginner mode shows the short version: the three orders to place first.

`docs/long-lead-data-model.md` gives the tables, the SQL and the query behind each figure.

## What it answers

- How many months from project start to first token, and to full grid power, for this site and this power strategy.
- What is on the critical path: the interconnection study, the large power transformers, the utility wait, the air permit, the shell, the long-lead switchgear and generators, commissioning, the racks.
- What each choice does: onsite bridge power, hybrid, ordering transformers at risk, a first phase of racks, dry coolers against towers, 2N against N+1, engines against turbines, a different state.
- Capex and opex ranges, annual PUE and water use for the state's climate, and the risks with likelihood and impact on this plan.
- What a transformer slip, an interconnection study delay, a permit challenge, a turbine lead-time extension, a utility energization delay, a GPU allocation delay or a labour shortage does to the date.

## How it is built

- `index.html`, `css/style.css`, `js/app.js`: the page. No framework, no build step. Fonts are served from `fonts/` (Instrument Serif and IBM Plex Sans, SIL Open Font License), so nothing loads from an outside font service; numbers use tabular figures.
- `js/scene.js`: the 3D site in three.js (served from `js/vendor/three`, so nothing loads from an outside CDN). One fixed sun; the camera moves, the light never does, so every shadow lands in the same place from the first stage to the last. Soft shadows, a section view that cuts the building open, racks that light up as they are commissioned, heat haze over the coolers when the site goes live. Render-on-demand, instanced racks and fence posts, a flat 2D fallback without WebGL, and no animation under `prefers-reduced-motion`.
- `js/model.js`: the planner. A critical-path calculation over the tasks a build really has, with lagged starts where fit-outs overlap, plus the cost, energy and water arithmetic. `docs/methodology.md` explains every formula.
- `data/pack.json`: the data pack. `scripts/build_pack.py` assembles it from the research files in `data/research/` and records every unit conversion and derivation. `docs/sources.md` lists the sources.
- `js/longlead.js`: the order book inside the planner (register, tracker, views, brief). It reads the pack and the plan from the planner; `scripts/refresh_feeds.py` and `.github/workflows/refresh-feeds.yml` keep `data/feeds.json` current.
- `scripts/plan.mjs` runs the same model from the command line; `scripts/make_report.py` turns a request into the LaTeX feasibility study (executive summary and recommendation, site and grid, power strategy, permitting path, design basis, schedule and critical path, capex and opex, sensitivities, risks and mitigations, source appendix). Every figure in it carries a source number.

## Running it

Open `index.html` through any static server (the page fetches `data/pack.json`, which a `file://` URL cannot do). For example `python3 -m http.server` in the folder, then `http://localhost:8000/`.

A link carries the inputs (`?s=VA&mw=300&p=hybrid&b=gas_turbine&r=n1&c=liquid&g=gb200&d=120&t=2028-06&st=2026-12`), so two people can look at the same plan.

To build a study: `python3 scripts/make_report.py request.txt out/` where `request.txt` is the text the page writes when you ask for the study (or a JSON object of inputs). It needs `node`, and `xelatex` with the TeX Gyre Pagella fonts (it falls back to `pdflatex` with Palatino).

## The feasibility study

The page posts the email address and the inputs to a form; a scheduled job reads the new rows once a day, builds the PDF from the data pack and the inputs with `scripts/make_report.py`, and emails it. If the post fails the page says so and keeps the inputs in the link, so the request can be sent again. No fresh research is done per request, so the study and the page always agree. The address is used once and is not kept. The study is not a quote; every figure says where it came from, and the reader is asked to verify it before relying on it.

## What is real and what is a model

The pack holds 289 values, read from 124 source pages, from the Lawrence Berkeley National Laboratory, the US Energy Information Administration, the EPA, ERCOT, PJM, MISO, SPP, FERC, Dominion, state and county permitting pages, the Uptime Institute, Cushman & Wakefield, Turner & Townsend, JLL, Hut 8's lease and financing releases, Lenovo and Vertiv product documents, Wood Mackenzie, Terrapin Construction Group, NVIDIA and vendor spec sheets, company filings and the trade press. Where a figure exists only in a secondary source, the pack says so. Where no public figure exists at all (eighteen values: a civil-works duration, a bring-up month, the construction scaling exponent, a GPU allocation delay and a few sizing ratios), the pack labels it an assumption and the UI shows the label.

The model is a planning model. It does not know your utility's queue position, your county's board, or your turbine slot. It is meant to show what sets the date and the money, and to be re-run as the real figures come in.

## What it cannot tell you

- Your utility's queue position, study result or energization date; the pack carries published process timelines and waits, not your file.
- Site control, title, geotech, environmental findings or local politics.
- Vendor quotes or real slot reservations for transformers, switchgear, turbines or GPUs.
- Anything an owner's engineer, a lender's independent engineer or a stamped design would sign.

It is meant to show what sets the date and the money, and to be re-run as the real figures come in.

## The audit

Before 1.0.0 shipped, an independent data audit checked the pack against its sources (252 checks across the values the model uses, the derived values recomputed from the research inputs, the assumptions and their labelling, and a sample of context values), and a separate industry review read the model, the page and a sample study in the role of a data center development director (25 items, five of them blockers). The blockers and the failing checks were fixed in the 1.0.0 release; the two reports are published as written in `docs/audit/`, line numbers and all, so you can see what was found and check the fixes yourself.

## Commercial use

The code is MIT and the pack snapshot in this repo is CC BY 4.0, so you may use both commercially, with credit, at no charge. What costs money is upkeep, because a schedule number from last year is already suspect:

| Item | Who it is for | What you get |
|---|---|---|
| Weekly refreshed data pack | Development, investment and estimating teams | EIA state prices, Henry Hub, ERCOT large-load figures and new filings pulled weekly, with a changelog of what moved and its source; commercial licence, org-wide, no seat counting |
| Custom cited study | Anyone screening a named site | The study for your inputs with your site-specific sources added, reviewed by the author, with a cover note on what the tool cannot know |
| Hosted team workspace | Teams | Saved scenarios, shared access, always on the latest pack; bundled with the weekly pack in the first year |
| Enterprise data-pack licence | Larger developers, lenders, advisors | The live pack inside your own models, as a feed, with your private sources added |

Introductory prices, set to be tested and subject to change: custom study $1,500 for the first five, then $3,500; weekly pack $250 a month or $2,500 a year per organisation; enterprise licence from $10,000 a year. The free snapshot is always a full pack, only older; it is cut from the weekly pack each quarter. To buy or to ask, open a GitHub issue titled "Commercial use".

The study is a planning study, not engineering, legal or investment advice, and not a quote.

## Roadmap

See `ROADMAP.md`. `CHANGELOG.md` records what shipped.

## Licence

Code MIT (`LICENSE`). Data pack snapshot CC BY 4.0 (`data/LICENSE`); the sold items carry a commercial licence (`LICENSE-DATA.md`). Sibling projects: [Solar Factory: Survive to 2030](https://github.com/builtbyaarya/solar-factory-game) and [US Solar Trade Tracker](https://github.com/builtbyaarya/us-solar-trade-tracker).

Built by Aarya.
