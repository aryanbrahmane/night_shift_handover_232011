import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-lg border border-[#252a36] bg-[#0f1117] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#1d212b] pb-3.5">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="font-mono text-base font-semibold text-white">{cellId}</h3>
              {data && (
                <span className="rounded border border-[#252a36] bg-[#141720] px-2 py-0.5 font-mono text-[11px] text-slate-300">
                  {data.cell.vendor} · {data.cell.cluster} · {data.cell.band_mhz} MHz
                </span>
              )}
            </div>
            {data && (
              <p className="mt-1 font-mono text-xs text-slate-400">
                Site {data.cell.site_id} · Status: {data.cell.status}
                {data.cell.decommissioned_at ? ` (decommissioned ${data.cell.decommissioned_at})` : ""}
              </p>
            )}
          </div>

          <button
            onClick={onClose}
            className="rounded border border-[#252a36] bg-[#141720] p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-20 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-slate-300" />
            Streaming cell telemetry...
          </div>
        )}

        {error && (
          <div className="mt-4 rounded border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
            {error}
          </div>
        )}

        {data && !loading && (
          <div className="mt-4 space-y-5">
            <div className="grid grid-cols-2 divide-y divide-[#1d212b] rounded border border-[#1d212b] bg-[#0b0d12] sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
              <div className="p-3">
                <div className="text-[11px] text-slate-500">Clean Intervals</div>
                <div className="mt-1 font-mono text-lg font-semibold text-white">
                  {data.clean_rows} / 576
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500">48h Traffic</div>
                <div className="mt-1 font-mono text-lg font-semibold text-sky-400">
                  {totalGb.toFixed(2)} GB
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500">Down Intervals (avail=0)</div>
                <div className="mt-1 font-mono text-lg font-semibold text-red-400">{downSlots}</div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500">Counter Resets (R3)</div>
                <div className="mt-1 font-mono text-lg font-semibold text-amber-400">
                  {data.resets}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-medium text-slate-300">
                48-Hour Traffic (MB/5m) &amp; PRB Utilisation (%)
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartPoints} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid stroke="#1d212b" strokeDasharray="2 2" vertical={false} />
                    <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 10 }} interval={47} />
                    <YAxis yAxisId="left" stroke="#64748b" tick={{ fontSize: 10 }} />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      stroke="#64748b"
                      domain={[0, 100]}
                      tick={{ fontSize: 10 }}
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
                      x={chartPoints.find((p) => p.interval_idx >= 288)?.label}
                      yAxisId="left"
                      stroke="#64748b"
                      strokeDasharray="4 4"
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="traffic_mb"
                      name="Traffic (MB)"
                      stroke="#38bdf8"
                      strokeWidth={1.6}
                      dot={false}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="prb_pct"
                      name="PRB (%)"
                      stroke="#f59e0b"
                      strokeWidth={1.4}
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
                  <ComposedChart data={chartPoints} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid stroke="#1d212b" strokeDasharray="2 2" vertical={false} />
                    <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 10 }} interval={47} />
                    <YAxis yAxisId="left" stroke="#64748b" domain={[0, 300]} tick={{ fontSize: 10 }} />
                    <YAxis yAxisId="right" orientation="right" stroke="#64748b" tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b0d12",
                        borderColor: "#282e3d",
                        borderRadius: "6px",
                        fontSize: "11px",
                        fontFamily: "JetBrains Mono, monospace",
                      }}
                    />
                    <Line
                      yAxisId="left"
                      type="stepAfter"
                      dataKey="avail_sec"
                      name="Avail (sec)"
                      stroke="#22c55e"
                      strokeWidth={1.4}
                      dot={false}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="rrc_conn"
                      name="RRC Users"
                      stroke="#a855f7"
                      strokeWidth={1.4}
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
