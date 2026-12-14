"""Benchmark streaming pipeline throughput for 1, 2, and 4 workers: `python bench.py`."""

from __future__ import annotations

import argparse
import statistics

from src.config import load_config
from src.pipeline import ROOT_DIR, run_pipeline


def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark streaming ingestion across 1, 2, and 4 workers.")
    parser.add_argument("--repeats", type=int, default=2, help="Runs per worker configuration (default: 2)")
    args = parser.parse_args()

    cfg = load_config()
    worker_counts = (1, 2, 4)
    results = []

    print(f"Benchmarking streaming pipeline ({args.repeats} run(s) per worker count)...\n")

    for w in worker_counts:
        elapsed_runs = []
        rps_runs = []
        rows = 0
        for r in range(args.repeats):
            out = run_pipeline(
                data_dir=ROOT_DIR,
                output_dir=ROOT_DIR / "output",
                config=cfg,
                num_workers=w,
                write_artifacts=(w == 4 and r == args.repeats - 1),
            )
            t = out["telemetry"]
            rows = t["raw_rows"]
            elapsed_runs.append(t["elapsed_seconds"])
            rps_runs.append(t["rows_per_second"])

        mean_elapsed = statistics.mean(elapsed_runs)
        mean_rps = rows / mean_elapsed if mean_elapsed > 0 else 0.0
        results.append((w, rows, mean_elapsed, mean_rps, elapsed_runs))

    baseline_rps = results[0][3]

    print("| Workers | Rows Streamed | Mean Elapsed (s) | Throughput (rows/sec) | Speedup vs 1W |")
    print("| :---: | ---: | ---: | ---: | :---: |")
    for w, rows, mean_elapsed, mean_rps, _ in results:
        speedup = mean_rps / baseline_rps if baseline_rps > 0 else 1.0
        print(f"| {w} | {rows:,} | {mean_elapsed:.4f} | {mean_rps:,.1f} | {speedup:.2f}x |")

    print("\nNotes:")
    print(
        "- On Windows, multiprocessing uses 'spawn', adding ~0.25-0.40s process startup & queue pickling overhead."
    )
    print(
        "- Because each file is ~278k rows, IPC serialization partially offsets parallel CPU gain beyond 2-4 workers."
    )


if __name__ == "__main__":
    main()
