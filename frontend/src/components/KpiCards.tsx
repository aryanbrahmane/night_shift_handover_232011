import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Gauge,
  HardDrive,
  Info,
  Moon,
} from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SummaryResponse } from "../types";

interface KpiCardsProps {
  summary: SummaryResponse;
  onSelectTab: (tab: "incidents" | "sleeping" | "heatmap") => void;
  onInspectCell: (cellId: string) => void;
}

export function KpiCards({ summary, onSelectTab, onInspectCell }: KpiCardsProps) {
  const { answers, telemetry, vendors, clusters, hourly_trend } = summary;
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyValue = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const cards = [
    {
      code: "A1",
      label: "Clean Readings",
      value: answers.A1_clean_readings.toLocaleString(),
      raw: String(answers.A1_clean_readings),
      sub: `${telemetry.duplicate_rows_dropped.toLocaleString()} dupes resolved (R1)`,
      icon: Database,
      accent: "border-cyan-500/30 text-cyan-400 bg-cyan-500/10",
    },
    {
      code: "A2",
      label: "Total Traffic (48h)",
      value: `${answers.A2_total_traffic_gb.toLocaleString()} GB`,
      raw: String(answers.A2_total_traffic_gb),
      sub: `${telemetry.counter_resets} counter resets handled (R3)`,
      icon: HardDrive,
      accent: "border-emerald-500/30 text-emerald-400 bg-emerald-500/10",
    },
    {
      code: "A3",
      label: "Unplanned Incidents",
      value: String(answers.A3_unplanned_incidents),
      raw: String(answers.A3_unplanned_incidents),
      sub: `${telemetry.planned_incidents} planned inside IST windows (R5/R6)`,
      icon: AlertTriangle,
      accent: "border-rose-500/30 text-rose-400 bg-rose-500/10",
      onClick: () => onSelectTab("incidents"),
    },
    {
      code: "A4",
      label: "Mean PRB Utilisation",
      value: `${answers.A4_mean_prb_pct.toFixed(2)}%`,
      raw: answers.A4_mean_prb_pct.toFixed(2),
      sub: `${telemetry.prb_samples.toLocaleString()} valid samples · CHARLIE ×100 (R7)`,
      icon: Gauge,
      accent: "border-amber-500/30 text-amber-400 bg-amber-500/10",
    },
    {
      code: "A5",
      label: "Sleeping Cells",
      value: String(answers.A5_sleeping_cells_list.length),
      raw: answers.A5_sleeping_cells,
      sub: answers.A5_sleeping_cells,
      icon: Moon,
      accent: "border-violet-500/30 text-violet-400 bg-violet-500/10",
      onClick: () => onSelectTab("sleeping"),
    },
  ];

  const chartTrend = hourly_trend.map((h) => ({
    ...h,
    label: h.ts_utc.slice(5, 16).replace("T", " "),
  }));

  return (
    <div className="space-y-6">
      {/* Dictionary discrepancy banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-2.5 text-xs text-amber-200/90">
        <div className="flex items-center gap-2.5">
          <Info className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            <strong className="text-amber-300">Data Audit Finding:</strong> Dictionary states{" "}
            <code className="rounded bg-amber-500/15 px-1 py-0.5 text-amber-200">BRAVO</code> sends
            0–1 ratio and <code className="rounded bg-amber-500/15 px-1 py-0.5 text-amber-200">CHARLIE</code>{" "}
            sends 0–100%. Actual data shows{" "}
            <strong className="text-white">ALPHA &amp; BRAVO send 0–100%</strong>, while{" "}
            <strong className="text-white">CHARLIE sends a 0–1 ratio</strong>. Pipeline normalizes CHARLIE ×100.
          </span>
        </div>
        <button
          onClick={() => onSelectTab("heatmap")}
          className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 font-medium text-amber-300 transition hover:bg-amber-500/20"
        >
          Open 480×576 Matrix →
        </button>
      </div>

      {/* A1-A5 Official Metrics Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => {
          const Icon = c.icon;
          const copied = copiedKey === c.code;
          return (
            <div
              key={c.code}
              className={`group relative rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4 transition hover:border-slate-700 ${
                c.onClick ? "cursor-pointer" : ""
              }`}
              onClick={c.onClick}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                    {c.code}
                  </span>
                  <span className="text-xs font-medium text-slate-400">{c.label}</span>
                </div>
                <div className={`rounded-lg border p-1.5 ${c.accent}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>

              <div className="mt-3 flex items-baseline justify-between gap-2">
                <div className="font-mono text-2xl font-bold tracking-tight text-white">
                  {c.value}
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    copyValue(c.code, c.raw);
                  }}
                  className="rounded-md border border-slate-800 bg-slate-900/80 p-1.5 text-slate-400 opacity-70 transition hover:border-slate-600 hover:text-white group-hover:opacity-100"
                  title={`Copy ${c.code} answer: ${c.raw}`}
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              <p className="mt-2 truncate font-mono text-[11px] text-slate-400" title={c.sub}>
                {c.sub}
              </p>
            </div>
          );
        })}
      </div>

      {/* Sleeping cell quick-jump pills */}
      {answers.A5_sleeping_cells_list.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-500/20 bg-violet-500/5 px-4 py-2.5">
          <span className="text-xs font-medium text-violet-300">
            Day 2 Sleeping Cell Suspects:
          </span>
          {answers.A5_sleeping_cells_list.map((cid) => (
            <button
              key={cid}
              onClick={() => onInspectCell(cid)}
              className="rounded-lg border border-violet-500/30 bg-violet-500/15 px-2.5 py-1 font-mono text-xs font-medium text-violet-200 transition hover:bg-violet-500/30"
            >
              {cid}
            </button>
          ))}
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* 48h Traffic + Mean PRB Hourly Trend */}
        <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-5 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                48-Hour Network Traffic &amp; PRB Utilisation Trend
              </h2>
              <p className="text-xs text-slate-400">
                Hourly aggregated GB carried vs. normalized PRB % across all 480 cells
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-cyan-400">
                <span className="h-2 w-2 rounded-full bg-cyan-400" /> Traffic (GB/hr)
              </span>
              <span className="flex items-center gap-1.5 text-amber-400">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> Mean PRB (%)
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="trafficFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#64748b"
                  tick={{ fontSize: 10 }}
                  interval={5}
                />
                <YAxis
                  yAxisId="left"
                  stroke="#22d3ee"
                  tick={{ fontSize: 10 }}
                  tickFormatter={(v) => `${v}`}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#f59e0b"
                  tick={{ fontSize: 10 }}
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    borderColor: "#334155",
                    borderRadius: "10px",
                    fontSize: "12px",
                  }}
                />
                <ReferenceLine
                  x={chartTrend[24]?.label}
                  yAxisId="left"
                  stroke="#8b5cf6"
                  strokeDasharray="4 4"
                  label={{
                    value: "Day 2 Start",
                    fill: "#a78bfa",
                    fontSize: 10,
                    position: "insideTopLeft",
                  }}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="traffic_gb"
                  name="Traffic (GB)"
                  stroke="#22d3ee"
                  strokeWidth={2}
                  fill="url(#trafficFill)"
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="mean_prb_pct"
                  name="Mean PRB (%)"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Vendor & Cluster Breakdown */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800/90 bg-[#0b1120] p-5">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Vendor Normalization &amp; Cluster Load
            </h2>
            <p className="text-xs text-slate-400">
              Consistent ~42% PRB across vendors after CHARLIE ×100 fix
            </p>
          </div>

          <div className="space-y-2.5">
            {vendors.map((v) => (
              <div
                key={v.vendor}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0f172a]/70 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-mono font-semibold text-white">{v.vendor}</div>
                  <div className="text-[11px] text-slate-400">
                    {v.clean_rows.toLocaleString()} rows · {v.down_intervals} down slots
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-cyan-300">{v.traffic_gb.toLocaleString()} GB</div>
                  <div className="text-[11px] text-amber-300">{v.mean_prb_pct}% PRB</div>
                </div>
              </div>
            ))}
          </div>

          <div className="h-40 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clusters} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="cluster" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    borderColor: "#334155",
                    borderRadius: "8px",
                    fontSize: "11px",
                  }}
                />
                <Bar dataKey="traffic_gb" name="Traffic (GB)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
