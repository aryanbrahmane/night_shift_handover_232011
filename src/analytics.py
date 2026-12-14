"""Core telecom KPI analytics implementing rules R1-R7 and sleeping-cell detection."""

from __future__ import annotations

import csv
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

from .config import AppConfig, parse_utc_iso
from .models import (
    CellMeta,
    CellStreak,
    MaintenanceWindow,
    SiteIncident,
    SleepingCellReport,
)

# Compact tuple representation:
# (ingest_seq, interval_idx, cell_id, dl_bytes_total, raw_prb_util, rrc_conn, drop_calls, call_attempts, avail_sec)
ReadingTuple = Tuple[int, int, str, int, Optional[float], int, int, int, float]

# Heatmap interval status codes:
STATE_MISSING = 0
STATE_HEALTHY = 1
STATE_DECOMM = 2
STATE_SINGLE_DOWN = 3
STATE_UNPLANNED_DOWN = 4
STATE_PLANNED_DOWN = 5
STATE_SLEEPING = 6


def load_cells(path: Path | str) -> Dict[str, CellMeta]:
    """Load cells metadata CSV keyed by cell_id."""
    cells: Dict[str, CellMeta] = {}
    with Path(path).open("r", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            decomm = row.get("decommissioned_at", "").strip() or None
            cells[row["cell_id"]] = CellMeta(
                cell_id=row["cell_id"],
                site_id=row["site_id"],
                cluster=row["cluster"],
                vendor=row["vendor"],
                band_mhz=int(row["band_mhz"]),
                status=row["status"].strip(),
                decommissioned_at=decomm,
            )
    return cells


def load_maintenance(
    path: Path | str, tz_offset_minutes: int = 330
) -> Dict[str, List[MaintenanceWindow]]:
    """Load approved maintenance windows and convert local timestamps (IST) to UTC."""
    offset = timedelta(minutes=tz_offset_minutes)
    windows: Dict[str, List[MaintenanceWindow]] = defaultdict(list)
    with Path(path).open("r", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            start_local = datetime.strptime(row["start_ist"].strip(), "%Y-%m-%d %H:%M")
            end_local = datetime.strptime(row["end_ist"].strip(), "%Y-%m-%d %H:%M")
            start_utc = (start_local - offset).replace(tzinfo=timezone.utc)
            end_utc = (end_local - offset).replace(tzinfo=timezone.utc)
            windows[row["site_id"].strip()].append(
                MaintenanceWindow(
                    ticket=row["ticket"].strip(),
                    site_id=row["site_id"].strip(),
                    activity=row["activity"].strip(),
                    start_ist=row["start_ist"].strip(),
                    end_ist=row["end_ist"].strip(),
                    start_utc=start_utc,
                    end_utc=end_utc,
                )
            )
    return dict(windows)


def ts_to_interval_idx(ts: str, feed_start_epoch: float, interval_seconds: int) -> int:
    """Convert an ISO UTC string 'YYYY-MM-DDTHH:MM:SSZ' to a 0-based interval index."""
    if len(ts) == 20 and ts[19] == "Z":
        dt = datetime(
            int(ts[0:4]),
            int(ts[5:7]),
            int(ts[8:10]),
            int(ts[11:13]),
            int(ts[14:16]),
            int(ts[17:19]),
            tzinfo=timezone.utc,
        )
    else:
        dt = parse_utc_iso(ts)
    return int((dt.timestamp() - feed_start_epoch) // interval_seconds)


def interval_idx_to_dt(idx: int, feed_start_dt: datetime, interval_seconds: int) -> datetime:
    """Convert a 0-based interval index back to a UTC datetime."""
    return feed_start_dt + timedelta(seconds=idx * interval_seconds)


def interval_idx_to_iso(idx: int, feed_start_dt: datetime, interval_seconds: int) -> str:
    """Convert a 0-based interval index to an ISO-8601 UTC string."""
    return interval_idx_to_dt(idx, feed_start_dt, interval_seconds).strftime("%Y-%m-%dT%H:%M:%SZ")


def dt_to_ist_str(dt: datetime, tz_offset_minutes: int = 330) -> str:
    """Format a UTC datetime in local IST ('YYYY-MM-DD HH:MM IST')."""
    local_dt = dt + timedelta(minutes=tz_offset_minutes)
    return local_dt.strftime("%Y-%m-%d %H:%M IST")


def parse_csv_line(
    line: str, feed_start_epoch: float, interval_seconds: int
) -> ReadingTuple:
    """Parse a raw kpi_5min.csv data line into a compact ReadingTuple."""
    parts = line.rstrip("\r\n").split(",")
    ingest_seq = int(parts[0])
    interval_idx = ts_to_interval_idx(parts[1], feed_start_epoch, interval_seconds)
    cell_id = parts[2]
    dl_bytes_total = int(parts[3])
    prb_util = float(parts[4]) if parts[4] != "" else None
    rrc_conn = int(parts[5])
    drop_calls = int(parts[6])
    call_attempts = int(parts[7])
    avail_sec = float(parts[8])
    return (
        ingest_seq,
        interval_idx,
        cell_id,
        dl_bytes_total,
        prb_util,
        rrc_conn,
        drop_calls,
        call_attempts,
        avail_sec,
    )


def deduplicate_readings(readings: Iterable[ReadingTuple]) -> Dict[Tuple[str, int], ReadingTuple]:
    """Rule R1: Keep one reading per (cell_id, interval_idx) with highest ingest_seq."""
    clean: Dict[Tuple[str, int], ReadingTuple] = {}
    for rec in readings:
        key = (rec[2], rec[1])
        existing = clean.get(key)
        if existing is None or rec[0] > existing[0]:
            clean[key] = rec
    return clean


def compute_cell_traffic_volumes(
    sorted_readings: List[ReadingTuple],
    first_reading_zero: bool = True,
    counter_reset_uses_current: bool = True,
) -> Tuple[List[int], int]:
    """Rule R3: Compute 5-min traffic byte volumes from running dl_bytes_total counter."""
    volumes: List[int] = []
    resets = 0
    prev_dl: Optional[int] = None
    for rec in sorted_readings:
        dl = rec[3]
        if prev_dl is None:
            vol = 0 if first_reading_zero else dl
        elif dl < prev_dl:
            resets += 1
            vol = dl if counter_reset_uses_current else 0
        else:
            vol = dl - prev_dl
        prev_dl = dl
        volumes.append(vol)
    return volumes, resets


def detect_cell_down_streaks(
    cell_id: str,
    site_id: str,
    sorted_readings: List[ReadingTuple],
    config: AppConfig,
) -> Tuple[List[CellStreak], List[int]]:
    """Rules R4 & R5 (cell-level): Find >= min_incident_intervals consecutive down intervals."""
    feed_start_dt = config.feed.start_dt
    interval_sec = config.feed.interval_seconds
    thresh = config.rules.down_avail_threshold_sec
    min_len = config.rules.min_incident_intervals

    streaks: List[CellStreak] = []
    single_downs: List[int] = []
    current_run: List[int] = []

    def flush_run() -> None:
        if not current_run:
            return
        if len(current_run) >= min_len:
            s_idx = current_run[0]
            e_idx = current_run[-1] + 1
            streaks.append(
                CellStreak(
                    cell_id=cell_id,
                    site_id=site_id,
                    start_idx=s_idx,
                    end_idx=e_idx,
                    start_utc=interval_idx_to_iso(s_idx, feed_start_dt, interval_sec),
                    end_utc=interval_idx_to_iso(e_idx, feed_start_dt, interval_sec),
                    intervals=len(current_run),
                )
            )
        else:
            single_downs.extend(current_run)

    for rec in sorted_readings:
        idx = rec[1]
        avail = rec[8]
        if avail <= thresh:
            if not current_run or idx == current_run[-1] + 1:
                current_run.append(idx)
            else:
                flush_run()
                current_run = [idx]
        else:
            flush_run()
            current_run = []
    flush_run()
    return streaks, single_downs


def merge_and_classify_site_incidents(
    site_id: str,
    cell_streaks: List[CellStreak],
    cells_meta: Dict[str, CellMeta],
    maint_windows: List[MaintenanceWindow],
    config: AppConfig,
) -> List[SiteIncident]:
    """Rules R5 (site overlap merge) & R6 (planned maintenance classification)."""
    if not cell_streaks:
        return []

    feed_start_dt = config.feed.start_dt
    interval_sec = config.feed.interval_seconds
    tz_off = config.rules.maintenance_tz_offset_minutes
    sorted_streaks = sorted(cell_streaks, key=lambda s: (s.start_idx, s.end_idx, s.cell_id))

    merged: List[Tuple[int, int, List[str]]] = []
    for st in sorted_streaks:
        if not merged or not config.rules.merge_site_overlapping_incidents:
            merged.append((st.start_idx, st.end_idx, [st.cell_id]))
            continue
        prev_s, prev_e, prev_cells = merged[-1]
        if st.start_idx < prev_e:
            new_e = max(prev_e, st.end_idx)
            if st.cell_id not in prev_cells:
                prev_cells.append(st.cell_id)
            merged[-1] = (prev_s, new_e, prev_cells)
        else:
            merged.append((st.start_idx, st.end_idx, [st.cell_id]))

    first_cell = cells_meta[sorted_streaks[0].cell_id]
    incidents: List[SiteIncident] = []
    for seq_idx, (s_idx, e_idx, affected_cells) in enumerate(merged, start=1):
        s_dt = interval_idx_to_dt(s_idx, feed_start_dt, interval_sec)
        e_dt = interval_idx_to_dt(e_idx, feed_start_dt, interval_sec)

        classification = "unplanned"
        matched_ticket: Optional[str] = None
        matched_activity: Optional[str] = None
        for mw in maint_windows:
            if config.rules.maintenance_require_full_containment:
                is_match = s_dt >= mw.start_utc and e_dt <= mw.end_utc
            else:
                is_match = s_dt < mw.end_utc and e_dt > mw.start_utc
            if is_match:
                classification = "planned"
                matched_ticket = mw.ticket
                matched_activity = mw.activity
                break

        incidents.append(
            SiteIncident(
                incident_id=f"INC-{site_id}-{seq_idx:02d}",
                site_id=site_id,
                cluster=first_cell.cluster,
                vendor=first_cell.vendor,
                cells=sorted(affected_cells),
                start_idx=s_idx,
                end_idx=e_idx,
                start_utc=s_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                end_utc=e_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                start_ist=dt_to_ist_str(s_dt, tz_off),
                end_ist=dt_to_ist_str(e_dt, tz_off),
                duration_minutes=(e_idx - s_idx) * (interval_sec // 60),
                classification=classification,
                ticket=matched_ticket,
                activity=matched_activity,
            )
        )
    return incidents


def detect_sleeping_cell(
    cell_meta: CellMeta,
    by_idx: Dict[int, Tuple[int, Optional[float], int, int, int, float]],
    config: AppConfig,
) -> Optional[SleepingCellReport]:
    """Detect Day 2 sleeping-cell anomalies and classify into 'confirmed' (A5) or 'watchlist'.

    Confirmed suspects meet strict duration and Day 1 baseline requirements.
    Borderline cells (e.g., short 4-11 interval zero-traffic runs with low Day 1 baseline)
    are surfaced on the console Watchlist with lower confidence and excluded from A5.
    """
    sc_cfg = config.sleeping_cell
    if sc_cfg.ignore_decommissioned and cell_meta.status != "active":
        return None

    day2_start = config.feed.day2_start_interval
    total_intervals = config.feed.total_intervals
    day_len = min(day2_start, total_intervals - day2_start)
    feed_start_dt = config.feed.start_dt
    interval_sec = config.feed.interval_seconds
    tz_off = config.rules.maintenance_tz_offset_minutes
    gb_div = config.rules.gb_divisor

    def find_longest_run(min_d1_bytes: int) -> List[int]:
        best: List[int] = []
        cur: List[int] = []
        for k in range(day_len):
            d1 = by_idx.get(k)
            d2 = by_idx.get(day2_start + k)
            is_anom = False
            if d2 is not None and d1 is not None:
                avail_ok = (d2[5] > config.rules.down_avail_threshold_sec) if sc_cfg.require_available else True
                if avail_ok and d2[0] <= sc_cfg.max_day2_traffic_bytes and d1[0] >= min_d1_bytes:
                    is_anom = True
            if is_anom:
                cur.append(day2_start + k)
            else:
                if len(cur) > len(best):
                    best = cur
                cur = []
        if len(cur) > len(best):
            best = cur
        return best

    # First check high-confidence confirmed threshold
    confirmed_run = find_longest_run(sc_cfg.min_day1_baseline_bytes)
    if len(confirmed_run) >= sc_cfg.min_consecutive_intervals:
        best_run = confirmed_run
        tier = "confirmed"
    else:
        # Check borderline watchlist threshold
        watch_run = find_longest_run(sc_cfg.watchlist_min_day1_baseline_bytes)
        if len(watch_run) >= sc_cfg.watchlist_min_consecutive_intervals:
            best_run = watch_run
            tier = "watchlist"
        else:
            return None

    s_idx = best_run[0]
    e_idx = best_run[-1] + 1
    s_dt = interval_idx_to_dt(s_idx, feed_start_dt, interval_sec)
    e_dt = interval_idx_to_dt(e_idx, feed_start_dt, interval_sec)

    d1_window_vols = [by_idx[idx - day2_start][0] for idx in best_run if (idx - day2_start) in by_idx]
    d2_window_vols = [by_idx[idx][0] for idx in best_run if idx in by_idx]
    d2_window_avails = [by_idx[idx][5] for idx in best_run if idx in by_idx]
    d1_window_prbs = [
        by_idx[idx - day2_start][1]
        for idx in best_run
        if (idx - day2_start) in by_idx and by_idx[idx - day2_start][1] is not None
    ]
    d2_window_prbs = [
        by_idx[idx][1]
        for idx in best_run
        if idx in by_idx and by_idx[idx][1] is not None
    ]
    d1_window_rrcs = [by_idx[idx - day2_start][2] for idx in best_run if (idx - day2_start) in by_idx]
    d2_window_rrcs = [by_idx[idx][2] for idx in best_run if idx in by_idx]

    d1_total_bytes = sum(v[0] for idx, v in by_idx.items() if idx < day2_start)
    d2_total_bytes = sum(v[0] for idx, v in by_idx.items() if idx >= day2_start)

    d1_win_gb = sum(d1_window_vols) / gb_div
    d2_win_gb = sum(d2_window_vols) / gb_div
    d1_win_avg_mb = (sum(d1_window_vols) / len(d1_window_vols) / 1_000_000) if d1_window_vols else 0.0
    d1_avg_prb = (sum(d1_window_prbs) / len(d1_window_prbs)) if d1_window_prbs else 0.0
    d2_avg_prb = (sum(d2_window_prbs) / len(d2_window_prbs)) if d2_window_prbs else 0.0
    d1_avg_rrc = (sum(d1_window_rrcs) / len(d1_window_rrcs)) if d1_window_rrcs else 0.0
    d2_avg_rrc = (sum(d2_window_rrcs) / len(d2_window_rrcs)) if d2_window_rrcs else 0.0
    min_avail = min(d2_window_avails) if d2_window_avails else 0.0
    avg_avail = (sum(d2_window_avails) / len(d2_window_avails)) if d2_window_avails else 0.0

    # Principled confidence ranking (0-100):
    # - Duration score (up to 45 pts): saturates around 48 intervals (4 hours)
    # - Expected Day 1 volume score (up to 45 pts): strong Day 1 baseline (>100 MB/5m) scores near max
    # - Zero-traffic suppression consistency (up to 10 pts)
    dur_score = min(45.0, (len(best_run) / 40.0) * 45.0)
    vol_score = min(45.0, (d1_win_avg_mb / 120.0) * 45.0)
    suppression = 1.0 - (sum(d2_window_vols) / max(1, sum(d1_window_vols)))
    sup_score = max(0.0, min(10.0, suppression * 10.0))
    confidence = round(min(99.9, dur_score + vol_score + sup_score), 1)

    series: List[Dict[str, object]] = []
    for k in range(day_len):
        d1 = by_idx.get(k)
        d2 = by_idx.get(day2_start + k)
        slot_time = interval_idx_to_dt(k, feed_start_dt, interval_sec).strftime("%H:%M")
        series.append(
            {
                "slot": k,
                "time_utc": slot_time,
                "d1_mb": round(d1[0] / 1_000_000, 2) if d1 else None,
                "d2_mb": round(d2[0] / 1_000_000, 2) if d2 else None,
                "d1_prb": round(d1[1], 2) if (d1 and d1[1] is not None) else None,
                "d2_prb": round(d2[1], 2) if (d2 and d2[1] is not None) else None,
                "d1_rrc": d1[2] if d1 else None,
                "d2_rrc": d2[2] if d2 else None,
                "d2_avail": d2[5] if d2 else None,
                "in_sleep_window": s_idx <= (day2_start + k) < e_idx,
            }
        )

    return SleepingCellReport(
        cell_id=cell_meta.cell_id,
        site_id=cell_meta.site_id,
        cluster=cell_meta.cluster,
        vendor=cell_meta.vendor,
        band_mhz=cell_meta.band_mhz,
        tier=tier,
        start_idx=s_idx,
        end_idx=e_idx,
        start_utc=s_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        end_utc=e_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        start_ist=dt_to_ist_str(s_dt, tz_off),
        end_ist=dt_to_ist_str(e_dt, tz_off),
        duration_minutes=(e_idx - s_idx) * (interval_sec // 60),
        sleep_intervals=len(best_run),
        window_min_avail_sec=round(min_avail, 1),
        window_avg_avail_sec=round(avg_avail, 1),
        day1_baseline_gb=round(d1_win_gb, 3),
        day1_window_avg_mb_per_5m=round(d1_win_avg_mb, 2),
        day2_window_traffic_gb=round(d2_win_gb, 4),
        day1_total_gb=round(d1_total_bytes / gb_div, 2),
        day2_total_gb=round(d2_total_bytes / gb_div, 2),
        day1_window_avg_prb=round(d1_avg_prb, 2),
        day2_window_avg_prb=round(d2_avg_prb, 2),
        day1_window_avg_rrc=round(d1_avg_rrc, 1),
        day2_window_avg_rrc=round(d2_avg_rrc, 1),
        confidence=confidence,
        series=series,
    )


def analyze_clean_partition(
    site_ids: List[str],
    clean_by_site: Dict[str, Dict[Tuple[str, int], ReadingTuple]],
    cells_meta: Dict[str, CellMeta],
    maint_by_site: Dict[str, List[MaintenanceWindow]],
    config: AppConfig,
    raw_rows_count: int = 0,
) -> Dict[str, object]:
    """Run R3-R7, incident merging, and sleeping-cell detection on deduplicated site readings."""
    feed_start_dt = config.feed.start_dt
    feed_start_epoch = feed_start_dt.timestamp()
    interval_sec = config.feed.interval_seconds
    total_intervals = config.feed.total_intervals
    prb_scales = config.rules.vendor_prb_scale

    cells_by_site: Dict[str, List[CellMeta]] = defaultdict(list)
    for cm in cells_meta.values():
        cells_by_site[cm.site_id].append(cm)

    clean_readings_count = 0
    total_bytes = 0
    counter_resets = 0
    prb_sum = 0.0
    prb_count = 0
    empty_prb_count = 0

    def _new_vendor_stat() -> Dict[str, float]:
        return {
            "bytes": 0,
            "raw_prb_sum": 0.0,
            "raw_prb_min": float("inf"),
            "raw_prb_max": float("-inf"),
            "prb_sum": 0.0,
            "norm_prb_min": float("inf"),
            "norm_prb_max": float("-inf"),
            "prb_count": 0,
            "empty_prb_count": 0,
            "clean_rows": 0,
            "down_intervals": 0,
        }

    vendor_stats: Dict[str, Dict[str, float]] = defaultdict(_new_vendor_stat)
    cluster_stats: Dict[str, Dict[str, float]] = defaultdict(
        lambda: {"bytes": 0, "prb_sum": 0.0, "prb_count": 0, "clean_rows": 0, "down_intervals": 0}
    )

    incidents: List[SiteIncident] = []
    sleeping_cells: List[SleepingCellReport] = []
    cell_summaries: Dict[str, Dict[str, object]] = {}
    heatmap_rows: Dict[str, List[int]] = {}
    hourly_traffic_bytes = [0] * (total_intervals // 12)
    hourly_prb_sum = [0.0] * (total_intervals // 12)
    hourly_prb_cnt = [0] * (total_intervals // 12)

    for site_id in site_ids:
        deduped = clean_by_site.get(site_id, {})
        clean_readings_count += len(deduped)

        by_cell: Dict[str, List[ReadingTuple]] = defaultdict(list)
        for rec in deduped.values():
            by_cell[rec[2]].append(rec)

        site_streaks: List[CellStreak] = []
        cell_streak_map: Dict[str, List[CellStreak]] = {}

        for cm in sorted(cells_by_site.get(site_id, []), key=lambda c: c.cell_id):
            cid = cm.cell_id
            series = sorted(by_cell.get(cid, []), key=lambda r: r[1])
            volumes, resets = compute_cell_traffic_volumes(
                series,
                first_reading_zero=config.rules.first_reading_traffic_zero,
                counter_reset_uses_current=config.rules.counter_reset_uses_current_reading,
            )
            counter_resets += resets

            scale = prb_scales.get(cm.vendor, 1.0)
            cell_bytes = 0
            cell_raw_prb_sum = 0.0
            cell_prb_sum = 0.0
            cell_prb_cnt = 0
            cell_empty_prb = 0
            cell_raw_min = float("inf")
            cell_raw_max = float("-inf")
            cell_down_cnt = 0
            cell_drops = 0
            cell_attempts = 0
            by_idx: Dict[int, Tuple[int, Optional[float], int, int, int, float]] = {}

            for rec, vol in zip(series, volumes):
                idx = rec[1]
                raw_prb = rec[4]
                norm_prb = (raw_prb * scale) if raw_prb is not None else None
                by_idx[idx] = (vol, norm_prb, rec[5], rec[6], rec[7], rec[8])

                cell_bytes += vol
                cell_drops += rec[6]
                cell_attempts += rec[7]
                if rec[8] <= config.rules.down_avail_threshold_sec:
                    cell_down_cnt += 1

                if 0 <= idx < total_intervals:
                    hr = idx // 12
                    hourly_traffic_bytes[hr] += vol
                    if norm_prb is not None:
                        hourly_prb_sum[hr] += norm_prb
                        hourly_prb_cnt[hr] += 1

                if raw_prb is not None and norm_prb is not None:
                    cell_raw_prb_sum += raw_prb
                    cell_prb_sum += norm_prb
                    cell_prb_cnt += 1
                    if raw_prb < cell_raw_min:
                        cell_raw_min = raw_prb
                    if raw_prb > cell_raw_max:
                        cell_raw_max = raw_prb
                else:
                    cell_empty_prb += 1

            total_bytes += cell_bytes
            prb_sum += cell_prb_sum
            prb_count += cell_prb_cnt
            empty_prb_count += cell_empty_prb

            vs = vendor_stats[cm.vendor]
            vs["bytes"] += cell_bytes
            vs["raw_prb_sum"] += cell_raw_prb_sum
            vs["prb_sum"] += cell_prb_sum
            vs["prb_count"] += cell_prb_cnt
            vs["empty_prb_count"] += cell_empty_prb
            vs["clean_rows"] += len(series)
            vs["down_intervals"] += cell_down_cnt
            if cell_prb_cnt > 0:
                vs["raw_prb_min"] = min(vs["raw_prb_min"], cell_raw_min)
                vs["raw_prb_max"] = max(vs["raw_prb_max"], cell_raw_max)
                vs["norm_prb_min"] = min(vs["norm_prb_min"], cell_raw_min * scale)
                vs["norm_prb_max"] = max(vs["norm_prb_max"], cell_raw_max * scale)

            cs = cluster_stats[cm.cluster]
            cs["bytes"] += cell_bytes
            cs["prb_sum"] += cell_prb_sum
            cs["prb_count"] += cell_prb_cnt
            cs["clean_rows"] += len(series)
            cs["down_intervals"] += cell_down_cnt

            streaks, singles = detect_cell_down_streaks(cid, site_id, series, config)
            site_streaks.extend(streaks)
            cell_streak_map[cid] = streaks

            sleep_rep = detect_sleeping_cell(cm, by_idx, config)
            if sleep_rep is not None:
                sleeping_cells.append(sleep_rep)

            states = [STATE_MISSING] * total_intervals
            for idx in by_idx:
                if 0 <= idx < total_intervals:
                    states[idx] = STATE_HEALTHY
            if cm.decommissioned_at:
                decomm_idx = ts_to_interval_idx(cm.decommissioned_at, feed_start_epoch, interval_sec)
                for idx in range(max(0, decomm_idx), total_intervals):
                    if states[idx] == STATE_MISSING:
                        states[idx] = STATE_DECOMM
            for idx in singles:
                if 0 <= idx < total_intervals:
                    states[idx] = STATE_SINGLE_DOWN
            if sleep_rep is not None and sleep_rep.tier == "confirmed":
                for idx in range(max(0, sleep_rep.start_idx), min(total_intervals, sleep_rep.end_idx)):
                    if states[idx] == STATE_HEALTHY:
                        states[idx] = STATE_SLEEPING

            heatmap_rows[cid] = states
            cell_summaries[cid] = {
                "cell_id": cid,
                "site_id": site_id,
                "cluster": cm.cluster,
                "vendor": cm.vendor,
                "band_mhz": cm.band_mhz,
                "status": cm.status,
                "decommissioned_at": cm.decommissioned_at,
                "clean_rows": len(series),
                "traffic_gb": round(cell_bytes / config.rules.gb_divisor, 3),
                "mean_prb": round(cell_prb_sum / cell_prb_cnt, 2) if cell_prb_cnt else None,
                "down_intervals": cell_down_cnt,
                "resets": resets,
                "drop_rate_pct": round((cell_drops / cell_attempts) * 100, 2) if cell_attempts else 0.0,
                "is_sleeping": sleep_rep is not None and sleep_rep.tier == "confirmed",
                "has_incident": len(streaks) > 0,
            }

        site_incs = merge_and_classify_site_incidents(
            site_id=site_id,
            cell_streaks=site_streaks,
            cells_meta=cells_meta,
            maint_windows=maint_by_site.get(site_id, []),
            config=config,
        )
        incidents.extend(site_incs)

        for inc in site_incs:
            state_code = STATE_PLANNED_DOWN if inc.classification == "planned" else STATE_UNPLANNED_DOWN
            for cid in inc.cells:
                row_states = heatmap_rows[cid]
                for st in cell_streak_map.get(cid, []):
                    if st.start_idx < inc.end_idx and st.end_idx > inc.start_idx:
                        for idx in range(max(0, st.start_idx), min(total_intervals, st.end_idx)):
                            row_states[idx] = state_code

    return {
        "raw_rows": raw_rows_count,
        "clean_readings": clean_readings_count,
        "total_bytes": total_bytes,
        "counter_resets": counter_resets,
        "prb_sum": prb_sum,
        "prb_count": prb_count,
        "empty_prb_count": empty_prb_count,
        "vendor_stats": dict(vendor_stats),
        "cluster_stats": dict(cluster_stats),
        "incidents": incidents,
        "sleeping_cells": sleeping_cells,
        "cell_summaries": cell_summaries,
        "heatmap_rows": heatmap_rows,
        "hourly_traffic_bytes": hourly_traffic_bytes,
        "hourly_prb_sum": hourly_prb_sum,
        "hourly_prb_cnt": hourly_prb_cnt,
    }


def process_site_partition(
    site_ids: List[str],
    raw_lines_by_site: Dict[str, List[str]],
    cells_meta: Dict[str, CellMeta],
    maint_by_site: Dict[str, List[MaintenanceWindow]],
    config: AppConfig,
    include_clean_state: bool = False,
) -> Dict[str, object]:
    """Worker-executable unit: parse, deduplicate, and analyze a partition of sites."""
    feed_start_epoch = config.feed.start_dt.timestamp()
    interval_sec = config.feed.interval_seconds

    raw_rows_count = 0
    clean_by_site: Dict[str, Dict[Tuple[str, int], ReadingTuple]] = {}
    for site_id in site_ids:
        lines = raw_lines_by_site.get(site_id, [])
        raw_rows_count += len(lines)
        parsed = [parse_csv_line(ln, feed_start_epoch, interval_sec) for ln in lines]
        clean_by_site[site_id] = deduplicate_readings(parsed)

    result = analyze_clean_partition(
        site_ids=site_ids,
        clean_by_site=clean_by_site,
        cells_meta=cells_meta,
        maint_by_site=maint_by_site,
        config=config,
        raw_rows_count=raw_rows_count,
    )
    if include_clean_state:
        result["clean_by_site"] = clean_by_site
    return result
