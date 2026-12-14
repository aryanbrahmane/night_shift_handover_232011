import { useEffect, useState } from "react";
import { Loader2, Radio, X } from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import type { CellSeriesResponse } from "../types";

interface CellDetailModalProps {
  cellId: string | null;
  onClose: () => void;
}

export function CellDetailModal({ cellId, onClose }: CellDetailModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<CellSeriesResponse | null>(null);

  useEffect(() => {
    if (!cellId) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getCellSeries(cellId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cellId]);

  if (!cellId) return null;

  const chartPoints = (data?.points ?? []).map((p) => ({
    ...p,
    label: p.ts_utc.slice(5, 16).replace("T", " "),
  }));

  const downSlots = (data?.points ?? []).filter((p) => p.avail_sec === 0).length;
  const totalGb =
    (data?.points ?? []).reduce((acc, p) => acc + p.traffic_mb, 0) / 1000;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#0b1120] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-mono text-lg font-bold text-white">{cellId}</h3>
                {data && (
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
                    {data.cell.vendor} · {data.cell.cluster} · {data.cell.band_mhz} MHz
                  </span>
                )}
              </div>
              {data && (
                <p className="font-mono text-xs text-slate-400">
                  Site {data.cell.site_id} · Status: {data.cell.status}
                  {data.cell.decommissioned_at ? ` (decommissioned ${data.cell.decommissioned_at})` : ""}
                </p>
              )}
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
            Streaming cell telemetry from feed...
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300">
            {error}
          </div>
        )}

        {data && !loading && (
          <div className="mt-5 space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-3">
                <div className="text-[11px] text-slate-400">Clean Intervals</div>
                <div className="mt-1 font-mono text-lg font-bold text-white">
                  {data.clean_rows} / 576
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-3">
                <div className="text-[11px] text-slate-400">48h Traffic</div>
                <div className="mt-1 font-mono text-lg font-bold text-cyan-300">
                  {totalGb.toFixed(2)} GB
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-3">
                <div className="text-[11px] text-slate-400">Down Intervals (avail=0)</div>
                <div className="mt-1 font-mono text-lg font-bold text-rose-400">{downSlots}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-3">
                <div className="text-[11px] text-slate-400">Counter Resets (R3)</div>
                <div className="mt-1 font-mono text-lg font-bold text-amber-300">
                  {data.resets}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-medium text-slate-300">
                48-Hour Traffic (MB/5m) &amp; PRB Utilisation (%)
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartPoints} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 10 }} interval={47} />
                    <YAxis yAxisId="left" stroke="#22d3ee" tick={{ fontSize: 10 }} />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      stroke="#f59e0b"
                      domain={[0, 100]}
                      tick={{ fontSize: 10 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "#334155",
                        borderRadius: "10px",
                        fontSize: "11px",
                      }}
                    />
                    <ReferenceLine
                      x={chartPoints.find((p) => p.interval_idx >= 288)?.label}
                      yAxisId="left"
                      stroke="#8b5cf6"
                      strokeDasharray="4 4"
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="traffic_mb"
                      name="Traffic (MB)"
                      stroke="#22d3ee"
                      strokeWidth={1.75}
                      dot={false}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="prb_pct"
                      name="PRB (%)"
                      stroke="#f59e0b"
                      strokeWidth={1.5}
                      dot={false}
                      connectNulls
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-medium text-slate-300">
                Availability (sec) &amp; RRC Connected Users
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartPoints} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 10 }} interval={47} />
                    <YAxis yAxisId="left" stroke="#10b981" domain={[0, 300]} tick={{ fontSize: 10 }} />
                    <YAxis yAxisId="right" orientation="right" stroke="#a78bfa" tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "#334155",
                        borderRadius: "10px",
                        fontSize: "11px",
                      }}
                    />
                    <Line
                      yAxisId="left"
                      type="stepAfter"
                      dataKey="avail_sec"
                      name="Avail (sec)"
                      stroke="#10b981"
                      strokeWidth={1.5}
                      dot={false}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="rrc_conn"
                      name="RRC Users"
                      stroke="#a78bfa"
                      strokeWidth={1.5}
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
