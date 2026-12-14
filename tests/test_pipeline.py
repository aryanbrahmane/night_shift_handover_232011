"""Integration tests verifying deterministic parity between 1 and 4 streaming workers."""

from __future__ import annotations

from pathlib import Path

from src.config import AppConfig
from src.pipeline import run_pipeline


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
