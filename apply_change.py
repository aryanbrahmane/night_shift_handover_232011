"""Apply the 1:30 Change Request incrementally WITHOUT re-reading kpi_5min.csv: `python apply_change.py`."""

from __future__ import annotations

import argparse
from pathlib import Path

from src.pipeline import ROOT_DIR, apply_change_request


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Apply late KPI rows (kpi_late.csv) and rule update incrementally from checkpoint."
    )
    parser.add_argument(
        "--late-file",
        type=Path,
        default=ROOT_DIR / "kpi_late.csv",
        help="Path to late rows CSV (default: kpi_late.csv)",
    )
    parser.add_argument(
        "--min-incident-intervals",
        type=int,
        default=3,
        help="Updated minimum consecutive down intervals per incident (default: 3)",
    )
    args = parser.parse_args()

    res = apply_change_request(
        late_csv_path=args.late_file,
        min_incident_intervals=args.min_incident_intervals,
        data_dir=ROOT_DIR,
        output_dir=ROOT_DIR / "output",
        write_artifacts=True,
    )

    cr = res["change_request"]
    a = res["answers"]
    print("=== Change Request Applied Incrementally ===")
    print(f"  Re-read kpi_5min.csv : {cr['re_read_main_feed']} (used output/checkpoint.pkl)")
    print(f"  Streamed late file   : {cr['late_file']} ({cr['late_rows_read']:,} rows in {cr['elapsed_seconds']}s)")
    print(f"  R1 Merge Breakdown   : {cr['gaps_filled']:,} gaps filled | {cr['replaced_higher_seq']:,} replaced (higher ingest_seq) | {cr['ignored_stale_seq']:,} ignored (stale)")
    print(f"  Sites Affected       : {cr['affected_sites_count']}")
    print(f"  Incident Threshold   : 2 -> {cr['new_min_incident_intervals']} consecutive down intervals")
    print("\n=== Post-Change Answers ===")
    print(f"  Baseline A2 (Traffic GB)     : {cr['baseline_A2_traffic_gb']}")
    print(f"  A6 Total traffic after change: {a['A6_total_traffic_gb']}")
    print(f"  Baseline A3 (Unplanned)      : {cr['baseline_A3_unplanned_incidents']}")
    print(f"  A7 Unplanned after change    : {a['A7_unplanned_incidents']}")
    print(f"  Updated Clean Readings       : {cr['updated_clean_readings']:,}")
    print(f"  Updated Mean PRB (%)         : {cr['updated_mean_prb_pct']}")
    print(f"  Updated Sleeping Cells       : {cr['updated_sleeping_cells']}")


if __name__ == "__main__":
    main()
