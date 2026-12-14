import { useState } from "react";
import { Loader2, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import type { PipelineConfig } from "../types";

interface RuleDrawerProps {
  open: boolean;
  config: PipelineConfig;
  onClose: () => void;
  onRecompute: (overrides: Record<string, unknown>) => Promise<void>;
}

export function RuleDrawer({ open, config, onClose, onRecompute }: RuleDrawerProps) {
  const [workers, setWorkers] = useState(config.pipeline.workers);
  const [minIncidentIntervals, setMinIncidentIntervals] = useState(
    config.rules.min_incident_intervals
  );
  const [downThresh, setDownThresh] = useState(config.rules.down_avail_threshold_sec);
  const [mergeOverlap, setMergeOverlap] = useState(
    config.rules.merge_site_overlapping_incidents
  );
  const [requireFullMaint, setRequireFullMaint] = useState(
    config.rules.maintenance_require_full_containment
  );
  const [gbDivisor, setGbDivisor] = useState(config.rules.gb_divisor);
  const [sleepMinSlots, setSleepMinSlots] = useState(
    config.sleeping_cell.min_consecutive_intervals
  );
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open) return null;

  const applyChanges = async () => {
    setRunning(true);
    setErr(null);
    try {
      await onRecompute({
        workers,
        min_incident_intervals: minIncidentIntervals,
        down_avail_threshold_sec: downThresh,
        merge_site_overlapping_incidents: mergeOverlap,
        maintenance_require_full_containment: requireFullMaint,
        gb_divisor: gbDivisor,
        sleeping_min_consecutive_intervals: sleepMinSlots,
        persist: true,
      });
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  };

  const resetDefaults = async () => {
    setWorkers(4);
    setMinIncidentIntervals(2);
    setDownThresh(0);
    setMergeOverlap(true);
    setRequireFullMaint(true);
    setGbDivisor(1_000_000_000);
    setSleepMinSlots(12);
    setRunning(true);
    setErr(null);
    try {
      await onRecompute({
        workers: 4,
        min_incident_intervals: 2,
        down_avail_threshold_sec: 0,
        merge_site_overlapping_incidents: true,
        maintenance_require_full_containment: true,
        gb_divisor: 1_000_000_000,
        sleeping_min_consecutive_intervals: 12,
        persist: true,
      });
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-slate-800 bg-[#0b1120] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">
              Rule Engine &amp; Change Request Simulator
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs text-slate-400">
          Re-streams <code className="text-slate-200">kpi_5min.csv</code> across workers with modified rule parameters—built for rapid change requests without code rewrites.
        </p>

        <div className="mt-5 flex-1 space-y-4 overflow-y-auto pr-1 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-300">
              Streaming Worker Processes
            </label>
            <select
              value={workers}
              onChange={(e) => setWorkers(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-800 bg-[#0f172a] px-3 py-2 text-slate-200"
            >
              <option value={1}>1 Worker</option>
              <option value={2}>2 Workers</option>
              <option value={4}>4 Workers</option>
              <option value={8}>8 Workers</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">
              R3: GB Divisor
            </label>
            <select
              value={gbDivisor}
              onChange={(e) => setGbDivisor(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-800 bg-[#0f172a] px-3 py-2 text-slate-200"
            >
              <option value={1000000000}>1,000,000,000 (Decimal GB - Spec Default)</option>
              <option value={1073741824}>1,073,741,824 (Binary GiB - 1024³)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">
              R4: Down Threshold (avail_sec &le;)
            </label>
            <input
              type="number"
              min={0}
              max={300}
              value={downThresh}
              onChange={(e) => setDownThresh(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-800 bg-[#0f172a] px-3 py-2 font-mono text-slate-200"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">
              R5: Min Consecutive Down Intervals for Incident
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={minIncidentIntervals}
              onChange={(e) => setMinIncidentIntervals(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-800 bg-[#0f172a] px-3 py-2 font-mono text-slate-200"
            />
          </div>

          <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0f172a] p-3">
            <span className="text-slate-300">R5: Merge overlapping incidents on same site</span>
            <input
              type="checkbox"
              checked={mergeOverlap}
              onChange={(e) => setMergeOverlap(e.target.checked)}
              className="h-4 w-4 accent-cyan-400"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0f172a] p-3">
            <span className="text-slate-300">R6: Require full containment inside maintenance</span>
            <input
              type="checkbox"
              checked={requireFullMaint}
              onChange={(e) => setRequireFullMaint(e.target.checked)}
              className="h-4 w-4 accent-cyan-400"
            />
          </label>

          <div>
            <label className="mb-1 block font-medium text-slate-300">
              Sleeping Cell: Min Consecutive Silent Slots
            </label>
            <input
              type="number"
              min={4}
              max={100}
              value={sleepMinSlots}
              onChange={(e) => setSleepMinSlots(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-800 bg-[#0f172a] px-3 py-2 font-mono text-slate-200"
            />
          </div>

          {err && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-rose-300">
              {err}
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center gap-2 border-t border-slate-800 pt-4">
          <button
            onClick={resetDefaults}
            disabled={running}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Spec
          </button>
          <button
            onClick={applyChanges}
            disabled={running}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
          >
            {running && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {running ? "Streaming Pipeline..." : "Apply & Re-stream"}
          </button>
        </div>
      </div>
    </div>
  );
}
