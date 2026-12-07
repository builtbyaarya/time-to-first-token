-- Long-lead risk: the tables behind the order book in the planner, written in plain SQL and tested on SQLite; the comments say what changes for PostgreSQL.
-- One table per thing; float and slip are worked out in one view, so every report reads the same numbers.

CREATE TABLE project (
  project_id      TEXT PRIMARY KEY,          -- 'river-bend'
  name            TEXT NOT NULL,
  location        TEXT,
  it_mw           REAL,                      -- contracted IT load; NULL when not public
  utility_mw      REAL,
  handover_date   DATE NOT NULL,             -- the date the first hall is due
  commissioning_allowance_weeks INTEGER NOT NULL DEFAULT 21,
  rent_per_week_usd REAL                     -- contract value / term / 52.18
);

CREATE TABLE package (                       -- a kind of long-lead equipment
  package_id      TEXT PRIMARY KEY,          -- 'mv_swgr'
  name            TEXT NOT NULL,
  trade           TEXT NOT NULL              -- Power, Electrical, Mechanical
);

CREATE TABLE lead_time_ref (                 -- market lead times, each from a dated source
  package_id      TEXT NOT NULL REFERENCES package(package_id),
  low_weeks       INTEGER NOT NULL,
  high_weeks      INTEGER NOT NULL,
  source_url      TEXT NOT NULL,
  published       TEXT,
  read_date       DATE NOT NULL,             -- changes only when the page is read again
  PRIMARY KEY (package_id, read_date)
);

CREATE TABLE supplier (
  supplier_id     TEXT PRIMARY KEY,
  name            TEXT NOT NULL
);

CREATE TABLE order_line (                    -- one row per purchase order line
  line_id         TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES project(project_id),
  package_id      TEXT NOT NULL REFERENCES package(package_id),
  supplier_id     TEXT NOT NULL REFERENCES supplier(supplier_id),
  description     TEXT,
  po_date         DATE NOT NULL,
  promised_ex_works DATE NOT NULL,           -- the date in the purchase order
  forecast_ex_works DATE NOT NULL,           -- the supplier's latest date
  transit_days    INTEGER NOT NULL DEFAULT 0,
  need_on_site    DATE                       -- NULL means: use the project's required-on-site date
);

CREATE TABLE supplier_update (               -- every change to a forecast is kept, so slip can be charted over time
  line_id         TEXT NOT NULL REFERENCES order_line(line_id),
  reported_on     DATE NOT NULL,
  forecast_ex_works DATE NOT NULL,
  note            TEXT,
  PRIMARY KEY (line_id, reported_on)
);

-- Float and slip for every line. SQLite date arithmetic shown; in PostgreSQL use (a - b) on DATE columns.
CREATE VIEW order_line_status AS
SELECT l.line_id, l.project_id, l.package_id, l.supplier_id,
       COALESCE(l.need_on_site, DATE(p.handover_date, '-' || (p.commissioning_allowance_weeks * 7) || ' days')) AS need_on_site,
       DATE(l.forecast_ex_works, '+' || l.transit_days || ' days')                                             AS forecast_on_site,
       CAST(JULIANDAY(l.forecast_ex_works) - JULIANDAY(l.promised_ex_works) AS INTEGER)                        AS slip_days,
       CAST(JULIANDAY(COALESCE(l.need_on_site, DATE(p.handover_date, '-' || (p.commissioning_allowance_weeks * 7) || ' days')))
            - JULIANDAY(DATE(l.forecast_ex_works, '+' || l.transit_days || ' days')) AS INTEGER)               AS float_days,
       p.rent_per_week_usd
FROM order_line l JOIN project p ON p.project_id = l.project_id;

-- The lines to act on this week, worst first (the Project team view).
-- SELECT * FROM order_line_status WHERE float_days < 28 ORDER BY float_days;

-- Rent at risk for a project: the worst late line, not the sum, because late lines overlap.
-- SELECT project_id, MAX(-float_days) / 7.0 * MAX(rent_per_week_usd) AS rent_at_risk_usd
-- FROM order_line_status WHERE float_days < 0 GROUP BY project_id;

-- Supplier scorecard.
-- SELECT supplier_id, COUNT(*) AS lines,
--        ROUND(100.0 * SUM(CASE WHEN slip_days <= 0 THEN 1 ELSE 0 END) / COUNT(*)) AS pct_on_or_ahead,
--        ROUND(AVG(slip_days)) AS average_slip_days, MIN(float_days) AS worst_float_days
-- FROM order_line_status GROUP BY supplier_id ORDER BY average_slip_days DESC;
