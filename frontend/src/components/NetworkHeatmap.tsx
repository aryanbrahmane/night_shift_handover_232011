import { useEffect, useMemo, useRef, useState } from "react";
import { Search, ZoomIn, ZoomOut } from "lucide-react";
import type { CellSummary, HeatmapResponse } from "../types";

interface NetworkHeatmapProps {
  data: HeatmapResponse;
  onInspectCell: (cellId: string) => void;
}

type FilterMode = "all" | "incidents" | "sleeping" | "decommissioned";

const STATE_INFO: Record<number, { label: string; color: string }> = {
  0: { label: "Missing Row", color: "#334155" },
  1: { label: "Healthy (Active)", color: "#10b981" },
  2: { label: "Decommissioned Silence", color: "#1e293b" },
  3: { label: "Single Down (Not Incident)", color: "#f59e0b" },
  4: { label: "Unplanned Outage", color: "#ef4444" },
  5: { label: "Planned Maintenance", color: "#3b82f6" },
  6: { label: "Sleeping Cell (0 Traffic)", color: "#a855f7" },
};

function idxToUtcAndIst(feedStartUtc: string, intervalSec: number, idx: number) {
  const baseMs = Date.parse(feedStartUtc) + idx * intervalSec * 1000;
  const utc = new Date(baseMs).toISOString().replace(".000Z", "Z");
  const istDate = new Date(baseMs + 330 * 60 * 1000);
  const ist = istDate.toISOString().slice(0, 16).replace("T", " ") + " IST";
  return { utc, ist };
}

export function NetworkHeatmap({ data, onInspectCell }: NetworkHeatmapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [clusterFilter, setClusterFilter] = useState<string>("ALL");
  const [vendorFilter, setVendorFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [zoom, setZoom] = useState<number>(1);
  const [panStart, setPanStart] = useState<number>(0);
  const [hoverInfo, setHoverInfo] = useState<{
    cell: CellSummary;
    idx: number;
    state: number;
    x: number;
    y: number;
  } | null>(null);

  const cellMap = useMemo(() => {
    const m = new Map<string, CellSummary>();
    for (const c of data.cells) m.set(c.cell_id, c);
    return m;
  }, [data.cells]);

  const clusters = useMemo(
    () => Array.from(new Set(data.cells.map((c) => c.cluster))).sort(),
    [data.cells]
  );
  const vendors = useMemo(
    () => Array.from(new Set(data.cells.map((c) => c.vendor))).sort(),
    [data.cells]
  );

  const filteredIndices = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out: number[] = [];
    data.heatmap.cell_ids.forEach((cid, i) => {
      const meta = cellMap.get(cid);
      if (!meta) return;
      if (filterMode === "incidents" && !meta.has_incident) return;
      if (filterMode === "sleeping" && !meta.is_sleeping) return;
      if (filterMode === "decommissioned" && meta.status !== "decommissioned") return;
      if (clusterFilter !== "ALL" && meta.cluster !== clusterFilter) return;
      if (vendorFilter !== "ALL" && meta.vendor !== vendorFilter) return;
      if (q && !cid.toLowerCase().includes(q) && !meta.site_id.toLowerCase().includes(q)) return;
      out.push(i);
    });
    return out;
  }, [data.heatmap.cell_ids, cellMap, filterMode, clusterFilter, vendorFilter, search]);

  const totalIntervals = data.heatmap.total_intervals;
  const visibleCols = Math.max(48, Math.floor(totalIntervals / zoom));
  const clampedPan = Math.min(panStart, Math.max(0, totalIntervals - visibleCols));

  const rowHeight = filteredIndices.length <= 40 ? 10 : filteredIndices.length <= 120 ? 4 : 2;
  const canvasHeight = Math.max(180, filteredIndices.length * rowHeight);
  const canvasWidth = 1152; // 2px per interval at 1x

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#090e1a";
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    const colWidth = canvasWidth / visibleCols;
    const matrix = data.heatmap.matrix;

    filteredIndices.forEach((cellRowIdx, renderRow) => {
      const row = matrix[cellRowIdx];
      const y = renderRow * rowHeight;
      for (let c = 0; c < visibleCols; c++) {
        const intervalIdx = clampedPan + c;
        const st = row[intervalIdx] ?? 0;
        ctx.fillStyle = STATE_INFO[st]?.color ?? "#334155";
        ctx.fillRect(c * colWidth, y, Math.ceil(colWidth), Math.max(1, rowHeight - (rowHeight > 3 ? 1 : 0)));
      }
    });

    // Day 2 boundary marker
    const d2Idx = data.heatmap.day2_start_interval;
    if (d2Idx >= clampedPan && d2Idx < clampedPan + visibleCols) {
      const x = (d2Idx - clampedPan) * colWidth;
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvasHeight);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [
    data.heatmap.matrix,
    data.heatmap.day2_start_interval,
    filteredIndices,
    visibleCols,
    clampedPan,
    rowHeight,
    canvasHeight,
  ]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || filteredIndices.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;

    const renderRow = Math.min(
      filteredIndices.length - 1,
      Math.max(0, Math.floor(relY * filteredIndices.length))
    );
    const colOffset = Math.min(visibleCols - 1, Math.max(0, Math.floor(relX * visibleCols)));
    const intervalIdx = clampedPan + colOffset;
    const cellRowIdx = filteredIndices[renderRow];
    const cid = data.heatmap.cell_ids[cellRowIdx];
    const meta = cellMap.get(cid);
    if (!meta) return;

    setHoverInfo({
      cell: meta,
      idx: intervalIdx,
      state: data.heatmap.matrix[cellRowIdx][intervalIdx] ?? 0,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const handleClick = () => {
    if (hoverInfo) {
      onInspectCell(hoverInfo.cell.cell_id);
    }
  };

  const startLabel = idxToUtcAndIst(data.heatmap.feed_start_utc, data.heatmap.interval_seconds, clampedPan).utc;
  const endLabel = idxToUtcAndIst(
    data.heatmap.feed_start_utc,
    data.heatmap.interval_seconds,
    Math.min(totalIntervals - 1, clampedPan + visibleCols - 1)
  ).utc;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Network Cell Health Matrix ({filteredIndices.length} / {data.heatmap.cell_ids.length} cells ×{" "}
              {visibleCols} intervals)
            </h2>
            <p className="text-xs text-slate-400">
              High-DPI Canvas map of every 5-minute interval. Hover to inspect; click any cell row for full 48h telemetry.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["all", "All Cells"],
                ["incidents", "With Incidents"],
                ["sleeping", "Sleeping"],
                ["decommissioned", "Decommissioned"],
              ] as [FilterMode, string][]
            ).map(([id, lbl]) => (
              <button
                key={id}
                onClick={() => setFilterMode(id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  filterMode === id
                    ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                    : "border border-slate-800 bg-[#0f172a] text-slate-400 hover:text-slate-200"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Filters & Zoom bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search cell or site..."
                className="w-44 rounded-lg border border-slate-800 bg-[#0f172a] py-1.5 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500/50 focus:outline-none"
              />
            </div>

            <select
              value={clusterFilter}
              onChange={(e) => setClusterFilter(e.target.value)}
              className="rounded-lg border border-slate-800 bg-[#0f172a] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
            >
              <option value="ALL">All Clusters</option>
              {clusters.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="rounded-lg border border-slate-800 bg-[#0f172a] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
            >
              <option value="ALL">All Vendors</option>
              {vendors.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setZoom(1);
                setPanStart(0);
              }}
              className="rounded-lg border border-slate-800 bg-[#0f172a] px-2 py-1 text-xs text-slate-300 hover:border-slate-700"
            >
              Full 48h
            </button>
            <button
              onClick={() => {
                setZoom(2);
                setPanStart(0);
              }}
              className="rounded-lg border border-slate-800 bg-[#0f172a] px-2 py-1 text-xs text-slate-300 hover:border-slate-700"
            >
              Day 1
            </button>
            <button
              onClick={() => {
                setZoom(2);
                setPanStart(data.heatmap.day2_start_interval);
              }}
              className="rounded-lg border border-slate-800 bg-[#0f172a] px-2 py-1 text-xs text-slate-300 hover:border-slate-700"
            >
              Day 2
            </button>
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0f172a] px-1.5 py-1">
              <button
                onClick={() => setZoom((z) => Math.max(1, z / 2))}
                className="p-0.5 text-slate-400 hover:text-white"
                title="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="px-1 font-mono text-[11px] text-cyan-300">{zoom}×</span>
              <button
                onClick={() => setZoom((z) => Math.min(8, z * 2))}
                className="p-0.5 text-slate-400 hover:text-white"
                title="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Pan slider when zoomed */}
        {zoom > 1 && (
          <div className="mt-3 flex items-center gap-3">
            <span className="font-mono text-[11px] text-slate-400">{startLabel}</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, totalIntervals - visibleCols)}
              value={clampedPan}
              onChange={(e) => setPanStart(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-cyan-400"
            />
            <span className="font-mono text-[11px] text-slate-400">{endLabel}</span>
          </div>
        )}

        {/* Legend */}
        <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
          {Object.entries(STATE_INFO).map(([code, info]) => (
            <span key={code} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: info.color }}
              />
              {info.label}
            </span>
          ))}
        </div>

        {/* Canvas viewport */}
        <div className="relative mt-4 overflow-hidden rounded-xl border border-slate-800 bg-[#060911]">
          {filteredIndices.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400">
              No cells match the current filter.
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              width={canvasWidth}
              height={canvasHeight}
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHoverInfo(null)}
              onClick={handleClick}
              className="block w-full cursor-crosshair"
              style={{ maxHeight: "640px", imageRendering: "pixelated" }}
            />
          )}

          {hoverInfo && (
            <div
              className="pointer-events-none absolute z-20 w-64 rounded-xl border border-slate-700 bg-slate-950/95 p-3 text-xs shadow-2xl backdrop-blur"
              style={{
                left: Math.min(hoverInfo.x + 14, 760),
                top: Math.max(8, hoverInfo.y - 60),
              }}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-white">{hoverInfo.cell.cell_id}</span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                  {hoverInfo.cell.vendor} · {hoverInfo.cell.cluster}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 font-medium">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: STATE_INFO[hoverInfo.state]?.color }}
                />
                <span className="text-slate-200">{STATE_INFO[hoverInfo.state]?.label}</span>
              </div>
              <div className="mt-1.5 space-y-0.5 font-mono text-[10px] text-slate-400">
                <div>
                  Slot #{hoverInfo.idx} ·{" "}
                  {idxToUtcAndIst(data.heatmap.feed_start_utc, data.heatmap.interval_seconds, hoverInfo.idx).utc}
                </div>
                <div>
                  {idxToUtcAndIst(data.heatmap.feed_start_utc, data.heatmap.interval_seconds, hoverInfo.idx).ist}
                </div>
                <div className="pt-1 text-cyan-400">Click row to inspect 48h series →</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
