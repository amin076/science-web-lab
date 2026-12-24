"""Summarize one local sweep and any explicit retries. Keep original run data."""
import argparse
import json
from collections import Counter
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


parser = argparse.ArgumentParser()
parser.add_argument("main", type=Path, help="Evidence directory with results.json")
parser.add_argument("retries", nargs="*", help="Retry directories relative to main")
args = parser.parse_args()
project = Path(__file__).resolve().parents[2]
catalog = read(project / "functions/api/data/platformCatalog.generated.json")
labs = {row["id"]: [] for row in catalog}
builds = set()
source = None
for run in [".", *args.retries]:
    report = read(args.main / run / "results.json")
    metadata = {key: report.get(key) for key in ("browser", "source", "baseline", "query")}
    if source and metadata != source:
        raise ValueError("Use the same browser, origin and route for retries")
    source = metadata
    for row in report["results"]:
        if row["pass"] and [v["width"] for v in row["screens"]] != [1280, 390]:
            raise ValueError("Missing view on " + row["id"])
        builds.update(view["build"] for view in row["screens"] if view.get("build"))
        labs[row["id"]].append((run, row))
if len(builds) > 1:
    raise ValueError("Mismatched app revisions. Keep separate reports per build.")

# Use the most recent attempt even if a previously passing test now fails.
latest = [runs[-1][1] for runs in labs.values() if runs]
views = [screen for row in latest for screen in row["screens"]]
desktop = [screen for screen in views if screen["width"] == 1280]
guides = [v.get("guide", {}) for v in views]
readers = [v["guide"] for v in desktop if v.get("guide", {}).get("liveAvailable")]

summary = {
    **source,
    "reportMethod": "Latest explicit attempt, including failures. Original files retained in the named subdirectories.",
    "build": next(iter(builds), None),
    "planned": len(labs),
    "tested": len(latest),
    "firstSweepPasses": sum(bool(runs) and runs[0][0] == "." and runs[0][1]["pass"] for runs in labs.values()),
    "passed": sum(row["pass"] for row in latest),
    "failed": [row["id"] for row in latest if not row["pass"]],
    "missing": [key for key, runs in labs.items() if not runs],
    "attempts": {
        key: [{"directory": d, "pass": row["pass"], "timeout": row.get("timeout", False)} for d, row in runs]
        for key, runs in labs.items() if runs and (len(runs) > 1 or runs[0][0] != ".")
    },
    "latest": {
        "views": len(views),
        "routeErrors": sum(len(r["errors"]) for r in latest),
        "localHttpErrors": sum(len(r["localErrors"]) for r in latest),
        "consoleDiagnostics": sum(len(r["diagnostics"]) for r in latest),
        "blockedOrigins": sorted({origin for r in latest for origin in r["blocked"]}),
        "documentOverflow": sum(v["overflowX"] > 0 for v in views),
        "fallback": sum(bool(v["fallback"]) for v in views),
        "guideCycles": sum(bool(g.get("closed") and g.get("tabsChanged")) for g in guides),
        "notebookChecks": sum(bool(g.get("savedReference")) for g in guides),
        "desktopReferenceChanges": sum(bool(v.get("guide", {}).get("exercise", {}).get("ok")) for v in desktop),
        "desktopReaders": len(readers),
        "desktopLiveRows": sum(bool(g["exercise"].get("liveRow")) for g in readers),
        "desktopCanvasProbes": Counter(v.get("sample", {}).get("state", "not-probed") for v in desktop),
        "diagnostics": {r["id"]: r["review"] for r in latest if r.get("review")},
    },
}
for name, data in [("summary", summary), ("resolved", {**summary, "results": latest})]:
    (args.main / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f'{summary["passed"]}/{summary["planned"]} passed. Missing {len(summary["missing"])}.')
raise SystemExit(0 if summary["passed"] == summary["planned"] else 1)
