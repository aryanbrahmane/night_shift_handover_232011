"""Configuration loader and typed dataclasses for pipeline rules."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict


DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent.parent / "config.json"


def parse_utc_iso(ts: str) -> datetime:
    """Parse an ISO-8601 UTC timestamp ending in 'Z' into a timezone-aware datetime."""
    if ts.endswith("Z"):
        ts = ts[:-1] + "+00:00"
    dt = datetime.fromisoformat(ts)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@dataclass
class FeedConfig:
    start_utc: str = "2026-12-07T00:00:00Z"
    end_utc: str = "2026-12-09T00:00:00Z"
    interval_seconds: int = 300
    total_intervals: int = 576
    day2_start_interval: int = 288

    @property
    def start_dt(self) -> datetime:
        return parse_utc_iso(self.start_utc)


@dataclass
class PipelineExecConfig:
    workers: int = 4
    batch_size: int = 500


@dataclass
class RulesConfig:
    gb_divisor: int = 1_000_000_000
    down_avail_threshold_sec: float = 0.0
    min_incident_intervals: int = 2
    merge_site_overlapping_incidents: bool = True
    maintenance_tz_offset_minutes: int = 330
    maintenance_require_full_containment: bool = True
    vendor_prb_scale: Dict[str, float] = field(
        default_factory=lambda: {"ALPHA": 1.0, "BRAVO": 1.0, "CHARLIE": 100.0}
    )
    max_late_hours: float = 2.0
    first_reading_traffic_zero: bool = True
    counter_reset_uses_current_reading: bool = True


@dataclass
class SleepingCellConfig:
    min_consecutive_intervals: int = 12
    min_day1_baseline_bytes: int = 10_000_000
    watchlist_min_consecutive_intervals: int = 4
    watchlist_min_day1_baseline_bytes: int = 1_000_000
    max_day2_traffic_bytes: int = 0
    require_available: bool = True
    ignore_decommissioned: bool = True


@dataclass
class AppConfig:
    feed: FeedConfig = field(default_factory=FeedConfig)
    pipeline: PipelineExecConfig = field(default_factory=PipelineExecConfig)
    rules: RulesConfig = field(default_factory=RulesConfig)
    sleeping_cell: SleepingCellConfig = field(default_factory=SleepingCellConfig)

    @classmethod
    def from_dict(cls, raw: Dict[str, Any]) -> "AppConfig":
        return cls(
            feed=FeedConfig(**raw.get("feed", {})),
            pipeline=PipelineExecConfig(**raw.get("pipeline", {})),
            rules=RulesConfig(**raw.get("rules", {})),
            sleeping_cell=SleepingCellConfig(**raw.get("sleeping_cell", {})),
        )

    def to_dict(self) -> Dict[str, Any]:
        return {
            "feed": {
                "start_utc": self.feed.start_utc,
                "end_utc": self.feed.end_utc,
                "interval_seconds": self.feed.interval_seconds,
                "total_intervals": self.feed.total_intervals,
                "day2_start_interval": self.feed.day2_start_interval,
            },
            "pipeline": {
                "workers": self.pipeline.workers,
                "batch_size": self.pipeline.batch_size,
            },
            "rules": {
                "gb_divisor": self.rules.gb_divisor,
                "down_avail_threshold_sec": self.rules.down_avail_threshold_sec,
                "min_incident_intervals": self.rules.min_incident_intervals,
                "merge_site_overlapping_incidents": self.rules.merge_site_overlapping_incidents,
                "maintenance_tz_offset_minutes": self.rules.maintenance_tz_offset_minutes,
                "maintenance_require_full_containment": self.rules.maintenance_require_full_containment,
                "vendor_prb_scale": dict(self.rules.vendor_prb_scale),
                "max_late_hours": self.rules.max_late_hours,
                "first_reading_traffic_zero": self.rules.first_reading_traffic_zero,
                "counter_reset_uses_current_reading": self.rules.counter_reset_uses_current_reading,
            },
            "sleeping_cell": {
                "min_consecutive_intervals": self.sleeping_cell.min_consecutive_intervals,
                "min_day1_baseline_bytes": self.sleeping_cell.min_day1_baseline_bytes,
                "watchlist_min_consecutive_intervals": self.sleeping_cell.watchlist_min_consecutive_intervals,
                "watchlist_min_day1_baseline_bytes": self.sleeping_cell.watchlist_min_day1_baseline_bytes,
                "max_day2_traffic_bytes": self.sleeping_cell.max_day2_traffic_bytes,
                "require_available": self.sleeping_cell.require_available,
                "ignore_decommissioned": self.sleeping_cell.ignore_decommissioned,
            },
        }


def load_config(path: Path | str | None = None) -> AppConfig:
    """Load configuration from JSON file, falling back to defaults if absent."""
    target = Path(path) if path else DEFAULT_CONFIG_PATH
    if not target.exists():
        return AppConfig()
    with target.open("r", encoding="utf-8") as fh:
        raw = json.load(fh)
    return AppConfig.from_dict(raw)
