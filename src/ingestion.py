"""Streaming row-by-row CSV reader and sharded multi-worker ingestion engine."""

from __future__ import annotations

import multiprocessing as mp
import time
import zlib
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .analytics import process_site_partition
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
) -> Dict[str, object]:
    """Stream kpi_5min.csv line-by-line into N worker processes sharded by site_id.

    Never loads the whole CSV file into memory at once. Returns merged analytics
    plus throughput measurements (elapsed_seconds, rows_per_second).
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

    # Map cell_id -> worker_id directly for O(1) hot-loop routing while streaming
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
        # Skip CSV header row
        header = fh.readline()
        if not header:
            raise ValueError(f"Empty KPI CSV file: {kpi_file}")

        for line in fh:
            if not line or line == "\n":
                continue
            streamed_rows += 1
            # Extract 3rd CSV field (cell_id) without splitting the whole line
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

    # Flush remaining partial batches and send sentinel None to each worker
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
