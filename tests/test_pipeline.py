"""Integration tests verifying deterministic parity between 1 and 4 streaming workers."""

from __future__ import annotations

from pathlib import Path

from src.config import AppConfig
from src.pipeline import apply_change_request, run_pipeline


def test_streaming_pipeline_1_vs_4_workers_parity(tmp_path: Path) -> None:
    cells_csv = tmp_path / "cells.csv"
    cells_csv.write_text(
        "cell_id,site_id,cluster,vendor,band_mhz,status,decommissioned_at\n"
        "MH1001-1,MH1001,CL-01,ALPHA,700,active,\n"
        "MH1001-2,MH1001,CL-01,ALPHA,1800,active,\n"
        "MH1002-1,MH1002,CL-02,BRAVO,700,active,\n"
        "MH1003-1,MH1003,CL-03,CHARLIE,2300,active,\n",
        encoding="utf-8",
    )

    maint_csv = tmp_path / "maintenance.csv"
    maint_csv.write_text(
        "ticket,site_id,activity,start_ist,end_ist\n"
        "CHG-100,MH1002,Swap,2026-12-07 06:30,2026-12-07 07:30\n",
        encoding="utf-8",
    )

    # MH1001-1 has unplanned outage at 00:10 & 00:15; MH1002-1 has planned outage at 01:10 & 01:15 UTC
    # MH1003-1 has CHARLIE ratio prb_util=0.50 (50%) and duplicate reading at 00:00
    kpi_csv = tmp_path / "kpi_5min.csv"
    kpi_csv.write_text(
        "ingest_seq,ts,cell_id,dl_bytes_total,prb_util,rrc_conn,drop_calls,call_attempts,avail_sec\n"
        "1,2026-12-07T00:00:00Z,MH1001-1,1000000000,20.0,5,0,10,300\n"
        "2,2026-12-07T00:05:00Z,MH1001-1,2000000000,30.0,6,0,12,300\n"
        "3,2026-12-07T00:10:00Z,MH1001-1,2000000000,0.0,0,0,0,0\n"
        "4,2026-12-07T00:15:00Z,MH1001-1,2000000000,0.0,0,0,0,0\n"
        "5,2026-12-07T01:10:00Z,MH1002-1,500000000,0.0,0,0,0,0\n"
        "6,2026-12-07T01:15:00Z,MH1002-1,500000000,0.0,0,0,0,0\n"
        "7,2026-12-07T00:00:00Z,MH1003-1,100000000,0.40,2,0,4,300\n"
        "8,2026-12-07T00:00:00Z,MH1003-1,100000000,0.50,2,0,4,300\n"
        "9,2026-12-07T00:05:00Z,MH1003-1,1600000000,0.50,3,0,5,300\n",
        encoding="utf-8",
    )

    cfg = AppConfig()
    res_1 = run_pipeline(data_dir=tmp_path, config=cfg, num_workers=1, write_artifacts=False)
    res_4 = run_pipeline(data_dir=tmp_path, config=cfg, num_workers=4, write_artifacts=False)

    assert res_1["answers"] == res_4["answers"]
    assert res_1["answers"]["A1_clean_readings"] == 8
    assert res_1["answers"]["A2_total_traffic_gb"] == 2.5
    assert res_1["answers"]["A3_unplanned_incidents"] == 1
    assert res_1["incidents"] == res_4["incidents"]
    assert len(res_1["incidents"]) == 2


def test_incremental_change_request_does_not_reread_main_feed(tmp_path: Path) -> None:
    (tmp_path / "cells.csv").write_text(
        "cell_id,site_id,cluster,vendor,band_mhz,status,decommissioned_at\n"
        "MH1001-1,MH1001,CL-01,ALPHA,700,active,\n"
        "MH1002-1,MH1002,CL-02,BRAVO,1800,active,\n",
        encoding="utf-8",
    )
    (tmp_path / "maintenance.csv").write_text(
        "ticket,site_id,activity,start_ist,end_ist\n",
        encoding="utf-8",
    )
    # MH1001-1 has 2 down intervals (00:10, 00:15) -> 1 unplanned incident under rule=2, 0 under rule=3
    # MH1002-1 has 3 down intervals (00:05, 00:10, 00:15) -> 1 unplanned incident under both rule=2 and rule=3
    kpi_main = tmp_path / "kpi_5min.csv"
    kpi_main.write_text(
        "ingest_seq,ts,cell_id,dl_bytes_total,prb_util,rrc_conn,drop_calls,call_attempts,avail_sec\n"
        "10,2026-12-07T00:00:00Z,MH1001-1,1000000000,20.0,5,0,10,300\n"
        "11,2026-12-07T00:05:00Z,MH1001-1,2000000000,30.0,6,0,12,300\n"
        "12,2026-12-07T00:10:00Z,MH1001-1,2000000000,0.0,0,0,0,0\n"
        "13,2026-12-07T00:15:00Z,MH1001-1,2000000000,0.0,0,0,0,0\n"
        "14,2026-12-07T00:00:00Z,MH1002-1,1000000000,20.0,5,0,10,300\n"
        "15,2026-12-07T00:05:00Z,MH1002-1,1000000000,0.0,0,0,0,0\n"
        "16,2026-12-07T00:10:00Z,MH1002-1,1000000000,0.0,0,0,0,0\n"
        "17,2026-12-07T00:15:00Z,MH1002-1,1000000000,0.0,0,0,0,0\n",
        encoding="utf-8",
    )

    out_dir = tmp_path / "output"
    cfg = AppConfig()
    base = run_pipeline(data_dir=tmp_path, output_dir=out_dir, config=cfg, num_workers=2, write_artifacts=True)
    assert base["answers"]["A2_total_traffic_gb"] == 1.0
    assert base["answers"]["A3_unplanned_incidents"] == 2
    assert (out_dir / "checkpoint.pkl").exists()

    # Remove kpi_5min.csv completely to prove apply_change_request never reads it!
    kpi_main.unlink()

    late_csv = tmp_path / "kpi_late.csv"
    late_csv.write_text(
        "ingest_seq,ts,cell_id,dl_bytes_total,prb_util,rrc_conn,drop_calls,call_attempts,avail_sec\n"
        "5,2026-12-07T00:05:00Z,MH1001-1,9000000000,30.0,6,0,12,300\n"   # stale seq=5 < 11 -> ignored
        "50,2026-12-07T00:05:00Z,MH1001-1,3000000000,30.0,6,0,12,300\n"  # higher seq=50 > 11 -> replaces (+1GB)
        "51,2026-12-07T00:20:00Z,MH1001-1,3500000000,25.0,4,0,8,300\n",  # fills gap (+0.5GB)
        encoding="utf-8",
    )

    post = apply_change_request(
        late_csv_path=late_csv,
        min_incident_intervals=3,
        data_dir=tmp_path,
        output_dir=out_dir,
        config=cfg,
        write_artifacts=True,
    )
    assert post["change_request"]["re_read_main_feed"] is False
    assert post["change_request"]["gaps_filled"] == 1
    assert post["change_request"]["replaced_higher_seq"] == 1
    assert post["change_request"]["ignored_stale_seq"] == 1
    # MH1001-1 sequence after late merge: 1GB -> 3GB (+2GB) -> 2GB (reset -> +2GB) -> 2GB (+0) -> 3.5GB (+1.5GB) = 5.5GB
    assert post["answers"]["A6_total_traffic_gb"] == 5.5
    assert post["answers"]["A7_unplanned_incidents"] == 1
