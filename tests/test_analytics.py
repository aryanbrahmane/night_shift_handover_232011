"""Unit tests for R1-R7 rules and sleeping-cell detection edge cases."""

from __future__ import annotations

from datetime import datetime, timezone

from src.analytics import (
    compute_cell_traffic_volumes,
    deduplicate_readings,
    detect_cell_down_streaks,
    detect_sleeping_cell,
    merge_and_classify_site_incidents,
    process_site_partition,
)
from src.config import AppConfig
from src.models import CellMeta, MaintenanceWindow


def _make_cell(cell_id: str, vendor: str = "ALPHA", status: str = "active") -> CellMeta:
    site_id = cell_id.rsplit("-", 1)[0]
    return CellMeta(
        cell_id=cell_id,
        site_id=site_id,
        cluster="CL-01",
        vendor=vendor,
        band_mhz=1800,
        status=status,
        decommissioned_at=None,
    )


def test_r1_deduplicate_highest_ingest_seq_wins() -> None:
    r1 = (10, 5, "MH1000-1", 1000, 12.0, 4, 0, 10, 300.0)
    r2 = (25, 5, "MH1000-1", 1200, 15.0, 5, 0, 11, 300.0)
    r3 = (18, 5, "MH1000-1", 1100, 13.0, 4, 0, 10, 300.0)
    r_other = (5, 6, "MH1000-1", 1500, 14.0, 4, 0, 10, 300.0)

    clean = deduplicate_readings([r1, r2, r3, r_other])
    assert len(clean) == 2
    assert clean[("MH1000-1", 5)][0] == 25
    assert clean[("MH1000-1", 5)][3] == 1200


def test_r3_traffic_first_zero_and_counter_reset() -> None:
    readings = [
        (1, 0, "MH1000-1", 5000, 10.0, 1, 0, 1, 300.0),
        (2, 1, "MH1000-1", 8000, 10.0, 1, 0, 1, 300.0),
        (3, 2, "MH1000-1", 1200, 10.0, 1, 0, 1, 300.0),  # counter reset (< 8000) -> vol = 1200
        (4, 3, "MH1000-1", 3200, 10.0, 1, 0, 1, 300.0),
    ]
    vols, resets = compute_cell_traffic_volumes(readings)
    assert vols == [0, 3000, 1200, 2000]
    assert resets == 1


def test_r4_r5_missing_not_down_and_single_down_not_incident() -> None:
    cfg = AppConfig()
    # Interval 1 down (single), 2 healthy, 3 down, 4 MISSING, 5 down (broken streak), 7 & 8 down (incident!)
    readings = [
        (1, 1, "MH1000-1", 100, 0.0, 0, 0, 0, 0.0),
        (2, 2, "MH1000-1", 200, 10.0, 1, 0, 1, 300.0),
        (3, 3, "MH1000-1", 200, 0.0, 0, 0, 0, 0.0),
        # interval 4 missing!
        (4, 5, "MH1000-1", 200, 0.0, 0, 0, 0, 0.0),
        (5, 7, "MH1000-1", 200, 0.0, 0, 0, 0, 0.0),
        (6, 8, "MH1000-1", 200, 0.0, 0, 0, 0, 0.0),
    ]
    streaks, singles = detect_cell_down_streaks("MH1000-1", "MH1000", readings, cfg)
    assert singles == [1, 3, 5]
    assert len(streaks) == 1
    assert streaks[0].start_idx == 7
    assert streaks[0].end_idx == 9


def test_r5_r6_site_overlap_merge_and_maintenance_full_containment() -> None:
    cfg = AppConfig()
    cells = {
        "MH2000-1": _make_cell("MH2000-1"),
        "MH2000-2": _make_cell("MH2000-2"),
    }
    # Maintenance window: 2026-12-07 01:00..02:00 UTC -> intervals 12..24
    mw = MaintenanceWindow(
        ticket="CHG-1",
        site_id="MH2000",
        activity="Upgrade",
        start_ist="2026-12-07 06:30",
        end_ist="2026-12-07 07:30",
        start_utc=datetime(2026, 12, 7, 1, 0, tzinfo=timezone.utc),
        end_utc=datetime(2026, 12, 7, 2, 0, tzinfo=timezone.utc),
    )

    from src.models import CellStreak

    streaks = [
        # Overlapping on same site inside maintenance [14..18) and [16..20) => merged [14..20) -> planned
        CellStreak("MH2000-1", "MH2000", 14, 18, "", "", 4),
        CellStreak("MH2000-2", "MH2000", 16, 20, "", "", 4),
        # Partially overlapping maintenance [22..26) -> NOT fully contained -> unplanned
        CellStreak("MH2000-1", "MH2000", 22, 26, "", "", 4),
    ]

    incidents = merge_and_classify_site_incidents("MH2000", streaks, cells, [mw], cfg)
    assert len(incidents) == 2
    assert incidents[0].classification == "planned"
    assert incidents[0].cells == ["MH2000-1", "MH2000-2"]
    assert incidents[0].ticket == "CHG-1"
    assert incidents[0].start_ist.endswith("IST")
    assert incidents[1].classification == "unplanned"
    assert incidents[1].ticket is None


def test_r7_vendor_prb_normalization_and_empty_skip() -> None:
    cfg = AppConfig()
    cells = {
        "MH3000-1": _make_cell("MH3000-1", vendor="BRAVO"),
        "MH3000-2": _make_cell("MH3000-2", vendor="CHARLIE"),
    }
    lines = [
        "1,2026-12-07T00:00:00Z,MH3000-1,1000,40.0,5,0,5,300\n",
        "2,2026-12-07T00:05:00Z,MH3000-1,2000,,5,0,5,300\n",  # empty prb skipped
        "3,2026-12-07T00:00:00Z,MH3000-2,1000,0.60,5,0,5,300\n",  # CHARLIE 0.60 -> 60.0%
    ]
    res = process_site_partition(["MH3000"], {"MH3000": lines}, cells, {}, cfg)
    assert res["prb_count"] == 2
    assert res["empty_prb_count"] == 1
    assert abs(res["prb_sum"] - 100.0) < 1e-6
    assert res["vendor_stats"]["CHARLIE"]["raw_prb_max"] == 0.60
    assert res["vendor_stats"]["CHARLIE"]["norm_prb_max"] == 60.0


def test_sleeping_cell_ignores_daily_quiet_and_flags_day2_anomaly() -> None:
    cfg = AppConfig()
    cfg.sleeping_cell.min_consecutive_intervals = 4
    cfg.sleeping_cell.min_day1_baseline_bytes = 50_000_000

    cm_sleep = _make_cell("MH4000-1")
    cm_quiet = _make_cell("MH4000-2")

    # Sleeping cell: Day 1 slots 10..15 have 100MB/5m; Day 2 slots 288+10..288+15 have 0 bytes & avail=300
    by_idx_sleep = {}
    for k in range(288):
        by_idx_sleep[k] = (100_000_000, 40.0, 10, 0, 20, 300.0)
        vol_d2 = 0 if 10 <= k <= 15 else 100_000_000
        by_idx_sleep[288 + k] = (vol_d2, 2.0 if vol_d2 == 0 else 40.0, 0 if vol_d2 == 0 else 10, 0, 0, 300.0)

    rep_sleep = detect_sleeping_cell(cm_sleep, by_idx_sleep, cfg)
    assert rep_sleep is not None
    assert rep_sleep.tier == "confirmed"
    assert rep_sleep.sleep_intervals == 6
    assert rep_sleep.window_avg_avail_sec == 300.0

    # Normally quiet cell: quiet at slots 10..15 BOTH Day 1 and Day 2 -> NOT sleeping
    by_idx_quiet = {}
    for k in range(288):
        vol = 0 if 10 <= k <= 15 else 100_000_000
        by_idx_quiet[k] = (vol, 2.0, 0, 0, 0, 300.0)
        by_idx_quiet[288 + k] = (vol, 2.0, 0, 0, 0, 300.0)

    rep_quiet = detect_sleeping_cell(cm_quiet, by_idx_quiet, cfg)
    assert rep_quiet is None

    # Borderline low-traffic short streak -> goes to watchlist, NOT confirmed
    cm_watch = _make_cell("MH4000-3")
    by_idx_watch = {}
    for k in range(288):
        by_idx_watch[k] = (2_000_000, 10.0, 2, 0, 3, 300.0)
        vol_d2 = 0 if 10 <= k <= 13 else 2_000_000
        by_idx_watch[288 + k] = (vol_d2, 2.0, 0, 0, 0, 300.0)
    rep_watch = detect_sleeping_cell(cm_watch, by_idx_watch, cfg)
    assert rep_watch is not None
    assert rep_watch.tier == "watchlist"
