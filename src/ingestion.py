"""Streaming row-by-row CSV reader, sharded multi-worker ingestion, and incremental checkpoint merging."""

from __future__ import annotations

import multiprocessing as mp
import time
import zlib
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .analytics import (
    ReadingTuple,
    analyze_clean_partition,
    parse_csv_line,
    process_site_partition,
)
from .config import AppConfig
from .models import CellMeta, MaintenanceWindow


def _site_worker_loop(
    worker_id: int,
    assigned_sites: List[str],
    in_queue: "mp.Queue[Optional[Dict[str, List[str]]]]",
    out_queue: "mp.Queue[Tuple[int, Dict[str, object]]]",
    cells_meta: Dict[str, CellMeta],
    maint_by_site: Dict[str, List[MaintenanceWindow]],
    config: AppConfig,
    include_clean_state: bool,
) -> None:
    """Worker process: buffers streamed batches for its assigned sites, then runs analytics."""
    raw_lines_by_site: Dict[str, List[str]] = defaultdict(list)

    while True:
        batch = in_queue.get()
        if batch is None:
            break
        for site_id, lines in batch.items():
            raw_lines_by_site[site_id].extend(lines)

    result = process_site_partition(
        site_ids=assigned_sites,
        raw_lines_by_site=raw_lines_by_site,
        cells_meta=cells_meta,
        maint_by_site=maint_by_site,
        config=config,
        include_clean_state=include_clean_state,
    )
    out_queue.put((worker_id, result))


def _shard_for_site(site_id: str, num_workers: int) -> int:
    """Deterministic shard assignment by site_id so all cells of a site stay together."""
    return zlib.crc32(site_id.encode("ascii")) % num_workers


def run_streaming_ingestion(
    kpi_path: Path | str,
    cells_meta: Dict[str, CellMeta],
    maint_by_site: Dict[str, List[MaintenanceWindow]],
    config: AppConfig,
    num_workers: Optional[int] = None,
    include_clean_state: bool = False,
) -> Dict[str, object]:
    """Stream kpi_5min.csv line-by-line into N worker processes sharded by site_id.

    Never loads the whole CSV file into memory at once.
    """
    workers = max(1, num_workers if num_workers is not None else config.pipeline.workers)
    batch_size = max(1, config.pipeline.batch_size)
    kpi_file = Path(kpi_path)

    all_sites = sorted({cm.site_id for cm in cells_meta.values()})
    sites_per_worker: List[List[str]] = [[] for _ in range(workers)]
    site_to_worker: Dict[str, int] = {}
    for site_id in all_sites:
        w = _shard_for_site(site_id, workers)
        sites_per_worker[w].append(site_id)
        site_to_worker[site_id] = w

    cell_to_worker_and_site: Dict[str, Tuple[int, str]] = {
        cm.cell_id: (site_to_worker[cm.site_id], cm.site_id)
        for cm in cells_meta.values()
    }

    t_start = time.perf_counter()

    ctx = mp.get_context("spawn")
    in_queues = [ctx.Queue(maxsize=64) for _ in range(workers)]
    out_queue = ctx.Queue()

    procs = [
        ctx.Process(
            target=_site_worker_loop,
            args=(
                w,
                sites_per_worker[w],
                in_queues[w],
                out_queue,
                cells_meta,
                maint_by_site,
                config,
                include_clean_state,
            ),
        )
        for w in range(workers)
    ]
    for p in procs:
        p.start()

    buffers: List[Dict[str, List[str]]] = [defaultdict(list) for _ in range(workers)]
    buf_counts = [0] * workers
    streamed_rows = 0

    with kpi_file.open("r", encoding="utf-8", buffering=1024 * 1024) as fh:
        header = fh.readline()
        if not header:
            raise ValueError(f"Empty KPI CSV file: {kpi_file}")

        for line in fh:
            if not line or line == "\n":
                continue
            streamed_rows += 1
            c1 = line.find(",")
            c2 = line.find(",", c1 + 1)
            c3 = line.find(",", c2 + 1)
            cell_id = line[c2 + 1 : c3]

            mapping = cell_to_worker_and_site.get(cell_id)
            if mapping is None:
                site_id = cell_id.rsplit("-", 1)[0]
                w = _shard_for_site(site_id, workers)
            else:
                w, site_id = mapping

            buffers[w][site_id].append(line)
            buf_counts[w] += 1
            if buf_counts[w] >= batch_size:
                in_queues[w].put(dict(buffers[w]))
                buffers[w].clear()
                buf_counts[w] = 0

    for w in range(workers):
        if buf_counts[w] > 0:
            in_queues[w].put(dict(buffers[w]))
            buffers[w].clear()
        in_queues[w].put(None)

    worker_results: List[Dict[str, object]] = []
    for _ in range(workers):
        _, res = out_queue.get()
        worker_results.append(res)

    for p in procs:
        p.join()
        if p.exitcode != 0:
            raise RuntimeError(f"Worker process exited with code {p.exitcode}")

    elapsed = time.perf_counter() - t_start
    rows_per_sec = streamed_rows / elapsed if elapsed > 0 else 0.0

    return {
        "workers": workers,
        "streamed_rows": streamed_rows,
        "elapsed_seconds": round(elapsed, 4),
        "rows_per_second": round(rows_per_sec, 1),
        "worker_results": worker_results,
    }


def apply_late_feed_incremental(
    late_kpi_path: Path | str,
    clean_by_site: Dict[str, Dict[Tuple[str, int], ReadingTuple]],
    baseline_raw_rows: int,
    cells_meta: Dict[str, CellMeta],
    maint_by_site: Dict[str, List[MaintenanceWindow]],
    config: AppConfig,
) -> Dict[str, object]:
    """Stream ONLY late rows line-by-line into cached clean_by_site without re-reading kpi_5min.csv.

    Applies Rule R1 (highest ingest_seq wins) against existing checkpoint readings,
    tracks gaps filled / replacements / stale rows ignored, and recomputes site analytics.
    """
    t_start = time.perf_counter()
    feed_start_epoch = config.feed.start_dt.timestamp()
    interval_sec = config.feed.interval_seconds

    late_rows_read = 0
    gaps_filled = 0
    replaced_higher_seq = 0
    ignored_stale_seq = 0
    affected_sites = set()

    late_file = Path(late_kpi_path)
    with late_file.open("r", encoding="utf-8", buffering=1024 * 1024) as fh:
        header = fh.readline()
        if not header:
            raise ValueError(f"Empty late KPI CSV file: {late_file}")

        for line in fh:
            if not line or line == "\n":
                continue
            late_rows_read += 1
            rec = parse_csv_line(line, feed_start_epoch, interval_sec)
            cell_id = rec[2]
            cm = cells_meta.get(cell_id)
            site_id = cm.site_id if cm else cell_id.rsplit("-", 1)[0]
            affected_sites.add(site_id)

            site_map = clean_by_site.setdefault(site_id, {})
            key = (cell_id, rec[1])
            existing = site_map.get(key)
            if existing is None:
                site_map[key] = rec
                gaps_filled += 1
            elif rec[0] > existing[0]:
                site_map[key] = rec
                replaced_higher_seq += 1
            else:
                ignored_stale_seq += 1

    all_sites = sorted({cm.site_id for cm in cells_meta.values()})
    total_raw_rows = baseline_raw_rows + late_rows_read

    partition_res = analyze_clean_partition(
        site_ids=all_sites,
        clean_by_site=clean_by_site,
        cells_meta=cells_meta,
        maint_by_site=maint_by_site,
        config=config,
        raw_rows_count=total_raw_rows,
    )

    elapsed = time.perf_counter() - t_start
    rows_per_sec = late_rows_read / elapsed if elapsed > 0 else 0.0

    return {
        "workers": 1,
        "streamed_rows": late_rows_read,
        "elapsed_seconds": round(elapsed, 4),
        "rows_per_second": round(rows_per_sec, 1),
        "worker_results": [partition_res],
        "late_stats": {
            "late_file": late_file.name,
            "late_rows_read": late_rows_read,
            "gaps_filled": gaps_filled,
            "replaced_higher_seq": replaced_higher_seq,
            "ignored_stale_seq": ignored_stale_seq,
            "affected_sites_count": len(affected_sites),
            "re_read_main_feed": False,
        },
    }
