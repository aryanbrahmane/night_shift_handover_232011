"""FastAPI server exposing pipeline results, cell drilldowns, and live rule recomputation."""

from __future__ import annotations

import gc
import json
import os
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from ..config import AppConfig, load_config
from ..pipeline import ROOT_DIR, apply_change_request, extract_cell_series, run_pipeline

DATA_DIR = Path(os.environ.get("HANDOVER_DATA_DIR", str(ROOT_DIR)))
OUTPUT_DIR = Path(os.environ.get("HANDOVER_OUTPUT_DIR", str(ROOT_DIR / "output")))
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"


class RecomputeRequest(BaseModel):
    """Rule & threshold overrides for Change Request / What-If simulation."""

    workers: Optional[int] = Field(default=None, ge=1, le=16)
    gb_divisor: Optional[int] = Field(default=None, gt=0)
    down_avail_threshold_sec: Optional[float] = Field(default=None, ge=0.0, le=300.0)
    min_incident_intervals: Optional[int] = Field(default=None, ge=1, le=50)
    merge_site_overlapping_incidents: Optional[bool] = None
    maintenance_tz_offset_minutes: Optional[int] = None
    maintenance_require_full_containment: Optional[bool] = None
    vendor_prb_scale: Optional[Dict[str, float]] = None
    sleeping_min_consecutive_intervals: Optional[int] = Field(default=None, ge=1, le=288)
    sleeping_min_day1_baseline_bytes: Optional[int] = Field(default=None, ge=0)
    sleeping_max_day2_traffic_bytes: Optional[int] = Field(default=None, ge=0)
    persist: bool = True


class UploadDatasetRequest(BaseModel):
    files: Dict[str, str]


class PipelineStore:
    """Thread-safe in-memory cache of the latest pipeline result with lazy initialization."""

    def __init__(self, data_dir: Path = DATA_DIR, output_dir: Path = OUTPUT_DIR) -> None:
        self.data_dir = data_dir
        self.output_dir = output_dir
        self._result: Optional[Dict[str, Any]] = None
        self._lock = threading.Lock()

    def get(self) -> Dict[str, Any]:
        if self._result is not None:
            return self._result
        with self._lock:
            if self._result is not None:
                return self._result
            artifact = self.output_dir / "pipeline_result.json"
            if artifact.exists():
                with artifact.open("r", encoding="utf-8") as fh:
                    self._result = json.load(fh)
                    return self._result
            if (self.data_dir / "kpi_5min.csv").exists():
                # On memory-constrained PaaS (e.g. Render 512MB), use 1 worker to avoid OOM
                workers = 1 if os.environ.get("RENDER") else None
                res = run_pipeline(
                    data_dir=self.data_dir,
                    output_dir=self.output_dir,
                    num_workers=workers,
                    write_artifacts=True,
                )
                if (self.data_dir / "kpi_late.csv").exists():
                    res = apply_change_request(
                        late_csv_path=self.data_dir / "kpi_late.csv",
                        min_incident_intervals=3,
                        data_dir=self.data_dir,
                        output_dir=self.output_dir,
                        write_artifacts=True,
                    )
                self._result = res
                gc.collect()
                return self._result
            raise HTTPException(
                status_code=503,
                detail="Pipeline artifacts not found and kpi_5min.csv is unavailable.",
            )

    def set_result(self, res: Dict[str, Any]) -> None:
        self._result = res


def create_app(
    data_dir: Path = DATA_DIR,
    output_dir: Path = OUTPUT_DIR,
    initial_result: Optional[Dict[str, Any]] = None,
) -> FastAPI:
    """Application factory for testability and clean configuration."""
    app = FastAPI(
        title="Night Shift Handover — Telecom NOC Console API",
        version="1.0.0",
        description="Streaming KPI analytics, incident detection, and sleeping-cell diagnostics.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    store = PipelineStore(data_dir=data_dir, output_dir=output_dir)
    if initial_result is not None:
        store.set_result(initial_result)

    @app.get("/api/health")
    def health() -> Dict[str, Any]:
        res = store.get()
        return {
            "status": "ok",
            "workers": res["telemetry"]["workers"],
            "clean_readings": res["telemetry"]["clean_readings"],
            "rows_per_second": res["telemetry"]["rows_per_second"],
        }

    @app.get("/api/summary")
    def get_summary() -> Dict[str, Any]:
        res = store.get()
        return {
            "answers": res["answers"],
            "telemetry": res["telemetry"],
            "dictionary_finding": res.get("dictionary_finding", {}),
            "change_request": res.get("change_request"),
            "vendors": res["vendors"],
            "clusters": res["clusters"],
            "hourly_trend": res["hourly_trend"],
            "config": res["config"],
        }

    @app.get("/api/incidents")
    def get_incidents(
        classification: Optional[str] = Query(default=None, pattern="^(planned|unplanned)$"),
        cluster: Optional[str] = None,
        vendor: Optional[str] = None,
        search: Optional[str] = None,
    ) -> Dict[str, Any]:
        res = store.get()
        items: List[Dict[str, Any]] = res["incidents"]
        if classification:
            items = [i for i in items if i["classification"] == classification]
        if cluster:
            items = [i for i in items if i["cluster"] == cluster]
        if vendor:
            items = [i for i in items if i["vendor"] == vendor]
        if search:
            q = search.strip().lower()
            items = [
                i
                for i in items
                if q in i["site_id"].lower()
                or q in i["incident_id"].lower()
                or any(q in c.lower() for c in i["cells"])
                or (i.get("ticket") and q in i["ticket"].lower())
            ]
        return {
            "count": len(items),
            "incidents": items,
            "maintenance_windows": res.get("maintenance_windows", []),
        }

    @app.get("/api/sleeping")
    def get_sleeping_cells() -> Dict[str, Any]:
        res = store.get()
        watchlist = res.get("watchlist_cells", [])
        return {
            "count": len(res["sleeping_cells"]),
            "sleeping_cells": res["sleeping_cells"],
            "watchlist_count": len(watchlist),
            "watchlist_cells": watchlist,
        }

    @app.get("/api/heatmap")
    def get_heatmap() -> Dict[str, Any]:
        res = store.get()
        return {
            "heatmap": res["heatmap"],
            "cells": res["cells"],
            "maintenance_windows": res.get("maintenance_windows", []),
        }

    @app.get("/api/cells")
    def get_cells(
        cluster: Optional[str] = None,
        vendor: Optional[str] = None,
        status: Optional[str] = None,
        only_sleeping: bool = False,
        only_incidents: bool = False,
        search: Optional[str] = None,
    ) -> Dict[str, Any]:
        res = store.get()
        cells = res["cells"]
        if cluster:
            cells = [c for c in cells if c["cluster"] == cluster]
        if vendor:
            cells = [c for c in cells if c["vendor"] == vendor]
        if status:
            cells = [c for c in cells if c["status"] == status]
        if only_sleeping:
            cells = [c for c in cells if c["is_sleeping"]]
        if only_incidents:
            cells = [c for c in cells if c["has_incident"]]
        if search:
            q = search.strip().lower()
            cells = [
                c
                for c in cells
                if q in c["cell_id"].lower() or q in c["site_id"].lower()
            ]
        return {"count": len(cells), "cells": cells}

    @app.get("/api/cells/{cell_id}/series")
    def get_cell_series(cell_id: str) -> Dict[str, Any]:
        res = store.get()
        cfg = AppConfig.from_dict(res["config"])
        if not (data_dir / "kpi_5min.csv").exists():
            raise HTTPException(status_code=404, detail="Raw KPI CSV not present for drilldown.")
        try:
            return extract_cell_series(cell_id=cell_id, data_dir=data_dir, config=cfg)
        except KeyError:
            raise HTTPException(status_code=404, detail=f"Cell '{cell_id}' not found.")

    @app.post("/api/recompute")
    def recompute_pipeline(req: RecomputeRequest) -> Dict[str, Any]:
        if not (data_dir / "kpi_5min.csv").exists():
            raise HTTPException(
                status_code=400,
                detail="Cannot recompute: kpi_5min.csv not found in data directory.",
            )
        cfg = load_config()
        if req.workers is not None:
            cfg.pipeline.workers = req.workers
        if req.gb_divisor is not None:
            cfg.rules.gb_divisor = req.gb_divisor
        if req.down_avail_threshold_sec is not None:
            cfg.rules.down_avail_threshold_sec = req.down_avail_threshold_sec
        if req.min_incident_intervals is not None:
            cfg.rules.min_incident_intervals = req.min_incident_intervals
        if req.merge_site_overlapping_incidents is not None:
            cfg.rules.merge_site_overlapping_incidents = req.merge_site_overlapping_incidents
        if req.maintenance_tz_offset_minutes is not None:
            cfg.rules.maintenance_tz_offset_minutes = req.maintenance_tz_offset_minutes
        if req.maintenance_require_full_containment is not None:
            cfg.rules.maintenance_require_full_containment = req.maintenance_require_full_containment
        if req.vendor_prb_scale is not None:
            cfg.rules.vendor_prb_scale.update(req.vendor_prb_scale)
        if req.sleeping_min_consecutive_intervals is not None:
            cfg.sleeping_cell.min_consecutive_intervals = req.sleeping_min_consecutive_intervals
        if req.sleeping_min_day1_baseline_bytes is not None:
            cfg.sleeping_cell.min_day1_baseline_bytes = req.sleeping_min_day1_baseline_bytes
        if req.sleeping_max_day2_traffic_bytes is not None:
            cfg.sleeping_cell.max_day2_traffic_bytes = req.sleeping_max_day2_traffic_bytes

        new_res = run_pipeline(
            data_dir=data_dir,
            output_dir=output_dir,
            config=cfg,
            num_workers=cfg.pipeline.workers,
            write_artifacts=req.persist,
        )
        store.set_result(new_res)
        return {
            "answers": new_res["answers"],
            "telemetry": new_res["telemetry"],
            "config": new_res["config"],
        }

    @app.post("/api/apply-change")
    def apply_change_endpoint(
        min_incident_intervals: int = Query(default=3, ge=1, le=50),
        late_filename: str = Query(default="kpi_late.csv"),
    ) -> Dict[str, Any]:
        late_path = data_dir / late_filename
        if not late_path.exists():
            raise HTTPException(
                status_code=404,
                detail=f"Late CSV '{late_filename}' not found in {data_dir}.",
            )
        new_res = apply_change_request(
            late_csv_path=late_path,
            min_incident_intervals=min_incident_intervals,
            data_dir=data_dir,
            output_dir=output_dir,
            write_artifacts=True,
        )
        store.set_result(new_res)
        return {
            "answers": new_res["answers"],
            "change_request": new_res.get("change_request"),
            "telemetry": new_res["telemetry"],
            "config": new_res["config"],
        }

    @app.post("/api/upload-dataset")
    def upload_dataset(payload: UploadDatasetRequest) -> Dict[str, Any]:
        """Allow hosted deployments (e.g. Render, where CSVs are not in Git) to initialize from uploaded CSVs."""
        allowed = {"cells.csv", "maintenance.csv", "kpi_5min.csv", "kpi_late.csv"}
        data_dir.mkdir(parents=True, exist_ok=True)
        saved: List[str] = []
        for raw_name, content in payload.files.items():
            fname = Path(raw_name).name
            if fname not in allowed:
                continue
            (data_dir / fname).write_text(content, encoding="utf-8")
            saved.append(fname)

        for req_name in ("cells.csv", "maintenance.csv", "kpi_5min.csv"):
            if not (data_dir / req_name).exists():
                raise HTTPException(status_code=400, detail=f"Missing required file: {req_name}")

        res = run_pipeline(data_dir=data_dir, output_dir=output_dir, write_artifacts=True)
        if (data_dir / "kpi_late.csv").exists():
            res = apply_change_request(
                late_csv_path=data_dir / "kpi_late.csv",
                min_incident_intervals=3,
                data_dir=data_dir,
                output_dir=output_dir,
                write_artifacts=True,
            )
        store.set_result(res)
        return {"status": "initialized", "saved_files": saved, "answers": res["answers"]}

    @app.get("/favicon.ico", include_in_schema=False)
    def favicon() -> Response:
        return Response(status_code=204)

    @app.get("/api/export/handover")
    def export_handover_note() -> JSONResponse:
        res = store.get()
        unplanned = [i for i in res["incidents"] if i["classification"] == "unplanned"]
        planned = [i for i in res["incidents"] if i["classification"] == "planned"]
        payload = {
            "shift_window_utc": f"{res['config']['feed']['start_utc']} -> {res['config']['feed']['end_utc']}",
            "answers": res["answers"],
            "summary": res["telemetry"],
            "unplanned_incidents": unplanned,
            "planned_incidents": planned,
            "sleeping_cells": [
                {
                    "cell_id": s["cell_id"],
                    "site_id": s["site_id"],
                    "window_utc": f"{s['start_utc']} -> {s['end_utc']}",
                    "duration_minutes": s["duration_minutes"],
                    "day1_baseline_gb": s["day1_baseline_gb"],
                    "day2_window_traffic_gb": s["day2_window_traffic_gb"],
                    "confidence": s["confidence"],
                }
                for s in res["sleeping_cells"]
            ],
        }
        return JSONResponse(
            content=payload,
            headers={"Content-Disposition": "attachment; filename=night_shift_handover_report.json"},
        )

    # Serve built Vite/React frontend if available
    if FRONTEND_DIST.exists():
        assets_dir = FRONTEND_DIST / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}")
        def serve_spa(full_path: str) -> FileResponse:
            if full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="API endpoint not found")
            candidate = FRONTEND_DIST / full_path
            if full_path and candidate.is_file():
                return FileResponse(str(candidate))
            return FileResponse(
                str(FRONTEND_DIST / "index.html"),
                headers={"Cache-Control": "no-store, no-cache, must-revalidate"},
            )

    return app


app = create_app()
