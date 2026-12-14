"""One-command pipeline & build runner: `python run.py`."""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

from src.config import load_config
from src.pipeline import ROOT_DIR, run_pipeline


def ensure_frontend_built(rebuild: bool = False) -> None:
    dist_index = ROOT_DIR / "frontend" / "dist" / "index.html"
    frontend_dir = ROOT_DIR / "frontend"
    if dist_index.exists() and not rebuild:
        print("[frontend] Existing build found at frontend/dist (use --rebuild to force).")
        return

    npm = shutil.which("npm")
    if not npm:
        print("[frontend] WARNING: npm not found on PATH; skipping frontend build.")
        return

    node_modules = frontend_dir / "node_modules"
    if not node_modules.exists():
        print("[frontend] Installing npm dependencies...")
        subprocess.run([npm, "install"], cwd=frontend_dir, check=True)

    print("[frontend] Building production React bundle...")
    subprocess.run([npm, "run", "build"], cwd=frontend_dir, check=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Night Shift Handover pipeline and prepare console.")
    parser.add_argument("--workers", type=int, default=None, help="Override worker count from config.json")
    parser.add_argument("--rebuild", action="store_true", help="Force rebuild of frontend/dist")
    parser.add_argument("--skip-frontend", action="store_true", help="Skip frontend build check")
    parser.add_argument("--serve", action="store_true", help="Launch console immediately after pipeline")
    args = parser.parse_args()

    cfg = load_config()
    workers = args.workers or cfg.pipeline.workers

    print(f"[pipeline] Streaming kpi_5min.csv with {workers} worker(s)...")
    res = run_pipeline(data_dir=ROOT_DIR, output_dir=ROOT_DIR / "output", config=cfg, num_workers=workers)

    t = res["telemetry"]
    a = res["answers"]
    print("\n=== Night Shift Handover Results ===")
    print(f"  Streamed : {t['raw_rows']:,} rows in {t['elapsed_seconds']}s ({t['rows_per_second']:,.1f} rows/s)")
    print(f"  Quality  : {t['duplicate_rows_dropped']:,} duplicates dropped | {t['retention_pct']}% retained | {t['empty_prb_count']:,} empty PRB skipped")
    print(f"  Dict Fix : {res['dictionary_finding']['banner']}")
    print("\n=== Official Answers (A1-A5) ===")
    print(f"  A1 Clean readings      : {a['A1_clean_readings']}")
    print(f"  A2 Total traffic (GB)  : {a['A2_total_traffic_gb']}")
    print(f"  A3 Unplanned incidents : {a['A3_unplanned_incidents']} (planned={t['planned_incidents']}, total={t['total_incidents']})")
    print(f"  A4 Mean PRB (%)        : {a['A4_mean_prb_pct']}")
    print(f"  A5 Sleeping cells      : {a['A5_sleeping_cells']} (watchlist={t['watchlist_cells_count']})")

    if not args.skip_frontend:
        ensure_frontend_built(rebuild=args.rebuild)

    print("\n[ready] Artifacts written to output/pipeline_result.json")
    if args.serve:
        from serve import launch_server

        launch_server()
    else:
        print("[next]  Run `python serve.py` to open the NOC console in your browser.")


if __name__ == "__main__":
    main()
