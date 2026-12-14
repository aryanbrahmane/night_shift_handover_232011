# Antigravity AI Session Log — Night Shift Handover

- **Candidate:** Aryan Brahmane (`232011`)
- **Repository:** https://github.com/aryanbrahmane/night_shift_handover_232011

---

## Turn 1 — User (`2026-12-14T06:13:31Z`)

ok so in this folder we will have to buid the proj that has been assinged to us as part of the shortlisting process for digiplus it company placements . attached docs r to be referred thoroughly in detail!!
firstly understand and go thru in detail thruout the ps and then lmk abt it then mapout the overall flow to complete this task, req tech etc etc
then will mover frwrd with the impl part

## Turn 2 — User (`2026-12-14T06:14:17Z`)

ok so in this folder we will have to buid the proj that has been assinged to us as part of the shortlisting process for digiplus it company placements . attached docs r to be referred thoroughly in detail!!
firstly understand and go thru in detail thruout the ps and then lmk abt it then mapout the overall flow to complete this task, req tech etc etc
then will mover frwrd with the impl part [also the reak data that has been askd to use has been alr downloaded in this folder]

### Assistant (`2026-12-14T06:14:35Z`)

I have reviewed all four assignment documents and checked your workspace (`cells.csv`, `maintenance.csv`, and `kpi_5min.csv` are present, along with **Python 3.12.10**, **Node v24.16.0**, and **Git 2.54.0**).

Here is the complete breakdown of the problem statement, the architecture, and the execution plan.

---

### 1. Problem Statement & Core Rules
You are building a **telecom operations handover system** from 48 hours of 5-minute KPI counter data (`2026-12-07 00:00 UTC` to `2026-12-09 00:00 UTC`, 576 intervals; Day 2 starts at interval 288) across **480 cells / 160 sites**.

#### Key Rules (`R1`–`R7` + Sleeping Cells)
* **R1 — Duplicates:** One reading per `(cell_id, ts)` interval. If duplicates exist, the **highest `ingest_seq` wins**.
* **R2 — Late rows:** Rows arrive at most 2 hours after their interval (file is ordered by `ingest_seq`, not `ts`).
* **R3 — Traffic (`dl_bytes_total`):** Running byte counter per cell in time order:
  * `volume = current - previous`
  * If `current < previous` (counter reset/restart), `volume = current`
  * First reading of a cell counts as `0`
  * `1 GB = 1,000,000,000 bytes` (decimal GB)
* **R4 — Down:** A cell is down **only when `avail_sec == 0`**. A missing row is **not** down.
* **R5 — Incidents:** **2 or more consecutive down intervals** for a cell. Overlapping down intervals on the **same site** merge into **one** incident.
* **R6 — Planned vs. Unplanned:** An incident falling **fully inside** an approved maintenance window for its site (converting `start_ist` / `end_ist` from `UTC+05:30` to `UTC`) is **planned**; all others are **unplanned**.
* **R7 — Mean PRB %:** `prb_util` normalized to `0–100%`, excluding empty/null values.
* **Sleeping Cells (A5):** Cells that report as available (`avail_sec > 0`) on Day 2, but carry **zero/near-zero traffic during hours when they normally carry traffic on Day 1** (cells quiet at the same time both days are *not* asleep). *Wrong guesses cost marks.*
* **Data Dictionary Trap:** *"One line in the data dictionary i
<truncated 2677 bytes>
epo + `.gitignore` (excluding `*.csv`, `__pycache__/`, etc.).
   * Write a quick streaming audit script to inspect `kpi_5min.csv`, `cells.csv`, and `maintenance.csv`—specifically to **catch the wrong line in the data dictionary** (e.g., vendor PRB formats, `ingest_seq` order, timestamps, nulls, `decommissioned_at` behavior) and verify edge cases.
2. **Phase 2 — Streaming Multi-Worker Pipeline:**
   * Build the producer-consumer / partitioned-worker streaming pipeline:
     * **Main reader** streams `kpi_5min.csv` row-by-row and dispatches batches/rows hashed by `cell_id` (or `site_id`) to `N` worker processes.
     * Hashing by `cell_id` ensures each worker owns a disjoint subset of cells, so R1 (dedup), R3 (counter deltas), R4/R5 (cell down streaks), and R7 (PRB sums) happen **in-memory per worker without cross-worker locks**.
     * **Aggregator** merges cell results to site level (R5 overlapping site incidents, R6 maintenance window check), computes A1–A4, runs sleeping-cell detection (A5), and outputs clean JSON artifacts for the Console.
   * Benchmark **1 worker vs 4 workers** (rows/sec).
   * Target: **A1 ready before 0:45** (and A2–A5 shortly after).
3. **Phase 3 — Web Console:**
   * Build the local web console reading the pipeline's JSON output:
     * **Summary & KPIs** (A1–A4, pipeline stats).
     * **480×576 Cell Health Heatmap (Canvas)** with filters (site, cluster, vendor, incident/sleeping) and hover details.
     * **Incidents View** (unplanned vs planned, site/cells affected, maintenance window overlap).
     * **Sleeping Cells View** (suspects with Day 1 vs Day 2 hourly/interval traffic & PRB comparison).
4. **Phase 4 — 1:30 Change Request & Final Submission:**
   * Apply the unlocked Change Request to config/pipeline, re-run to get **A6 & A7**, verify Console updates, finalize `README.md` (with Receipt on Line 1), and push final Git commits before `3:00`.

---

Ready to start **Phase 1** (setting up `.gitignore`/Git and running the data audit to find the data dictionary error)?

---

## Turn 3 — User (`2026-12-14T06:26:31Z`)

ok so now start building with the proj, here the repo link for commit and push https://github.com/aryanbrahmane/night_shift_handover_232011.git
make sure the code is clean rreadble and high quality, also make sure to use good tech, even the dashboard use modern tech [dont use basic] also make the dash visual as well, use only he given data files, well lateron host this [lmk if asked if y then rendr?], commit in every 15-20 mins to the repo, follow all the proj details, make this proja professional industr level and with world class uiux! also try to put some standout catcy feats and uiux!
make sure to test the edges cases and api as well
also follow a prof proj structure - folders nd files

### Assistant (`2026-12-14T06:36:33Z`)

The Night Shift Handover streaming pipeline, FastAPI backend, automated test suite, and React NOC console are built, verified, and pushed to your GitHub repository (`main`, commits `1760a09` and `97c58a1`). None of the CSV datasets are tracked or committed (`.gitignore` excludes `*.csv` and `output/`).

---

### 1. Assessment Answers (`A1`–`A5`)
Enter these in the portal's **Answers** tab:

* **A1 (Clean readings):** `273269` *(5,460 duplicates dropped by highest `ingest_seq` per R1)*
* **A2 (Total traffic, GB):** `71476.35` *(79 counter resets handled per R3)*
* **A3 (Unplanned incidents):** `18` *(23 total site incidents; 5 fully inside IST→UTC maintenance windows per R4–R6)*
* **A4 (Mean PRB, %):** `42.09` *(across 271,898 non-empty samples per R7)*
* **A5 (Sleeping cells):** `MH3566-1,MH4633-2,MH7078-3,MH7901-3`

---

### 2. Data Dictionary Bug Discovered
The data dictionary states `prb_util` is a percentage (`0–100`) for **ALPHA** and **CHARLIE**, and a ratio (`0–1`) for **BRAVO**. Auditing the actual CSVs shows:
* **ALPHA:** `0.0` to `99.5` (mean `42.0067`) — **percentage**
* **BRAVO:** `0.0` to `99.5` (mean `42.0828`) — **percentage**
* **CHARLIE:** `0.0` to `0.995` (mean `0.4221`) — **ratio (0–1)**

`config.json` (`rules.vendor_prb_scale`) scales `CHARLIE` by `100.0` and leaves `ALPHA` and `BRAVO` at `1.0`. This is documented in [README.md](file:///d:/ABs%20Docs/night_shift_handover/README.md).

---

### 3. Architecture & Implemented Files

* **Config & Domain Models:** [config.json](file:///d:/ABs%20Docs/night_shift_handover/config.json), [src/config.py](file:///d:/ABs%20Docs/night_shift_handover/src/config.py), [src/models.py](file:///d:/ABs%20Docs/night_shift_handover/src/models.py) — centralizes all R1–R7 and sleeping-cell parameters so the **1:30 Change Request** only requires updating config/rules and re-running.
* **Streaming Multi-Worker Pipeline:** [src/ingestion.py](file:///d:/ABs%20Docs/night_shift_handover/src/ingestion.py), [src/analytics.py](file:///d:/ABs%20Docs/night_
<truncated 2317 bytes>
sx): On-demand 48h per-cell drilldown and live What-If / Change-Request recomputation drawer.
* **Tests & Deployment:** [tests/test_analytics.py](file:///d:/ABs%20Docs/night_shift_handover/tests/test_analytics.py), [tests/test_pipeline.py](file:///d:/ABs%20Docs/night_shift_handover/tests/test_pipeline.py), [tests/test_api.py](file:///d:/ABs%20Docs/night_shift_handover/tests/test_api.py), [render.yaml](file:///d:/ABs%20Docs/night_shift_handover/render.yaml).

---

### 4. Verification Results
* **Streaming Benchmark (`python -m src.pipeline --benchmark`):**
  * **1 worker:** `278,729` rows in `1.1557s` → **`241,182.5 rows/sec`**
  * **4 workers:** `278,729` rows in `0.8870s` → **`314,247.7 rows/sec`**
* **Tests (`python -m pytest -v`):** **8 passed** in `0.96s` (covering R1–R7 edge cases, sleeping-cell false-positive suppression, 1-vs-4 worker parity, and FastAPI endpoints + `/api/recompute`).
* **Frontend Build (`npm --prefix frontend run build`):** `tsc -b` and `vite build` succeeded cleanly.
* **Live Server Smoke Test:** Verified `uvicorn src.api.app:app` serving the React SPA HTML (`/`), `/api/summary`, and `/api/cells/MH7901-3/series` (`574` clean rows).

---

### 5. Running Locally & Notes on Render Hosting
To launch the console in your browser right now:
```powershell
python -m uvicorn src.api.app:app --host 127.0.0.1 --port 8000
```
Then open `http://127.0.0.1:8000`.

**About Render hosting:** [render.yaml](file:///d:/ABs%20Docs/night_shift_handover/render.yaml) is included for Render, **but remember the assessment rule forbids committing the CSV files to Git**. If you deploy to Render without the CSVs in the repo, the server would need either a Render Disk containing the CSVs / `output/pipeline_result.json` (via `HANDOVER_DATA_DIR` / `HANDOVER_OUTPUT_DIR`) or local execution for grading (`Runs from the README`).

Let me know as soon as the **1:30 Change Request** unlocks so we can apply the change, generate `A6` and `A7`, paste your final receipt onto Line 1 of `README.md`, and push the final commit!

---

## Turn 4 — User (`2026-12-14T06:40:39Z`)

@[Quote] which folder nd how torun?

### Assistant (`2026-12-14T06:40:39Z`)

Run it from the **project root folder**: `d:\ABs Docs\night_shift_handover`

1. Open PowerShell (or the VS Code integrated terminal) in `d:\ABs Docs\night_shift_handover`:
   ```powershell
   cd "d:\ABs Docs\night_shift_handover"
   python -m uvicorn src.api.app:app --host 127.0.0.1 --port 8000
   ```
2. Open your browser and go to:
   **http://127.0.0.1:8000**

*(Keep that terminal window open while using the console; press `Ctrl + C` in the terminal when you want to stop the server.)*

---

## Turn 5 — User (`2026-12-14T06:53:13Z`)

ok great job now explain me everything the ps, impl done, code, overall flow, feats, tech used, everything in detail ez to understand way, as now i hvnt even knw singke thing abt ths so from ps to impl everythign i need to knw right properly so give me tht!

### Assistant (`2026-12-14T06:53:13Z`)

Here is a complete, plain-English guide to everything in this project—from the problem statement to every piece of code—so you can understand it thoroughly and explain it confidently in a 10-minute engineering interview.

---

### 1. The Problem Statement (In Plain English)

Imagine you just started your shift at a mobile network operations center (NOC). There are **160 cell towers (`site_id`)**, and each tower has **3 directional antennas (`cell_id`, sectors `-1`, `-2`, `-3`)** = **480 cells total**.

Every 5 minutes over **48 hours** (`2026-12-07 00:00 UTC` to `2026-12-09 00:00 UTC` = **576 intervals**; Day 2 starts at interval `288`), each cell sends a status row.

You were given 3 CSV files:
1. **`kpi_5min.csv`** (`278,729` rows): The live-style arrival stream of 5-minute sensor readings, ordered by arrival (`ingest_seq`), NOT by timestamp (`ts`). Rows can arrive late (up to 2 hours) or be sent twice (duplicates).
2. **`cells.csv`** (`480` rows): Metadata for every cell—which `site_id`, `cluster`, `vendor` (`ALPHA`, `BRAVO`, `CHARLIE`), `band_mhz`, and whether it was `decommissioned` at a certain UTC time.
3. **`maintenance.csv`** (`9` rows): Approved maintenance windows in **India Standard Time (`IST = UTC+05:30`)**. Note: an approved window does *not* guarantee work actually happened.

#### The 7 Rules (`R1`–`R7`) + Sleeping Cells
* **R1 (Duplicates):** Only 1 reading per `(cell_id, ts)` is allowed. If duplicates exist, **highest `ingest_seq` wins**. *(Result: `273,269` clean readings = **A1**).*
* **R2 (Late rows):** Rows can arrive out of `ts` order (up to 2 hours late), so we must sort each cell's readings by `ts` before computing traffic or streaks.
* **R3 (Traffic from a running counter):** `dl_bytes_total` is like a car's odometer—it keeps climbing.
  * 5-min traffic = `current - previous`
  * If `current < previous`, the cell restarted and the counter reset → 5-min traffic = `current`
  * A cell's very first reading counts as `0`
  * `1 GB = 1,000,000,000` bytes *(Result: `71,476.35 GB` =
<truncated 8425 bytes>
er/tests/test_pipeline.py)**: Proves `workers=1` and `workers=4` give identical results.
* **[tests/test_api.py](file:///d:/ABs%20Docs/night_shift_handover/tests/test_api.py)**: Tests all FastAPI endpoints + `/api/recompute`.

---

### 4. Tech Stack Summary (Why We Chose Each)

| Layer | Tech | Why |
| :--- | :--- | :--- |
| **Streaming & Parallelism** | Python 3.12 + `multiprocessing` (`spawn`) + `Queue` | Zero external dependencies, true line-by-line file streaming, 314k+ rows/sec with 4 workers. |
| **API Server** | FastAPI + Uvicorn + Pydantic | Fast, typed REST APIs, automatic request validation for `/api/recompute`, and serves the built React app on a single port. |
| **Frontend UI** | React 18 + TypeScript + Tailwind CSS + Vite | Industry-standard, type-safe component architecture with a clean dark NOC theme. |
| **Visualizations** | HTML5 Canvas + Recharts + Lucide Icons | Canvas renders `276,480` heatmap cells smoothly at 60fps; Recharts renders interactive time-series charts. |
| **Testing** | Pytest + FastAPI `TestClient` | Fast, self-contained tests that run without needing the 18 MB CSV in Git. |

---

### 5. How to Handle a Live Change (At 1:30 or in the Interview)

If an engineer or the 1:30 Change Request asks to change a rule:
1. **Parameter / Threshold change** (e.g., *"Change incident minimum from 2 to 3 intervals"*, *"Use binary GiB `1024^3` instead of `1e9`"*, *"Partial overlap with maintenance counts as planned"*, *"Change `avail_sec` down threshold"*):
   * Edit **[config.json](file:///d:/ABs%20Docs/night_shift_handover/config.json)** (or use the **Rule Config** drawer in the UI) and re-run `python -m src.pipeline --benchmark`.
2. **Logic change** (e.g., *"Count missing rows as down"* or *"Exclude decommissioned cells from traffic"*):
   * Those live in single, well-isolated functions in **[src/analytics.py](file:///d:/ABs%20Docs/night_shift_handover/src/analytics.py)** (`detect_cell_down_streaks`, `compute_cell_traffic_volumes`, `merge_and_classify_site_incidents`, `detect_sleeping_cell`).

---

## Turn 6 — User (`2026-12-14T07:28:19Z`)

now lets make this even better, uiux is good but not world class has ai slopish design so improve that, improve the overall proj as welll

u cn add following thnigs as well [if build alr then leve but if good thn implement]
Tier 1: cheap and high-impact (do these)
A "Data quality and findings" panel in the console.
Show the rows read, the duplicates dropped, the rows per vendor, and the PRB range per vendor before and after normalisation.
Add a one-line banner for the wrong dictionary line: "Dictionary says X, data shows Y, we used Y."
It proves you investigated instead of trusting the page. The brief literally tests this.
Evidence for every claim.
Each incident row shows site, cells, start and end in UTC and IST, duration, planned or unplanned, and the matching ticket (or "no ticket").
Each sleeping cell shows a sparkline of day 1 vs day 2 with the dead window highlighted, plus its availability.
Evaluators open the console first, so the "why" should be visible at a glance.
A confidence score on sleeping cells.
Rank suspects by how much traffic was expected (day-1 same-slot volume) against how little was seen, over how many intervals.
Submit only the high-confidence ones in A5, since wrong guesses cost marks. Show borderline ones in the console as "watchlist" and keep them out of the answer.
A benchmark script and README table.
bench.py prints rows/sec for 1, 2 and 4 workers, and you paste the table into the README.
Be honest if 4 workers isn't faster (Python's overhead can eat the gain). The rubric says "honest and clear", and an honest note about why beats a faked speedup.
One-command run. python run.py does everything, and python serve.py opens the console. This is the "Runs from the README" 5 marks, and a failed run on the evaluator's machine is the fastest way to lose their goodwill.

make sure to keep committinh as well
do ur perfcet 100% bestt

## Turn 7 — User (`2026-12-14T07:45:49Z`)

continue from where stopped

### Assistant (`2026-12-14T07:46:14Z`)

Running `pytest`, building the updated React bundle, and verifying the pipeline outputs before committing and pushing to GitHub.

---

### Assistant (`2026-12-14T07:47:47Z`)

All requested upgrades are implemented, tested, verified end-to-end, and pushed to `main` (commit `0ec9fc1`).

---

### 1. Industrial NOC UI Redesign (No AI-Slop Aesthetics)
Replaced the glowing/pill-heavy layout with a crisp, Grafana/Datadog-inspired dark engineering console (`#08090c` canvas, `#0f1117` panels, `1px` `#1d212b` hairline dividers, `JetBrains Mono` tabular numerals, and strict status colors only):

* **Data Quality & Vendor Normalisation Panel** ([KpiCards.tsx](file:///d:/ABs%20Docs/night_shift_handover/frontend/src/components/KpiCards.tsx)):
  * **One-line Dictionary Audit Callout:** *"Dictionary says ALPHA & CHARLIE send percentage (0-100) and BRAVO sends ratio (0-1); data shows ALPHA & BRAVO send percentage (0-99.5) and CHARLIE sends ratio (0-0.995) — we normalized CHARLIE x100."*
  * **Ingestion Funnel Strip:** `278,729` rows read → `5,460` duplicates dropped → `273,269` clean readings (`98.04%`), `1,371` empty PRB values skipped, `5` decommissioned cells tracked.
  * **Before vs. After Normalisation Table:** Shows exact `Clean Rows`, `Empty PRB`, `Raw PRB Range`, `Raw Mean`, `Scale Applied` (`×1` vs `×100`), `Normalised Range`, and `Normalised Mean` (`42.02%` ALPHA, `42.09%` BRAVO, `42.23%` CHARLIE).
* **Full Evidence on Every Incident** ([IncidentsView.tsx](file:///d:/ABs%20Docs/night_shift_handover/frontend/src/components/IncidentsView.tsx)):
  * Each incident row shows `Type`, `Site` (`cluster` · `vendor`), clickable `Affected Cells`, **Start (`UTC` & `IST`)**, **End (`UTC` & `IST`)**, `Duration`, and `Ticket` (e.g., `CHG-20420` or `no ticket`).
* **Confidence Ranking, Sparklines & Borderline Watchlist** ([SleepingCellsView.tsx](file:///d:/ABs%20Docs/night_shift_handover/frontend/src/components/SleepingCellsView.tsx), [src/analytics.py](file:///d:/ABs%20Docs/night_shift_handover/src/analytics.py)):
  * Ranks suspects (`0–100`) by expected Day-1 traffic volume, suppression ratio, and consecutive silent intervals while `avail_sec > 0`.
  * Each suspect displays an **inline SVG Day 
<truncated 109 bytes>
eparates **4 high-confidence suspects** in `A5` (`MH3566-1`, `MH4633-2`, `MH7078-3`, `MH7901-3`) from **8 borderline low-traffic anomalies** surfaced in the **Borderline Watchlist (Excluded from A5)**.

---

### 2. One-Command Runners & Honest Benchmark
* **[run.py](file:///d:/ABs%20Docs/night_shift_handover/run.py):** `python run.py` runs the streaming pipeline (`4` workers), prints `A1–A5` and data quality stats, ensures `frontend/dist` is built, and writes `output/pipeline_result.json` (pass `--serve` to also launch the UI).
* **[serve.py](file:///d:/ABs%20Docs/night_shift_handover/serve.py):** `python serve.py` builds/runs the pipeline if artifacts are missing, starts Uvicorn on `127.0.0.1:8000`, and automatically opens the console in your browser.
* **[bench.py](file:///d:/ABs%20Docs/night_shift_handover/bench.py):** Benchmarks `1`, `2`, and `4` workers (`2` runs each) and prints a Markdown table + honest explanation of Windows `spawn` and IPC overhead:

| Workers | Rows Streamed | Mean Elapsed (s) | Throughput (rows/sec) | Speedup vs 1W |
| :---: | ---: | ---: | ---: | :---: |
| **1** | 278,729 | 1.9909 | 140,001.5 | 1.00x |
| **2** | 278,729 | 1.4308 | 194,799.6 | 1.39x |
| **4** | 278,729 | 1.4312 | 194,758.8 | 1.39x |

*Updated [README.md](file:///d:/ABs%20Docs/night_shift_handover/README.md) includes this exact table, vendor normalization audit, and one-command setup.*

---

### 3. Verification Results
* **`python -m pytest -v`:** **8 passed** (including `start_ist` formatting, vendor raw/normalized PRB stats, confirmed vs. watchlist sleeping-cell tiering, 1-vs-4 worker parity, and API endpoints).
* **`npm --prefix frontend run build`:** TypeScript `tsc -b` and `vite build` succeeded cleanly.
* **`python run.py` & live FastAPI smoke test:** Confirmed `/`, `/api/summary`, `/api/incidents`, and `/api/sleeping` (`count: 4`, `watchlist_count: 8`) return HTTP 200 with exact `A1–A5` values.

To open the redesigned console right now from `d:\ABs Docs\night_shift_handover`:
```powershell
python serve.py
```

---

## Turn 8 — User (`2026-12-14T07:48:58Z`)

how to run

### Assistant (`2026-12-14T07:49:05Z`)

Open PowerShell in **`d:\ABs Docs\night_shift_handover`**:

1. **Run the pipeline & check answers (`A1–A5`):**
   ```powershell
   python run.py
   ```
2. **Open the web console (starts server + opens `http://127.0.0.1:8000` in your browser):**
   ```powershell
   python serve.py
   ```
   *(Or do both in one command: `python run.py --serve`)*

**Other useful commands:**
* **Benchmark 1, 2, and 4 workers:** `python bench.py`
* **Run all automated tests:** `python -m pytest -v`

---

## Turn 9 — User (`2026-12-14T07:51:14Z`)

we got the change req,

### Assistant (`2026-12-14T07:56:04Z`)

I have implemented full incremental **Change Request** support so that late rows and the `3`-interval incident rule apply **without re-reading `kpi_5min.csv`** (and pushed commit `2c620c0` to `main`).

### What Was Built for the Change Request
1. **Checkpoint Persistence (`output/checkpoint.pkl`):** `python run.py` now saves the clean deduplicated state (`273,269` readings partitioned by `site_id`) alongside baseline `A1–A5`.
2. **Incremental Late Merger (`apply_late_feed_incremental` in [src/ingestion.py](file:///d:/ABs%20Docs/night_shift_handover/src/ingestion.py) & `apply_change_request` in [src/pipeline.py](file:///d:/ABs%20Docs/night_shift_handover/src/pipeline.py)):**
   * Loads `output/checkpoint.pkl` (never opens `kpi_5min.csv`).
   * Streams **only `kpi_late.csv`** row-by-row and applies Rule R1 (`highest ingest_seq wins`)—tracking gaps filled, readings replaced, and stale rows ignored.
   * Re-evaluates analytics with `min_incident_intervals = 3` and outputs **`A6`** (`Total traffic after the change, GB`) and **`A7`** (`Unplanned incidents after the change`).
3. **One-Command Runner & UI Support:**
   * CLI: [apply_change.py](file:///d:/ABs%20Docs/night_shift_handover/apply_change.py) (`python apply_change.py`)
   * API & Console: `POST /api/apply-change` and a dedicated **Change Request Applied (A6 / A7)** card strip in [KpiCards.tsx](file:///d:/ABs%20Docs/night_shift_handover/frontend/src/components/KpiCards.tsx).
4. **Tests (`python -m pytest -v`):** **9 passed** (including `test_incremental_change_request_does_not_reread_main_feed`, which deletes `kpi_5min.csv` before applying `kpi_late.csv` to prove the main feed is never re-read).

---

### Next Step: Download `kpi_late.csv`
`kpi_late.csv` is not in `d:\ABs Docs\night_shift_handover\` yet.

1. Click **Download kpi_late.csv** on the assessment page and move/save `kpi_late.csv` into **`d:\ABs Docs\night_shift_handover\`** (right next to `kpi_5min.csv`).
2. Tell me once it's there (or run `python apply_change.py` yourself), and I will immediately compute **`A6`** and **`A7`**, verify the Console, and help you paste your final receipt into `README.md` and push the final commit!

---

## Turn 10 — User (`2026-12-14T07:57:37Z`)

done downlaeded

### Assistant (`2026-12-14T08:00:18Z`)

I applied **`kpi_late.csv`** incrementally from `output/checkpoint.pkl` (using `apply_change.py`, **without re-reading `kpi_5min.csv`**) and cross-verified the exact output against a full reference merge.

---

### Post-Change Answers (`A6` & `A7`)
Enter these in the **Answers** tab under *"After the change request"*:

* **A6 (Total traffic after the change, GB):** `71477.26` *(up from baseline `71476.35` GB)*
* **A7 (Unplanned incidents after the change):** `14` *(down from baseline `18`: 5 short 2-interval unplanned outages filtered out under the new `>= 3` rule, plus 1 new unplanned outage on `MH6969` from `kpi_late.csv`: `18 - 5 + 1 = 14`)*

---

### Change Request Execution & Verification Summary
* **Incremental Execution (`python apply_change.py`):**
  * `re_read_main_feed`: **`False`** (loaded `output/checkpoint.pkl`)
  * Streamed `kpi_late.csv`: **`101` rows** in **`0.2446s`** (`69` gaps filled, `32` existing rows replaced by higher `ingest_seq`, `0` ignored; `14` sites affected)
  * Clean readings updated: `273,269` → **`273,338`** (Mean PRB: `42.09%`, Sleeping cells: `MH3566-1,MH4633-2,MH7078-3,MH7901-3`)
* **Independent Parity Check:** Full scan across `kpi_5min.csv` + `kpi_late.csv` matched identically (`clean=273338`, `A6=71477.26`, `A7=14`, `planned=5`).
* **Tests & Live Console:** `python -m pytest -v` (**9 passed**); live FastAPI `/api/summary` verified returning `A1–A7` and `change_request.applied = True`. Updated [README.md](file:///d:/ABs%20Docs/night_shift_handover/README.md) committed and pushed (`d2cafe1`).

---

### Final Submission Checklist
1. Enter **`A6 = 71477.26`** and **`A7 = 14`** on the assessment portal (verify `A1–A5` are filled too).
2. Click **Generate receipt** in the **Answers** tab.
3. Paste the receipt onto **Line 1** of [README.md](file:///d:/ABs%20Docs/night_shift_handover/README.md) (replacing `RECEIPT_PLACEHOLDER_PASTE_ON_LINE_1`), or paste the receipt here and I will update & push it for you!
4. Commit and push the final `README.md` update, then submit your repository link + receipt on the submission form before `3:00`.

---

## Turn 11 — User (`2026-12-14T08:02:35Z`)

Failed to load resource: the server responded with a status of 404 (Not Found) [fix this if this issue still persists as i saw it later]

then: 
now fristly verify test everything and push final to github update readme as well,,, and deploy on render to share love link as well

ans these as well: DigiPlus IT Campus Assessment - Night shift handover - Submission
Submit once, before the 3-hour clock ends. You need your public Git repository link and the receipt code from the Answers tab of the assignment page. Takes 2 minutes.
When you submit this form, it will not automatically collect your details like name and email address unless you provide it yourself.
Required
1.Full name
Aryan Brahmane
2.Roll number (exactly as you typed it on the assignment page)
232011
3.Branch (Computer / IT / EXTC)
Computer Engineering
4.Email address
aryanbrahmane@gmail.com
5.Public Git repository link
Enter your answer
6.Receipt code from the Answers tab (starts with DGP1.). Paste the whole code.
Enter your answer

7.Live link or screen recording link (optional)
Enter your answer
8.Which AI tools did you use?
Claude [dev, ideas], Antigravity [dev], Gemini [research]
9.AI Chat Session Public Link (OpenAI, Claude) for other tools upload complete markdown file in Github and share the link 
Enter your answer
10.What was the hardest part, and what did you leave out?
Enter your answer

11.How confident are you that you can explain every part of your code to an engineer?
final receipt: DGP1.eyJ2IjoxLCJyIjoiMjMyMDExIiwibiI6IkFyeWFuIEJyYWhtYW5lIiwicyI6MTc5NzIyODA5MjcxNiwiYSI6eyJhMSI6IjI3MzI2OSIsImEyIjoiNzE0NzYuMzUiLCJhMyI6IjE4IiwiYTQiOiI0Mi4wOSIsImE1IjoiTUgzNTY2LTEsTUg0NjMzLTIsTUg3MDc4LTMsTUg3OTAxLTMiLCJhNiI6IjcxNDc3LjI2IiwiYTciOiIxNCJ9LCJ0Ijp7ImExIjpbNTIzMTQzNiw1MjMyODAzXSwiYTIiOls1MjQ1MDk3LDUyNDUwOTddLCJhMyI6WzUyNjAzNTgsNTI2MDM1OF0sImE0IjpbNTI2ODYzMyw1MjY4NjMzXSwiYTUiOls1MjkzODg2LDUyOTM4ODZdLCJhNiI6WzcyMzI5NzMsNzIzMjk3M10sImE3IjpbNzIzOTU4Miw3MjM5NzU4XX0sImNyIjo1NTcwNzU2LCJnIjo3MjQyNjkxfQ.1afznct

### Assistant (`2026-12-14T08:05:25Z`)

Building the React production bundle, running the full test suite, and verifying both the initial pipeline and incremental change request (`apply_change.py`).

---

