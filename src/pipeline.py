"""End-to-end pipeline orchestrator, artifact generator, and CLI."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path
from typing import Any, Dict, List, Optional

from .analytics import (
    compute_cell_traffic_volumes,
    deduplicate_readings,
    interval_idx_to_iso,
    load_cells,
    load_maintenance,
    parse_csv_line,
)
from .config import AppConfig, load_config
from .ingestion import run_streaming_ingestion
from .models import SiteIncident, SleepingCellReport

ROOT_DIR = Path(__file__).resolve().parent.parent


def aggregate_worker_results(
    ingestion_out: Dict[str, object],
    config: AppConfig,
) -> Dict[str, Any]:
    """Merge partitioned worker results into unified answers and console payloads."""
    worker_results: List[Dict[str, Any]] = ingestion_out["worker_results"]  # type: ignore[assignment]
    total_intervals = config.feed.total_intervals
    gb_div = config.rules.gb_divisor
    feed_start_dt = config.feed.start_dt
    interval_sec = config.feed.interval_seconds

    raw_rows = 0
    clean_readings = 0
    total_bytes = 0
    counter_resets = 0
    prb_sum = 0.0
    prb_count = 0

    vendor_agg: Dict[str, Dict[str, float]] = {}
    cluster_agg: Dict[str, Dict[str, float]] = {}
    incidents: List[SiteIncident] = []
    sleeping_cells: List[SleepingCellReport] = []
    cell_summaries: Dict[str, Dict[str, Any]] = {}
    heatmap_rows: Dict[str, List[int]] = {}

    num_hours = total_intervals // 12
    hourly_bytes = [0] * num_hours
    hourly_prb_sum = [0.0] * num_hours
    hourly_prb_cnt = [0] * num_hours

    for wr in worker_results:
        raw_rows += wr["raw_rows"]
        clean_readings += wr["clean_readings"]
        total_bytes += wr["total_bytes"]
        counter_resets += wr["counter_resets"]
        prb_sum += wr["prb_sum"]
        prb_count += wr["prb_count"]

        for v, vs in wr["vendor_stats"].items():
            cur = vendor_agg.setdefault(
                v, {"bytes": 0, "prb_sum": 0.0, "prb_count": 0, "clean_rows": 0, "down_intervals": 0}
            )
            for k in cur:
                cur[k] += vs[k]

        for c, cs in wr["cluster_stats"].items():
            cur = cluster_agg.setdefault(
                c, {"bytes": 0, "prb_sum": 0.0, "prb_count": 0, "clean_rows": 0, "down_intervals": 0}
            )
            for k in cur:
                cur[k] += cs[k]

        incidents.extend(wr["incidents"])
        sleeping_cells.extend(wr["sleeping_cells"])
        cell_summaries.update(wr["cell_summaries"])
        heatmap_rows.update(wr["heatmap_rows"])

        for h in range(num_hours):
            hourly_bytes[h] += wr["hourly_traffic_bytes"][h]
            hourly_prb_sum[h] += wr["hourly_prb_sum"][h]
            hourly_prb_cnt[h] += wr["hourly_prb_cnt"][h]

    incidents.sort(key=lambda inc: (inc.start_idx, inc.site_id))
    sleeping_cells.sort(key=lambda sc: sc.cell_id)

    planned_count = sum(1 for i in incidents if i.classification == "planned")
    unplanned_count = sum(1 for i in incidents if i.classification == "unplanned")
    total_traffic_gb = round(total_bytes / gb_div, 2)
    mean_prb_pct = round(prb_sum / prb_count, 2) if prb_count else 0.0
    sleeping_cell_ids = [sc.cell_id for sc in sleeping_cells]

    vendors_breakdown = [
        {
            "vendor": v,
            "traffic_gb": round(s["bytes"] / gb_div, 2),
            "mean_prb_pct": round(s["prb_sum"] / s["prb_count"], 2) if s["prb_count"] else 0.0,
            "clean_rows": int(s["clean_rows"]),
            "down_intervals": int(s["down_intervals"]),
        }
        for v, s in sorted(vendor_agg.items())
    ]

    clusters_breakdown = [
        {
            "cluster": c,
            "traffic_gb": round(s["bytes"] / gb_div, 2),
            "mean_prb_pct": round(s["prb_sum"] / s["prb_count"], 2) if s["prb_count"] else 0.0,
            "clean_rows": int(s["clean_rows"]),
            "down_intervals": int(s["down_intervals"]),
        }
        for c, s in sorted(cluster_agg.items())
    ]

    hourly_trend = [
        {
            "hour_idx": h,
            "ts_utc": interval_idx_to_iso(h * 12, feed_start_dt, interval_sec),
            "traffic_gb": round(hourly_bytes[h] / gb_div, 2),
            "mean_prb_pct": round(hourly_prb_sum[h] / hourly_prb_cnt[h], 2)
            if hourly_prb_cnt[h]
            else 0.0,
        }
        for h in range(num_hours)
    ]

    ordered_cell_ids = sorted(cell_summaries.keys())
    heatmap_matrix = [heatmap_rows[cid] for cid in ordered_cell_ids]

    return {
        "answers": {
            "A1_clean_readings": clean_readings,
            "A2_total_traffic_gb": total_traffic_gb,
            "A3_unplanned_incidents": unplanned_count,
            "A4_mean_prb_pct": mean_prb_pct,
            "A5_sleeping_cells": ",".join(sleeping_cell_ids),
            "A5_sleeping_cells_list": sleeping_cell_ids,
        },
        "telemetry": {
            "raw_rows": raw_rows,
            "duplicate_rows_dropped": raw_rows - clean_readings,
            "clean_readings": clean_readings,
            "total_bytes": total_bytes,
            "counter_resets": counter_resets,
            "prb_samples": prb_count,
            "total_incidents": len(incidents),
            "planned_incidents": planned_count,
            "unplanned_incidents": unplanned_count,
            "sleeping_cells_count": len(sleeping_cells),
            "total_cells": len(ordered_cell_ids),
            "total_sites": len({cs["site_id"] for cs in cell_summaries.values()}),
            "workers": ingestion_out["workers"],
            "elapsed_seconds": ingestion_out["elapsed_seconds"],
            "rows_per_second": ingestion_out["rows_per_second"],
        },
        "vendors": vendors_breakdown,
        "clusters": clusters_breakdown,
        "hourly_trend": hourly_trend,
        "incidents": [asdict(i) for i in incidents],
        "sleeping_cells": [asdict(sc) for sc in sleeping_cells],
        "cells": [cell_summaries[cid] for cid in ordered_cell_ids],
        "heatmap": {
            "cell_ids": ordered_cell_ids,
            "total_intervals": total_intervals,
            "day2_start_interval": config.feed.day2_start_interval,
            "feed_start_utc": config.feed.start_utc,
            "interval_seconds": interval_sec,
            "matrix": heatmap_matrix,
        },
        "config": config.to_dict(),
    }


def run_pipeline(
    data_dir: Path | str = ROOT_DIR,
    output_dir: Path | str = ROOT_DIR / "output",
    config: Optional[AppConfig] = None,
    num_workers: Optional[int] = None,
    write_artifacts: bool = True,
) -> Dict[str, Any]:
    """Execute the full streaming pipeline and optionally write JSON artifacts."""
    cfg = config or load_config()
    d_dir = Path(data_dir)
    cells_meta = load_cells(d_dir / "cells.csv")
    maint_by_site = load_maintenance(
        d_dir / "maintenance.csv",
        tz_offset_minutes=cfg.rules.maintenance_tz_offset_minutes,
    )

    ingestion_out = run_streaming_ingestion(
        kpi_path=d_dir / "kpi_5min.csv",
        cells_meta=cells_meta,
        maint_by_site=maint_by_site,
        config=cfg,
        num_workers=num_workers,
    )
    result = aggregate_worker_results(ingestion_out, cfg)

    # Include maintenance windows metadata for the Console
    result["maintenance_windows"] = [
        {
            "ticket": mw.ticket,
            "site_id": mw.site_id,
            "activity": mw.activity,
            "start_ist": mw.start_ist,
            "end_ist": mw.end_ist,
            "start_utc": mw.start_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "end_utc": mw.end_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        for mws in maint_by_site.values()
        for mw in mws
    ]

    if write_artifacts:
        out = Path(output_dir)
        out.mkdir(parents=True, exist_ok=True)
        with (out / "pipeline_result.json").open("w", encoding="utf-8") as fh:
            json.dump(result, fh)

    return result


def extract_cell_series(
    cell_id: str,
    data_dir: Path | str = ROOT_DIR,
    config: Optional[AppConfig] = None,
) -> Dict[str, Any]:
    """Stream-filter kpi_5min.csv for a single cell's 48-hour series (for UI drilldown)."""
    cfg = config or load_config()
    d_dir = Path(data_dir)
    cells_meta = load_cells(d_dir / "cells.csv")
    if cell_id not in cells_meta:
        raise KeyError(f"Unknown cell_id: {cell_id}")
    cm = cells_meta[cell_id]

    feed_start_dt = cfg.feed.start_dt
    feed_start_epoch = feed_start_dt.timestamp()
    interval_sec = cfg.feed.interval_seconds
    scale = cfg.rules.vendor_prb_scale.get(cm.vendor, 1.0)
    needle = f",{cell_id},"

    raw_readings = []
    with (d_dir / "kpi_5min.csv").open("r", encoding="utf-8", buffering=1024 * 1024) as fh:
        fh.readline()
        for line in fh:
            if needle in line:
                rec = parse_csv_line(line, feed_start_epoch, interval_sec)
                if rec[2] == cell_id:
                    raw_readings.append(rec)

    deduped = deduplicate_readings(raw_readings)
    series = sorted(deduped.values(), key=lambda r: r[1])
    volumes, resets = compute_cell_traffic_volumes(
        series,
        first_reading_zero=cfg.rules.first_reading_traffic_zero,
        counter_reset_uses_current=cfg.rules.counter_reset_uses_current_reading,
    )

    points = []
    for rec, vol in zip(series, volumes):
        idx = rec[1]
        points.append(
            {
                "interval_idx": idx,
                "ts_utc": interval_idx_to_iso(idx, feed_start_dt, interval_sec),
                "traffic_mb": round(vol / 1_000_000, 3),
                "prb_pct": round(rec[4] * scale, 2) if rec[4] is not None else None,
                "rrc_conn": rec[5],
                "drop_calls": rec[6],
                "call_attempts": rec[7],
                "avail_sec": rec[8],
            }
        )

    return {
        "cell": asdict(cm),
        "resets": resets,
        "clean_rows": len(points),
        "points": points,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Night Shift Handover Streaming Pipeline")
    parser.add_argument("--data-dir", type=Path, default=ROOT_DIR)
    parser.add_argument("--output-dir", type=Path, default=ROOT_DIR / "output")
    parser.add_argument("--config", type=Path, default=None)
    parser.add_argument("--workers", type=int, default=None)
    parser.add_argument("--benchmark", action="store_true", help="Benchmark 1 vs 4 workers")
    args = parser.parse_args()

    cfg = load_config(args.config)

    if args.benchmark:
        print("=== Streaming Pipeline Throughput Benchmark ===")
        for w in (1, 4):
            res = run_pipeline(
                data_dir=args.data_dir,
                output_dir=args.output_dir,
                config=cfg,
                num_workers=w,
                write_artifacts=(w == 4),
            )
            t = res["telemetry"]
            print(
                f"  workers={w}: {t['raw_rows']} rows in {t['elapsed_seconds']}s "
                f"-> {t['rows_per_second']} rows/sec"
            )
        print("\nAnswers:")
        print(json.dumps(res["answers"], indent=2))
    else:
        res = run_pipeline(
            data_dir=args.data_dir,
            output_dir=args.output_dir,
            config=cfg,
            num_workers=args.workers,
            write_artifacts=True,
        )
        print(json.dumps({"answers": res["answers"], "telemetry": res["telemetry"]}, indent=2))


if __name__ == "__main__":
    main()
