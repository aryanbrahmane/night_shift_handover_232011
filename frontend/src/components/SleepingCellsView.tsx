import { useMemo, useState } from "react";
import { CheckCircle2, Radio, ShieldAlert } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SleepingCellReport, SleepingResponse, SleepingSeriesPoint } from "../types";

interface SleepingCellsViewProps {
  data: SleepingResponse;
  onInspectCell: (cellId: string) => void;
}

type MetricKey = "traffic" | "prb" | "rrc";

function DaySparkline({
  series,
  width = 220,
  height = 42,
}: {
  series: SleepingSeriesPoint[];
  width?: number;
  height?: number;
}) {
  const { d1Path, d2Path, sleepRect } = useMemo(() => {
    if (!series.length) return { d1Path: "", d2Path: "", sleepRect: null };
    const maxVal = Math.max(
      1,
      ...series.map((p) => Math.max(p.d1_mb ?? 0, p.d2_mb ?? 0))
    );
    const n = series.length;
    const toX = (i: number) => (i / Math.max(1, n - 1)) * width;
    const toY = (v: number) => height - 3 - (v / maxVal) * (height - 6);

    const buildPath = (getter: (p: SleepingSeriesPoint) => number | null) => {
      let d = "";
      series.forEach((p, idx) => {
        const val = getter(p);
        if (val === null) return;
        const cmd = d === "" ? "M" : "L";
        d += `${cmd}${toX(idx).toFixed(1)},${toY(val).toFixed(1)} `;
      });
      return d.trim();
    };

    const firstSleep = series.findIndex((p) => p.in_sleep_window);
    let lastSleep = -1;
    for (let i = series.length - 1; i >= 0; i--) {
      if (series[i].in_sleep_window) {
        lastSleep = i;
        break;
      }
    }

    const rect =
      firstSleep >= 0 && lastSleep >= firstSleep
        ? {
            x: toX(firstSleep),
            w: Math.max(4, toX(lastSleep) - toX(firstSleep)),
          }
        : null;

    return {
      d1Path: buildPath((p) => p.d1_mb),
      d2Path: buildPath((p) => p.d2_mb),
      sleepRect: rect,
    };
  }, [series, width, height]);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible rounded bg-[#090b10] ring-1 ring-[#1d212b]"
    >
      {sleepRect && (
        <rect
          x={sleepRect.x}
          y={0}
          width={sleepRect.w}
          height={height}
          fill="#a855f7"
          fillOpacity={0.22}
        />
      )}
      {d1Path && (
        <path d={d1Path} fill="none" stroke="#64748b" strokeWidth={1.1} strokeDasharray="2 1.5" />
      )}
      {d2Path && <path d={d2Path} fill="none" stroke="#ef4444" strokeWidth={1.35} />}
    </svg>
  );
}

export function SleepingCellsView({ data, onInspectCell }: SleepingCellsViewProps) {
  const [selectedCell, setSelectedCell] = useState<SleepingCellReport | null>(
    data.sleeping_cells[0] ?? data.watchlist_cells[0] ?? null
  );
  const [metric, setMetric] = useState<MetricKey>("traffic");

  const active =
    (selectedCell &&
      ([...data.sleeping_cells, ...data.watchlist_cells].find(
        (c) => c.cell_id === selectedCell.cell_id
      ) ??
        data.sleeping_cells[0])) ||
    data.sleeping_cells[0];

  if (!active) {
    return (
      <div className="rounded-lg border border-[#1d212b] bg-[#0f1117] p-12 text-center text-sm text-slate-400">
        No sleeping cells or watchlist anomalies detected under current thresholds.
      </div>
    );
  }

  const sleepStartTime = active.series.find((p) => p.in_sleep_window)?.time_utc;
  const sleepEndTime = [...active.series].reverse().find((p) => p.in_sleep_window)?.time_utc;

  const metricMeta: Record<
    MetricKey,
    { label: string; d1Key: "d1_mb" | "d1_prb" | "d1_rrc"; d2Key: "d2_mb" | "d2_prb" | "d2_rrc"; unit: string }
  > = {
    traffic: { label: "Traffic (MB / 5m)", d1Key: "d1_mb", d2Key: "d2_mb", unit: "MB" },
    prb: { label: "PRB Util (%)", d1Key: "d1_prb", d2Key: "d2_prb", unit: "%" },
    rrc: { label: "RRC Connected Users", d1Key: "d1_rrc", d2Key: "d2_rrc", unit: "users" },
  };
  const m = metricMeta[metric];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left rail: High-Confidence A5 Suspects ranked by Confidence */}
        <div className="space-y-3 lg:col-span-5">
          <div className="rounded-lg border border-[#1d212b] bg-[#0f1117]">
            <div className="flex items-center justify-between border-b border-[#1d212b] px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Confirmed Sleeping Cells ({data.count}) — Included in A5
                </h2>
                <p className="text-xs text-slate-400">
                  Ranked by expected Day-1 traffic vs. Day-2 silence &amp; duration
                </p>
              </div>
            </div>

            <div className="divide-y divide-[#181b24]">
              {data.sleeping_cells.map((sc, idx) => {
                const isSelected = active.cell_id === sc.cell_id;
                return (
                  <button
                    key={sc.cell_id}
                    onClick={() => setSelectedCell(sc)}
                    className={`w-full p-3.5 text-left transition ${
                      isSelected ? "bg-[#151822]" : "hover:bg-[#12151d]"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-500">#{idx + 1}</span>
                          <span className="font-mono text-sm font-semibold text-white">
                            {sc.cell_id}
                          </span>
                          <span className="rounded border border-purple-500/30 bg-purple-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-purple-300">
                            {sc.confidence}% conf
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-slate-400">
                          {sc.site_id} · {sc.cluster} · {sc.vendor} · {sc.band_mhz} MHz
                        </div>
                      </div>

                      <DaySparkline series={sc.series} width={180} height={38} />
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="text-emerald-400">
                        avail={sc.window_min_avail_sec}s (100%)
                      </span>
                      <span className="text-slate-400">
                        {sc.duration_minutes}m ({sc.sleep_intervals} slots)
                      </span>
                      <span className="text-red-400">
                        {sc.day1_baseline_gb} GB expected → 0 GB
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right panel: Detailed Forensic Evidence */}
        <div className="lg:col-span-7">
          <div className="rounded-lg border border-[#1d212b] bg-[#0f1117] p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1d212b] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-mono text-base font-semibold text-white">{active.cell_id}</h3>
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      active.tier === "confirmed"
                        ? "border-purple-500/30 bg-purple-500/10 text-purple-300"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                    }`}
                  >
                    {active.tier === "confirmed" ? "A5 Confirmed" : "Watchlist Only"}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" /> avail_sec = {active.window_avg_avail_sec}s
                  </span>
                </div>
                <p className="mt-1 font-mono text-xs text-slate-400">
                  Dead Window: {active.start_utc} → {active.end_utc} ({active.start_ist} →{" "}
                  {active.end_ist.slice(11)})
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded border border-[#252a36] bg-[#0b0d12] p-0.5">
                  {(
                    [
                      ["traffic", "Traffic MB"],
                      ["prb", "PRB %"],
                      ["rrc", "RRC Users"],
                    ] as [MetricKey, string][]
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      onClick={() => setMetric(k)}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition ${
                        metric === k
                          ? "bg-[#1a1e29] text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => onInspectCell(active.cell_id)}
                  className="flex items-center gap-1.5 rounded border border-[#252a36] bg-[#141720] px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-500"
                >
                  <Radio className="h-3.5 w-3.5 text-slate-400" /> Full 48h Series
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 divide-y divide-[#1d212b] rounded border border-[#1d212b] bg-[#0b0d12] sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
              <div className="p-3">
                <div className="text-[11px] text-slate-500">Day 1 Window Expected</div>
                <div className="mt-1 font-mono text-base font-semibold text-sky-400">
                  {active.day1_baseline_gb} GB
                </div>
                <div className="font-mono text-[10px] text-slate-500">
                  avg {active.day1_window_avg_mb_per_5m} MB/5m
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500">Day 2 Window Carried</div>
                <div className="mt-1 font-mono text-base font-semibold text-red-400">
                  {active.day2_window_traffic_gb} GB
                </div>
                <div className="font-mono text-[10px] text-slate-500">
                  0 bytes across {active.sleep_intervals} slots
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500">PRB Collapse</div>
                <div className="mt-1 font-mono text-base font-semibold text-amber-400">
                  {active.day1_window_avg_prb}% → {active.day2_window_avg_prb}%
                </div>
                <div className="font-mono text-[10px] text-slate-500">idle noise floor</div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500">RRC Users</div>
                <div className="mt-1 font-mono text-base font-semibold text-purple-400">
                  {active.day1_window_avg_rrc} → {active.day2_window_avg_rrc}
                </div>
                <div className="font-mono text-[10px] text-slate-500">
                  confidence {active.confidence}%
                </div>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  24h Time-of-Day Overlay: Day 1 Baseline vs. Day 2 ({m.label})
                </span>
                <div className="flex items-center gap-4 font-mono text-[11px]">
                  <span className="flex items-center gap-1.5 text-slate-400">
                    <span className="h-0.5 w-3 bg-sky-400" /> Day 1
                  </span>
                  <span className="flex items-center gap-1.5 text-red-400">
                    <span className="h-0.5 w-3 bg-red-500" /> Day 2
                  </span>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={active.series} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid stroke="#1d212b" strokeDasharray="2 2" vertical={false} />
                    <XAxis dataKey="time_utc" stroke="#64748b" tick={{ fontSize: 10 }} interval={23} />
                    <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b0d12",
                        borderColor: "#282e3d",
                        borderRadius: "6px",
                        fontSize: "11px",
                        fontFamily: "JetBrains Mono, monospace",
                      }}
                    />
                    {sleepStartTime && sleepEndTime && (
                      <ReferenceArea
                        x1={sleepStartTime}
                        x2={sleepEndTime}
                        fill="#a855f7"
                        fillOpacity={0.14}
                        strokeOpacity={0.3}
                      />
                    )}
                    <Line
                      type="monotone"
                      dataKey={m.d1Key}
                      name={`Day 1 (${m.unit})`}
                      stroke="#38bdf8"
                      strokeWidth={1.5}
                      dot={false}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey={m.d2Key}
                      name={`Day 2 (${m.unit})`}
                      stroke="#ef4444"
                      strokeWidth={1.8}
                      dot={false}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Borderline Watchlist (Excluded from A5) */}
      {data.watchlist_cells.length > 0 && (
        <section className="rounded-lg border border-[#1d212b] bg-[#0f1117]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d212b] px-4 py-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Borderline Watchlist ({data.watchlist_count}) — Excluded from A5
                </h3>
                <p className="text-xs text-slate-400">
                  Short low-traffic boundary streaks (4–11 slots) ranked below high-confidence cutoff so false positives do not penalize A5.
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1d212b] bg-[#13161f] font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-2.5">Cell</th>
                  <th className="px-4 py-2.5">Day 1 vs Day 2 Sparkline</th>
                  <th className="px-4 py-2.5 text-right">Confidence</th>
                  <th className="px-4 py-2.5 text-right">Streak</th>
                  <th className="px-4 py-2.5 text-right">Day 1 Avg</th>
                  <th className="px-4 py-2.5 text-right">Availability</th>
                  <th className="px-4 py-2.5">Window (UTC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#181b24] font-mono">
                {data.watchlist_cells.map((wc) => (
                  <tr
                    key={wc.cell_id}
                    onClick={() => setSelectedCell(wc)}
                    className="cursor-pointer hover:bg-[#141720]"
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-200">{wc.cell_id}</div>
                      <div className="text-[10px] text-slate-500">
                        {wc.site_id} · {wc.vendor}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <DaySparkline series={wc.series} width={160} height={32} />
                    </td>
                    <td className="px-4 py-2.5 text-right text-amber-400">{wc.confidence}%</td>
                    <td className="px-4 py-2.5 text-right text-slate-300">
                      {wc.sleep_intervals} slots ({wc.duration_minutes}m)
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-400">
                      {wc.day1_window_avg_mb_per_5m} MB/5m
                    </td>
                    <td className="px-4 py-2.5 text-right text-emerald-400">
                      {wc.window_avg_avail_sec}s
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-slate-400">
                      {wc.start_utc.slice(11, 16)} → {wc.end_utc.slice(11, 16)}Z
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
