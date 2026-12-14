"""API endpoint and recomputation tests using FastAPI TestClient."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from src.api.app import create_app
from src.config import AppConfig
from src.pipeline import run_pipeline


def _seed_workspace(tmp_path: Path) -> Path:
    (tmp_path / "cells.csv").write_text(
        "cell_id,site_id,cluster,vendor,band_mhz,status,decommissioned_at\n"
        "MH9001-1,MH9001,CL-01,ALPHA,700,active,\n"
        "MH9002-1,MH9002,CL-02,CHARLIE,1800,active,\n",
        encoding="utf-8",
    )
    (tmp_path / "maintenance.csv").write_text(
        "ticket,site_id,activity,start_ist,end_ist\n"
        "CHG-900,MH9002,Power,2026-12-07 06:30,2026-12-07 07:30\n",
        encoding="utf-8",
    )
    (tmp_path / "kpi_5min.csv").write_text(
        "ingest_seq,ts,cell_id,dl_bytes_total,prb_util,rrc_conn,drop_calls,call_attempts,avail_sec\n"
        "1,2026-12-07T00:00:00Z,MH9001-1,1000000000,50.0,5,0,10,300\n"
        "2,2026-12-07T00:05:00Z,MH9001-1,2500000000,50.0,5,0,10,300\n"
        "3,2026-12-07T00:10:00Z,MH9001-1,2500000000,0.0,0,0,0,0\n"
        "4,2026-12-07T00:15:00Z,MH9001-1,2500000000,0.0,0,0,0,0\n"
        "5,2026-12-07T01:10:00Z,MH9002-1,100000000,0.0,0,0,0,0\n"
        "6,2026-12-07T01:15:00Z,MH9002-1,100000000,0.0,0,0,0,0\n",
        encoding="utf-8",
    )
    return tmp_path


def test_api_endpoints_and_recompute(tmp_path: Path) -> None:
    data_dir = _seed_workspace(tmp_path)
    out_dir = tmp_path / "output"
    initial = run_pipeline(data_dir=data_dir, output_dir=out_dir, config=AppConfig(), num_workers=2)
    app = create_app(data_dir=data_dir, output_dir=out_dir, initial_result=initial)
    client = TestClient(app)

    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    assert r_health.json()["clean_readings"] == 6

    r_summary = client.get("/api/summary")
    assert r_summary.status_code == 200
    assert r_summary.json()["answers"]["A3_unplanned_incidents"] == 1
    assert "dictionary_finding" in r_summary.json()

    r_inc = client.get("/api/incidents", params={"classification": "unplanned"})
    assert r_inc.status_code == 200
    assert r_inc.json()["count"] == 1
    assert r_inc.json()["incidents"][0]["site_id"] == "MH9001"
    assert r_inc.json()["incidents"][0]["start_ist"].endswith("IST")

    r_slp = client.get("/api/sleeping")
    assert r_slp.status_code == 200
    assert "watchlist_cells" in r_slp.json()

    r_cells = client.get("/api/cells", params={"only_incidents": True})
    assert r_cells.status_code == 200
    assert r_cells.json()["count"] == 2

    r_series = client.get("/api/cells/MH9001-1/series")
    assert r_series.status_code == 200
    assert r_series.json()["clean_rows"] == 4

    r_404 = client.get("/api/cells/UNKNOWN-9/series")
    assert r_404.status_code == 404

    r_heatmap = client.get("/api/heatmap")
    assert r_heatmap.status_code == 200
    assert len(r_heatmap.json()["heatmap"]["cell_ids"]) == 2

    r_export = client.get("/api/export/handover")
    assert r_export.status_code == 200
    assert "unplanned_incidents" in r_export.json()

    # Live Change-Request simulation: require 3 consecutive intervals for an incident
    r_recomp = client.post("/api/recompute", json={"min_incident_intervals": 3, "persist": False})
    assert r_recomp.status_code == 200
    assert r_recomp.json()["answers"]["A3_unplanned_incidents"] == 0

    r_fav = client.get("/favicon.ico")
    assert r_fav.status_code == 204

    # Test upload-dataset endpoint on an empty app instance
    empty_out = tmp_path / "empty_out"
    empty_data = tmp_path / "empty_data"
    up_app = create_app(data_dir=empty_data, output_dir=empty_out)
    up_client = TestClient(up_app)
    assert up_client.get("/api/summary").status_code == 503
    r_up = up_client.post(
        "/api/upload-dataset",
        json={
            "files": {
                "cells.csv": (data_dir / "cells.csv").read_text(encoding="utf-8"),
                "maintenance.csv": (data_dir / "maintenance.csv").read_text(encoding="utf-8"),
                "kpi_5min.csv": (data_dir / "kpi_5min.csv").read_text(encoding="utf-8"),
            }
        },
    )
    assert r_up.status_code == 200
    assert r_up.json()["answers"]["A1_clean_readings"] == 6
    assert up_client.get("/api/summary").status_code == 200
