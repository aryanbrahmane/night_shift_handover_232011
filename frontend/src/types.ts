export interface Answers {
  A1_clean_readings: number;
  A2_total_traffic_gb: number;
  A3_unplanned_incidents: number;
  A4_mean_prb_pct: number;
  A5_sleeping_cells: string;
  A5_sleeping_cells_list: string[];
  A6_total_traffic_gb?: number;
  A7_unplanned_incidents?: number;
}

export interface ChangeRequestSummary {
  applied: boolean;
  late_file: string;
  late_rows_read: number;
  gaps_filled: number;
  replaced_higher_seq: number;
  ignored_stale_seq: number;
  affected_sites_count: number;
  re_read_main_feed: boolean;
  new_min_incident_intervals: number;
  elapsed_seconds: number;
  baseline_A2_traffic_gb: number;
  baseline_A3_unplanned_incidents: number;
  updated_clean_readings: number;
  updated_traffic_gb: number;
  updated_unplanned_incidents: number;
  updated_mean_prb_pct: number;
  updated_sleeping_cells: string;
}

export interface Telemetry {
  raw_rows: number;
  duplicate_rows_dropped: number;
  clean_readings: number;
  retention_pct: number;
  total_bytes: number;
  counter_resets: number;
  prb_samples: number;
  empty_prb_count: number;
  decommissioned_cells: number;
  total_incidents: number;
  planned_incidents: number;
  unplanned_incidents: number;
  sleeping_cells_count: number;
  watchlist_cells_count: number;
  total_cells: number;
  total_sites: number;
  workers: number;
  elapsed_seconds: number;
  rows_per_second: number;
}

export interface DictionaryFinding {
  banner: string;
  dictionary_claim: string;
  observed_reality: string;
  action_taken: string;
}

export interface VendorBreakdown {
  vendor: string;
  scale_factor: number;
  traffic_gb: number;
  clean_rows: number;
  empty_prb_count: number;
  down_intervals: number;
  raw_prb_min: number | null;
  raw_prb_max: number | null;
  raw_prb_mean: number | null;
  norm_prb_min: number | null;
  norm_prb_max: number | null;
  mean_prb_pct: number;
}

export interface ClusterBreakdown {
  cluster: string;
  traffic_gb: number;
  mean_prb_pct: number;
  clean_rows: number;
  down_intervals: number;
}

export interface HourlyPoint {
  hour_idx: number;
  ts_utc: string;
  traffic_gb: number;
  mean_prb_pct: number;
}

export interface PipelineConfig {
  feed: {
    start_utc: string;
    end_utc: string;
    interval_seconds: number;
    total_intervals: number;
    day2_start_interval: number;
  };
  pipeline: {
    workers: number;
    batch_size: number;
  };
  rules: {
    gb_divisor: number;
    down_avail_threshold_sec: number;
    min_incident_intervals: number;
    merge_site_overlapping_incidents: boolean;
    maintenance_tz_offset_minutes: number;
    maintenance_require_full_containment: boolean;
    vendor_prb_scale: Record<string, number>;
    max_late_hours: number;
    first_reading_traffic_zero: boolean;
    counter_reset_uses_current_reading: boolean;
  };
  sleeping_cell: {
    min_consecutive_intervals: number;
    min_day1_baseline_bytes: number;
    watchlist_min_consecutive_intervals: number;
    watchlist_min_day1_baseline_bytes: number;
    max_day2_traffic_bytes: number;
    require_available: boolean;
    ignore_decommissioned: boolean;
  };
}

export interface SummaryResponse {
  answers: Answers;
  telemetry: Telemetry;
  dictionary_finding: DictionaryFinding;
  change_request?: ChangeRequestSummary | null;
  vendors: VendorBreakdown[];
  clusters: ClusterBreakdown[];
  hourly_trend: HourlyPoint[];
  config: PipelineConfig;
}

export interface SiteIncident {
  incident_id: string;
  site_id: string;
  cluster: string;
  vendor: string;
  cells: string[];
  start_idx: number;
  end_idx: number;
  start_utc: string;
  end_utc: string;
  start_ist: string;
  end_ist: string;
  duration_minutes: number;
  classification: "planned" | "unplanned";
  ticket: string | null;
  activity: string | null;
}

export interface MaintenanceWindow {
  ticket: string;
  site_id: string;
  activity: string;
  start_ist: string;
  end_ist: string;
  start_utc: string;
  end_utc: string;
}

export interface IncidentsResponse {
  count: number;
  incidents: SiteIncident[];
  maintenance_windows: MaintenanceWindow[];
}

export interface SleepingSeriesPoint {
  slot: number;
  time_utc: string;
  d1_mb: number | null;
  d2_mb: number | null;
  d1_prb: number | null;
  d2_prb: number | null;
  d1_rrc: number | null;
  d2_rrc: number | null;
  d2_avail: number | null;
  in_sleep_window: boolean;
}

export interface SleepingCellReport {
  cell_id: string;
  site_id: string;
  cluster: string;
  vendor: string;
  band_mhz: number;
  tier: "confirmed" | "watchlist";
  start_idx: number;
  end_idx: number;
  start_utc: string;
  end_utc: string;
  start_ist: string;
  end_ist: string;
  duration_minutes: number;
  sleep_intervals: number;
  window_min_avail_sec: number;
  window_avg_avail_sec: number;
  day1_baseline_gb: number;
  day1_window_avg_mb_per_5m: number;
  day2_window_traffic_gb: number;
  day1_total_gb: number;
  day2_total_gb: number;
  day1_window_avg_prb: number;
  day2_window_avg_prb: number;
  day1_window_avg_rrc: number;
  day2_window_avg_rrc: number;
  confidence: number;
  series: SleepingSeriesPoint[];
}

export interface SleepingResponse {
  count: number;
  sleeping_cells: SleepingCellReport[];
  watchlist_count: number;
  watchlist_cells: SleepingCellReport[];
}

export interface CellSummary {
  cell_id: string;
  site_id: string;
  cluster: string;
  vendor: string;
  band_mhz: number;
  status: string;
  decommissioned_at: string | null;
  clean_rows: number;
  traffic_gb: number;
  mean_prb: number | null;
  down_intervals: number;
  resets: number;
  drop_rate_pct: number;
  is_sleeping: boolean;
  has_incident: boolean;
}

export interface HeatmapData {
  cell_ids: string[];
  total_intervals: number;
  day2_start_interval: number;
  feed_start_utc: string;
  interval_seconds: number;
  matrix: number[][];
}

export interface HeatmapResponse {
  heatmap: HeatmapData;
  cells: CellSummary[];
  maintenance_windows: MaintenanceWindow[];
}

export interface CellSeriesPoint {
  interval_idx: number;
  ts_utc: string;
  traffic_mb: number;
  prb_pct: number | null;
  rrc_conn: number;
  drop_calls: number;
  call_attempts: number;
  avail_sec: number;
}

export interface CellSeriesResponse {
  cell: {
    cell_id: string;
    site_id: string;
    cluster: string;
    vendor: string;
    band_mhz: number;
    status: string;
    decommissioned_at: string | null;
  };
  resets: number;
  clean_rows: number;
  points: CellSeriesPoint[];
}
