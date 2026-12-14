import { useState } from "react";
import { AlertCircle, Check, Copy } from "lucide-react";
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
  const { answers, telemetry, dictionary_finding, change_request, vendors, clusters, hourly_trend } =
    summary;
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyValue = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1400);
  };

  const metrics = [
    {
      code: "A1",
      label: "Clean Readings",
      value: answers.A1_clean_readings.toLocaleString(),
      raw: String(answers.A1_clean_readings),
      sub: `${telemetry.duplicate_rows_dropped.toLocaleString()} dupes dropped (R1)`,
    },
    {
      code: "A2",
      label: "Total Traffic (48h)",
      value: `${answers.A2_total_traffic_gb.toLocaleString()} GB`,
      raw: String(answers.A2_total_traffic_gb),
      sub: `${telemetry.counter_resets} counter resets (R3)`,
    },
    {
      code: "A3",
      label: "Unplanned Incidents",
      value: String(answers.A3_unplanned_incidents),
      raw: String(answers.A3_unplanned_incidents),
      sub: `${telemetry.planned_incidents} planned / ${telemetry.total_incidents} total (R5–R6)`,
      onClick: () => onSelectTab("incidents"),
      highlight: "text-red-400",
    },
    {
      code: "A4",
      label: "Mean PRB Utilisation",
      value: `${answers.A4_mean_prb_pct.toFixed(2)}%`,
      raw: answers.A4_mean_prb_pct.toFixed(2),
      sub: `${telemetry.prb_samples.toLocaleString()} non-empty samples (R7)`,
    },
    {
      code: "A5",
      label: "Sleeping Cells",
      value: String(answers.A5_sleeping_cells_list.length),
      raw: answers.A5_sleeping_cells,
      sub: `${telemetry.watchlist_cells_count} borderline on watchlist`,
      onClick: () => onSelectTab("sleeping"),
      highlight: "text-purple-400",
    },
  ];

  const chartTrend = hourly_trend.map((h) => ({
    ...h,
    label: h.ts_utc.slice(5, 16).replace("T", " "),
  }));

  return (
    <div className="space-y-5">
      {/* One-line Dictionary Audit Finding Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2a2417] border-l-2 border-l-amber-500 bg-[#12110d] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2.5 text-slate-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
          <span>
            <strong className="font-semibold text-amber-400">Dictionary Audit:</strong>{" "}
            {dictionary_finding?.banner ??
              "Dictionary says ALPHA & CHARLIE send percentage (0-100) and BRAVO sends ratio (0-1); data shows ALPHA & BRAVO send percentage and CHARLIE sends ratio — we normalized CHARLIE ×100."}
          </span>
        </div>
        <button
          onClick={() => onSelectTab("heatmap")}
          className="shrink-0 rounded border border-[#252a36] bg-[#161922] px-2.5 py-1 font-mono text-[11px] text-slate-200 transition hover:border-slate-500"
        >
          View 480×576 Matrix →
        </button>
      </div>

      {/* Unified A1-A5 Precision Ledger Strip */}
      <div className="grid grid-cols-1 divide-y divide-[#1d212b] rounded-lg border border-[#1d212b] bg-[#0f1117] sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-5">
        {metrics.map((m) => {
          const copied = copiedKey === m.code;
          return (
            <div
              key={m.code}
              onClick={m.onClick}
              className={`group flex flex-col justify-between p-4 transition-colors ${
                m.onClick ? "cursor-pointer hover:bg-[#141720]" : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#1a1e29] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400">
                    {m.code}
                  </span>
                  <span className="text-xs font-medium text-slate-400">{m.label}</span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    copyValue(m.code, m.raw);
                  }}
                  title={`Copy ${m.code}: ${m.raw}`}
                  className="rounded p-1 text-slate-500 opacity-60 transition hover:bg-[#1d2230] hover:text-slate-200 group-hover:opacity-100"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              <div className={`mt-2.5 font-mono text-2xl font-semibold tracking-tight ${m.highlight ?? "text-slate-100"}`}>
                {m.value}
              </div>

              <div className="mt-1.5 font-mono text-[11px] text-slate-500">{m.sub}</div>
            </div>
          );
        })}
      </div>

      {/* A5 Confirmed Cell IDs Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1d212b] bg-[#0f1117] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            A5 Confirmed Sleeping Cells:
          </span>
          {answers.A5_sleeping_cells_list.map((cid) => (
            <button
              key={cid}
              onClick={() => onInspectCell(cid)}
              className="rounded border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 font-mono text-xs text-purple-300 transition hover:bg-purple-500/20"
            >
              {cid}
            </button>
          ))}
        </div>
        <button
          onClick={() => copyValue("A5_LIST", answers.A5_sleeping_cells)}
          className="flex items-center gap-1.5 rounded border border-[#252a36] bg-[#141720] px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:border-slate-500"
        >
          {copiedKey === "A5_LIST" ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" /> Copied CSV
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" /> Copy A5 String
            </>
          )}
        </button>
      </div>

      {/* Change Request Post-Update Strip (A6 & A7) */}
      {change_request?.applied && (
        <section className="rounded-lg border border-emerald-500/30 bg-[#0d1412] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/20 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-300">
                  Change Request Applied
                </span>
                <span className="text-sm font-semibold text-white">
                  Incremental Late Merge ({change_request.late_file}) + Incident Min {change_request.new_min_incident_intervals} Intervals
                </span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-slate-400">
                Re-read kpi_5min.csv: <strong className="text-emerald-300">NO</strong> (checkpoint merge in{" "}
                {change_request.elapsed_seconds}s) · {change_request.late_rows_read.toLocaleString()} late rows:{" "}
                {change_request.gaps_filled.toLocaleString()} gaps filled,{" "}
                {change_request.replaced_higher_seq.toLocaleString()} replaced (R1),{" "}
                {change_request.ignored_stale_seq.toLocaleString()} ignored stale
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded border border-[#1d212b] bg-[#0f1117] px-4 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#1a1e29] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                    A6
                  </span>
                  <span className="text-xs text-slate-400">Total Traffic After Change</span>
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-white">
                  {answers.A6_total_traffic_gb?.toLocaleString()} GB
                </div>
                <div className="font-mono text-[11px] text-slate-500">
                  Baseline A2: {change_request.baseline_A2_traffic_gb.toLocaleString()} GB
                </div>
              </div>
              <button
                onClick={() => copyValue("A6", String(answers.A6_total_traffic_gb ?? ""))}
                className="rounded border border-[#252a36] bg-[#141720] p-2 text-slate-400 hover:text-white"
              >
                {copiedKey === "A6" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>

            <div className="flex items-center justify-between rounded border border-[#1d212b] bg-[#0f1117] px-4 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#1a1e29] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                    A7
                  </span>
                  <span className="text-xs text-slate-400">Unplanned Incidents After Change</span>
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-red-400">
                  {answers.A7_unplanned_incidents}
                </div>
                <div className="font-mono text-[11px] text-slate-500">
                  Baseline A3: {change_request.baseline_A3_unplanned_incidents} (min {change_request.new_min_incident_intervals} down slots)
                </div>
              </div>
              <button
                onClick={() => copyValue("A7", String(answers.A7_unplanned_incidents ?? ""))}
                className="rounded border border-[#252a36] bg-[#141720] p-2 text-slate-400 hover:text-white"
              >
                {copiedKey === "A7" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Data Quality & Vendor Normalization Panel */}
      <section className="rounded-lg border border-[#1d212b] bg-[#0f1117]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1d212b] px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Data Quality &amp; Vendor Normalisation Audit
            </h2>
            <p className="text-xs text-slate-400">
              Stream ingestion ledger and PRB range verification before vs. after vendor scaling
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-slate-300">
            <span>
              Read: <strong className="text-white">{telemetry.raw_rows.toLocaleString()}</strong>
            </span>
            <span className="text-slate-700">|</span>
            <span>
              Dupes Dropped:{" "}
              <strong className="text-amber-400">
                {telemetry.duplicate_rows_dropped.toLocaleString()}
              </strong>
            </span>
            <span className="text-slate-700">|</span>
            <span>
              Clean: <strong className="text-emerald-400">{telemetry.clean_readings.toLocaleString()}</strong>{" "}
              <span className="text-slate-500">({telemetry.retention_pct}%)</span>
            </span>
            <span className="text-slate-700">|</span>
            <span>
              Empty PRB: <strong className="text-slate-200">{telemetry.empty_prb_count.toLocaleString()}</strong>
            </span>
            <span className="text-slate-700">|</span>
            <span>
              Decomm Cells: <strong className="text-slate-200">{telemetry.decommissioned_cells}</strong>
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1d212b] bg-[#13161f] font-mono text-[11px] uppercase tracking-wider text-slate-400">
                <th className="px-4 py-2.5">Vendor</th>
                <th className="px-4 py-2.5 text-right">Clean Rows</th>
                <th className="px-4 py-2.5 text-right">Empty PRB</th>
                <th className="px-4 py-2.5 text-right">Raw PRB Range</th>
                <th className="px-4 py-2.5 text-right">Raw Mean</th>
                <th className="px-4 py-2.5 text-center">Scale Applied</th>
                <th className="px-4 py-2.5 text-right">Normalised Range</th>
                <th className="px-4 py-2.5 text-right">Normalised Mean</th>
                <th className="px-4 py-2.5 text-right">Traffic (GB)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#181b24] font-mono">
              {vendors.map((v) => {
                const scaled = v.scale_factor !== 1;
                return (
                  <tr key={v.vendor} className="hover:bg-[#141720]">
                    <td className="px-4 py-2.5 font-semibold text-slate-100">{v.vendor}</td>
                    <td className="px-4 py-2.5 text-right text-slate-300">
                      {v.clean_rows.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-400">
                      {v.empty_prb_count.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-400">
                      {v.raw_prb_min !== null ? `${v.raw_prb_min} – ${v.raw_prb_max}` : "—"}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right ${
                        scaled ? "font-semibold text-amber-400" : "text-slate-300"
                      }`}
                    >
                      {v.raw_prb_mean !== null ? v.raw_prb_mean.toFixed(4) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 text-[11px] ${
                          scaled
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                            : "border-slate-700 bg-slate-800/60 text-slate-400"
                        }`}
                      >
                        ×{v.scale_factor}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-300">
                      {v.norm_prb_min !== null ? `${v.norm_prb_min}% – ${v.norm_prb_max}%` : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-emerald-400">
                      {v.mean_prb_pct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-200">
                      {v.traffic_gb.toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Time-Series & Cluster Load Charts */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="rounded-lg border border-[#1d212b] bg-[#0f1117] p-4 xl:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                48-Hour Traffic Volume &amp; Mean PRB
              </h3>
              <p className="text-xs text-slate-500">
                Hourly GB carried vs. normalised PRB (%) across 480 cells
              </p>
            </div>
            <div className="flex items-center gap-4 font-mono text-[11px]">
              <span className="flex items-center gap-1.5 text-sky-400">
                <span className="h-2 w-2 rounded-xs bg-sky-400" /> Traffic (GB/hr)
              </span>
              <span className="flex items-center gap-1.5 text-amber-400">
                <span className="h-2 w-2 rounded-xs bg-amber-400" /> Mean PRB (%)
              </span>
            </div>
          </div>

          <div className="h-68 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartTrend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="nocTraffic" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1d212b" strokeDasharray="2 2" vertical={false} />
                <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 10 }} interval={5} />
                <YAxis yAxisId="left" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#64748b"
                  tick={{ fontSize: 10 }}
                  domain={[0, 100]}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0b0d12",
                    borderColor: "#282e3d",
                    borderRadius: "6px",
                    fontSize: "11px",
                    fontFamily: "JetBrains Mono, monospace",
                  }}
                />
                <ReferenceLine
                  x={chartTrend[24]?.label}
                  yAxisId="left"
                  stroke="#64748b"
                  strokeDasharray="4 4"
                  label={{
                    value: "Day 2",
                    fill: "#94a3b8",
                    fontSize: 10,
                    position: "insideTopLeft",
                  }}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="traffic_gb"
                  name="Traffic (GB)"
                  stroke="#38bdf8"
                  strokeWidth={1.75}
                  fill="url(#nocTraffic)"
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="mean_prb_pct"
                  name="Mean PRB (%)"
                  stroke="#f59e0b"
                  strokeWidth={1.75}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-[#1d212b] bg-[#0f1117] p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-slate-100">Traffic by Cluster</h3>
            <p className="text-xs text-slate-500">48h carried volume (GB) per cluster</p>
          </div>
          <div className="h-68 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clusters} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#1d212b" strokeDasharray="2 2" vertical={false} />
                <XAxis dataKey="cluster" stroke="#64748b" tick={{ fontSize: 10 }} />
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
                <Bar dataKey="traffic_gb" name="Traffic (GB)" fill="#3b82f6" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
