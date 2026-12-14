"""Domain models for cells, maintenance windows, incidents, and sleeping cells."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Dict, List, Optional


@dataclass(frozen=True)
class CellMeta:
    cell_id: str
    site_id: str
    cluster: str
    vendor: str
    band_mhz: int
    status: str
    decommissioned_at: Optional[str]


@dataclass(frozen=True)
class MaintenanceWindow:
    ticket: str
    site_id: str
    activity: str
    start_ist: str
    end_ist: str
    start_utc: datetime
    end_utc: datetime


@dataclass
class RawReading:
    ingest_seq: int
    interval_idx: int
    ts: str
    cell_id: str
    dl_bytes_total: int
    prb_util: Optional[float]
    rrc_conn: int
    drop_calls: int
    call_attempts: int
    avail_sec: float


@dataclass
class CellStreak:
    cell_id: str
    site_id: str
    start_idx: int
    end_idx: int  # exclusive interval index
    start_utc: str
    end_utc: str
    intervals: int


@dataclass
class SiteIncident:
    incident_id: str
    site_id: str
    cluster: str
    vendor: str
    cells: List[str]
    start_idx: int
    end_idx: int  # exclusive interval index
    start_utc: str
    end_utc: str
    duration_minutes: int
    classification: str  # "planned" or "unplanned"
    ticket: Optional[str] = None
    activity: Optional[str] = None


@dataclass
class SleepingCellReport:
    cell_id: str
    site_id: str
    cluster: str
    vendor: str
    band_mhz: int
    start_idx: int
    end_idx: int  # exclusive interval index
    start_utc: str
    end_utc: str
    duration_minutes: int
    sleep_intervals: int
    day1_baseline_gb: float
    day1_window_avg_mb_per_5m: float
    day2_window_traffic_gb: float
    day2_total_gb: float
    day1_total_gb: float
    day1_window_avg_prb: float
    day2_window_avg_prb: float
    day1_window_avg_rrc: float
    day2_window_avg_rrc: float
    confidence: float
    series: List[Dict[str, object]]
