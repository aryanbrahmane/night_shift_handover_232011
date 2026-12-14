import { useState } from "react";
import { ArrowDownRight, CheckCircle2, Moon, Radio } from "lucide-react";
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
import type { SleepingResponse } from "../types";

interface SleepingCellsViewProps {
  data: SleepingResponse;
  onInspectCell: (cellId: string) => void;
}

type MetricKey = "traffic" | "prb" | "rrc";

export function SleepingCellsView({ data, onInspectCell }: SleepingCellsViewProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [metric, setMetric] = useState<MetricKey>("traffic");

  const active = data.sleeping_cells[selectedIdx] ?? data.sleeping_cells[0];

  if (!active) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#0b1120] p-12 text-center text-sm text-slate-400">
        No sleeping cells detected under current thresholds.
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
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left rail: Suspects list */}
      <div className="space-y-3 lg:col-span-4">
        <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4">
          <div className="flex items-center gap-2">
            <Moon className="h-4 w-4 text-violet-400" />
            <h2 className="text-sm font-semibold text-white">
              Sleeping Cell Suspects ({data.count})
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Cells reporting 300s availability on Day 2 with 0 bytes carried during hours that carried heavy traffic on Day 1.
          </p>

          <div className="mt-4 space-y-2.5">
            {data.sleeping_cells.map((sc, idx) => {
              const selected = idx === selectedIdx;
              return (
                <button
                  key={sc.cell_id}
                  onClick={() => setSelectedIdx(idx)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    selected
                      ? "border-violet-500/60 bg-violet-500/10 shadow-lg shadow-violet-500/5"
                      : "border-slate-800 bg-[#0f172a]/70 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-bold text-white">{sc.cell_id}</span>
                    <span className="rounded-full border border-violet-500/40 bg-violet-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-200">
                      {sc.confidence}% conf
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-400">
                    {sc.site_id} · {sc.cluster} · {sc.vendor} ({sc.band_mhz} MHz)
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-xs">
                    <span className="text-slate-300">
                      Silent <strong className="text-violet-300">{sc.duration_minutes}m</strong> (
                      {sc.sleep_intervals} slots)
                    </span>
                    <span className="flex items-center gap-1 font-mono text-rose-400">
                      <ArrowDownRight className="h-3.5 w-3.5" />
                      {sc.day1_baseline_gb} → 0 GB
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right panel: Forensic evidence */}
      <div className="space-y-4 lg:col-span-8">
        <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="font-mono text-lg font-bold text-white">{active.cell_id}</h3>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> Reported avail_sec = 300
                </span>
              </div>
              <p className="mt-1 font-mono text-xs text-slate-400">
                Sleep Window: {active.start_utc} → {active.end_utc} ({active.duration_minutes} mins)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-slate-800 bg-[#0f172a] p-0.5">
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
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      metric === k
                        ? "bg-violet-500/25 text-violet-200"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <button
                onClick={() => onInspectCell(active.cell_id)}
                className="flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
              >
                <Radio className="h-3.5 w-3.5" /> Full 48h Drilldown
              </button>
            </div>
          </div>

          {/* Evidence summary stats */}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-[#0f172a]/70 p-3">
              <div className="text-[11px] text-slate-400">Day 1 Same-Window Traffic</div>
              <div className="mt-1 font-mono text-base font-bold text-cyan-300">
                {active.day1_baseline_gb} GB
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                avg {active.day1_window_avg_mb_per_5m} MB / 5m
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0f172a]/70 p-3">
              <div className="text-[11px] text-slate-400">Day 2 Same-Window Traffic</div>
              <div className="mt-1 font-mono text-base font-bold text-rose-400">
                {active.day2_window_traffic_gb} GB
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                0 bytes across {active.sleep_intervals} slots
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0f172a]/70 p-3">
              <div className="text-[11px] text-slate-400">Window PRB Collapse</div>
              <div className="mt-1 font-mono text-base font-bold text-amber-300">
                {active.day1_window_avg_prb}% → {active.day2_window_avg_prb}%
              </div>
              <div className="font-mono text-[10px] text-slate-500">idle noise floor only</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0f172a]/70 p-3">
              <div className="text-[11px] text-slate-400">Window RRC Users</div>
              <div className="mt-1 font-mono text-base font-bold text-violet-300">
                {active.day1_window_avg_rrc} → {active.day2_window_avg_rrc}
              </div>
              <div className="font-mono text-[10px] text-slate-500">0 call attempts</div>
            </div>
          </div>

          {/* Aligned 24h Day 1 vs Day 2 chart */}
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">
                24-Hour Time-of-Day Comparison: Day 1 Baseline vs. Day 2 ({m.label})
              </span>
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span className="h-0.5 w-3 bg-cyan-400" /> Day 1 (Normal)
                </span>
                <span className="flex items-center gap-1.5 text-violet-300">
                  <span className="h-0.5 w-3 bg-rose-400" /> Day 2 (Anomaly)
                </span>
              </div>
            </div>

            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={active.series} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="time_utc" stroke="#64748b" tick={{ fontSize: 10 }} interval={23} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      borderColor: "#334155",
                      borderRadius: "10px",
                      fontSize: "12px",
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
                    stroke="#22d3ee"
                    strokeWidth={1.75}
                    dot={false}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey={m.d2Key}
                    name={`Day 2 (${m.unit})`}
                    stroke="#f43f5e"
                    strokeWidth={2}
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
  );
}
