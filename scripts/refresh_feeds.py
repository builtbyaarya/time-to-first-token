#!/usr/bin/env python3
"""Refresh data/feeds.json: the public price indexes shown on the Data & Sources tab.

Source: the US Bureau of Labor Statistics public API, version 1 (no key, no sign-up). For each series it reads
the latest month and the same month a year earlier and works out the change. Nothing is typed in by hand.

The file is rewritten only when a figure changed, so a scheduled run that finds nothing new leaves the repo
untouched and the "fetched" date stays the date the figures were last actually read.

Run: python3 scripts/refresh_feeds.py            (exit code 0; prints "changed" or "no change")
"""
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "feeds.json"
API = "https://api.bls.gov/publicAPI/v1/timeseries/data/"
SERIES = [
    ("PCU335311335311", "Power, distribution and specialty transformers"),
    ("PCU335313335313", "Switchgear and switchboard apparatus"),
    ("PCU335312335312", "Motors and generators"),
    ("PCU333611333611", "Turbines and turbine generator sets"),
    ("PCU333415333415", "Air-conditioning, refrigeration and forced-air heating equipment"),
]


def fetch(series_id):
    req = urllib.request.Request(API + series_id, headers={"User-Agent": "time-to-first-token refresh (github.com/builtbyaarya/time-to-first-token)"})
    with urllib.request.urlopen(req, timeout=40) as r:
        d = json.load(r)
    if d.get("status") != "REQUEST_SUCCEEDED":
        raise RuntimeError(f"{series_id}: {d.get('status')} {d.get('message')}")
    rows = [x for x in d["Results"]["series"][0]["data"] if x["period"].startswith("M") and x["period"] != "M13"]
    if not rows:
        raise RuntimeError(f"{series_id}: no monthly data")
    latest = rows[0]
    prior = next((x for x in rows if x["period"] == latest["period"] and int(x["year"]) == int(latest["year"]) - 1), None)
    if prior is None:
        raise RuntimeError(f"{series_id}: no value a year earlier")
    value, before = float(latest["value"]), float(prior["value"])
    return {
        "latest": {"value": value, "period": f"{latest['periodName']} {latest['year']}", "preliminary": any(f.get("code") == "P" for f in latest.get("footnotes", []))},
        "year_earlier": {"value": before, "period": f"{prior['periodName']} {prior['year']}"},
        "yoy_pct": round(100 * (value / before - 1), 1),
    }


def main():
    series = []
    for sid, label in SERIES:
        series.append({"id": sid, "label": label, "source_url": API + sid, **fetch(sid)})
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    if old.get("series") == series:
        print("no change")
        return 0
    new = {
        "about": "Producer price indexes by industry from the US Bureau of Labor Statistics public API (not seasonally adjusted). Written by scripts/refresh_feeds.py; 'fetched' is the UTC date the figures were last read and found changed.",
        "publisher": "US Bureau of Labor Statistics",
        "fetched": datetime.now(timezone.utc).date().isoformat(),
        "series": series,
    }
    OUT.write_text(json.dumps(new, indent=1) + "\n")
    print("changed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
