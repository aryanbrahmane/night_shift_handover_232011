RECEIPT_PLACEHOLDER_PASTE_ON_LINE_1

# Night Shift Handover — Telecom NOC Streaming Pipeline & Console

> **Note:** Replace Line 1 (`RECEIPT_PLACEHOLDER_PASTE_ON_LINE_1`) with your generated assessment receipt before final submission.

A streaming, multi-worker telecom KPI processing pipeline and interactive React + FastAPI Network Operations Console built for the 48-hour mobile network handover dataset (`480` cells across `160` sites, `576` five-minute intervals).

---

## 1. Data Dictionary Discrepancy Found

> **Trust the data:** The data dictionary states:
> `prb_util` — *"ALPHA and CHARLIE send a percentage. BRAVO sends a ratio from 0 to 1."*

Auditing `kpi_5min.csv` joined with `cells.csv` shows the exact opposite between **BRAVO** and **CHARLIE**:

| Vendor | Non-empty Samples | Min | Max | Mean | Actual Unit |
| :--- | ---: | ---: | ---: | ---: | :--- |
| **ALPHA** | 114,083 | 0.00 | 99.50 | 42.01 | Percentage (`0–100`) |
| **BRAVO** | 104,183 | 0.00 | 99.50 | 42.08 | Percentage (`0–100`) |
| **CHARLIE** | 59,060 | 0.000 | 0.995 | 0.4221 | Ratio (`0–1`) |

**Fix applied:** `config.json` (`rules.vendor_prb_scale`) scales `ALPHA: 1.0`, `BRAVO: 1.0`, `CHARLIE: 100.0`, producing a consistent `~42%` mean PRB utilisation across all three vendors (`A4 = 42.09%`).

---

## 2. Streaming Pipeline Throughput (1 vs 4 Workers)

`kpi_5min.csv` (`278,729` data rows) is streamed **line-by-line** without loading the file into memory. The reader extracts `cell_id` on the fly and routes bounded micro-batches (`500` rows) sharded deterministically by `site_id` (`crc32(site_id) % workers`) into independent worker processes (`multiprocessing`, `spawn` context). Because all sectors of a site live on the same worker, deduplication (`R1`), traffic counter deltas (`R3`), outage streaks (`R4/R5`), site incident merging (`R5`), maintenance containment (`R6`), PRB normalization (`R7`), and sleeping-cell detection run in parallel with zero cross-worker lock contention.

Measured via `python -m src.pipeline --benchmark`:

| Workers | Rows Streamed | Elapsed Time | Throughput |
| :---: | ---: | ---: | ---: |
| **1 Worker** | 278,729 | 1.1557 s | **241,182.5 rows/sec** |
| **4 Workers** | 278,729 | 0.8870 s | **314,247.7 rows/sec** |

*(Numbers measured on Windows 11 with Python 3.12.10 using `spawn` multiprocessing; run the benchmark command below to re-measure on your machine.)*

---

## 3. How to Run

### Prerequisites
- Python 3.11+ (`fastapi`, `uvicorn`, `pydantic`, `pytest`, `httpx`)
- Node.js 20+ & npm (for building the React frontend)
- Place `kpi_5min.csv`, `cells.csv`, and `maintenance.csv` in the repository root (excluded from Git via `.gitignore`).

### Step 1: Install Backend & Frontend Dependencies
```bash
pip install -r requirements.txt
npm --prefix frontend install
```

### Step 2: Run the Streaming Pipeline & Throughput Benchmark
```bash
python -m src.pipeline --benchmark
```
This streams `kpi_5min.csv` with 1 and 4 workers, prints throughput and answers `A1–A5`, and writes `output/pipeline_result.json`.

### Step 3: Build & Launch the NOC Web Console
```bash
npm --prefix frontend run build
python -m uvicorn src.api.app:app --host 0.0.0.0 --port 8000
```
Open **http://localhost:8000** in your browser.

*(For frontend hot-reload during development, run `uvicorn src.api.app:app --port 8000` in one terminal and `npm --prefix frontend run dev` in another, then open `http://localhost:5173`.)*

### Step 4: Run Automated Tests
```bash
python -m pytest -v
```

---

## 4. Architecture & Change-Request Readiness

```
night_shift_handover/
├── config.json               # Central rule & threshold configuration (R1-R7 + sleeping cells)
├── requirements.txt          # Python dependencies
├── render.yaml               # Render Web Service deployment blueprint
├── src/
│   ├── config.py             # Typed configuration loader
│   ├── models.py             # Domain dataclasses (CellMeta, SiteIncident, SleepingCellReport)
│   ├── ingestion.py          # Streaming line-by-line reader + site-sharded worker pool
│   ├── analytics.py          # R1-R7 rules + Day 1 vs Day 2 sleeping-cell detection
│   ├── pipeline.py           # Result aggregator, single-cell drilldown extractor, CLI
│   └── api/app.py            # FastAPI REST API + live /api/recompute + SPA static serving
├── frontend/                 # React + TypeScript + Tailwind CSS + Recharts + HTML5 Canvas UI
└── tests/                    # Unit, multi-worker parity, and FastAPI endpoint tests
```

All rule definitions (`gb_divisor`, `down_avail_threshold_sec`, `min_incident_intervals`, `merge_site_overlapping_incidents`, `maintenance_tz_offset_minutes`, `maintenance_require_full_containment`, `vendor_prb_scale`, and sleeping-cell parameters) live in `config.json` and can be updated cleanly via `config.json` or live in the Console's **Rule Config** drawer (`POST /api/recompute`) without rewriting pipeline logic.

---

## 5. What Was Cut / Scope Trade-offs

To deliver a reliable, zero-dependency local pipeline and responsive console within the 3-hour assessment window, the following were intentionally simplified:
1. **No external broker or database:** Used Python `multiprocessing` bounded queues and local JSON artifacts (`output/pipeline_result.json`) instead of Kafka/Redis/TimescaleDB.
2. **On-demand single-cell drilldown:** Clicking a cell in the 480×576 matrix stream-scans `kpi_5min.csv` for that single `cell_id` (~40 ms) rather than pre-building a 273k-row SQLite index.
3. **Sleeping-cell heuristic vs. ML model:** Used a transparent Day-2 vs. Day-1 time-of-day baseline comparison (`avail_sec > 0`, `0` bytes carried on Day 2 for `>= 12` consecutive intervals where Day 1 carried `>= 10 MB/5m`) instead of fitting seasonal ARIMA/Prophet models per cell.
4. **No authentication layer:** Omitted per specification (*"No login screen"*).
5. **CSV data omitted from repository:** Per assessment rules, `kpi_5min.csv`, `cells.csv`, and `maintenance.csv` are excluded via `.gitignore`. For Render deployment (`render.yaml`), mount the dataset directory via a Render Disk or set `HANDOVER_DATA_DIR` / `HANDOVER_OUTPUT_DIR` accordingly.
