import { useCallback, useEffect, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { api } from "./api";
import { CellDetailModal } from "./components/CellDetailModal";
import { IncidentsView } from "./components/IncidentsView";
import { KpiCards } from "./components/KpiCards";
import { NetworkHeatmap } from "./components/NetworkHeatmap";
import { RuleDrawer } from "./components/RuleDrawer";
import { SleepingCellsView } from "./components/SleepingCellsView";
import { TopBar, type TabId } from "./components/TopBar";
import type {
  HeatmapResponse,
  IncidentsResponse,
  SleepingResponse,
  SummaryResponse,
} from "./types";

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [incidents, setIncidents] = useState<IncidentsResponse | null>(null);
  const [sleeping, setSleeping] = useState<SleepingResponse | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsDataset, setNeedsDataset] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [inspectedCell, setInspectedCell] = useState<string | null>(null);
  const [ruleDrawerOpen, setRuleDrawerOpen] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNeedsDataset(false);
    try {
      const [sumRes, incRes, slpRes, hmRes] = await Promise.all([
        api.getSummary(),
        api.getIncidents(),
        api.getSleeping(),
        api.getHeatmap(),
      ]);
      setSummary(sumRes);
      setIncidents(incRes);
      setSleeping(slpRes);
      setHeatmap(hmRes);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("API 503")) {
        setNeedsDataset(true);
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRecompute = async (overrides: Record<string, unknown>) => {
    await api.recompute(overrides);
    await loadAll();
  };

  const handleDatasetUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      const files: Record<string, string> = {};
      for (const f of Array.from(fileList)) {
        files[f.name] = await f.text();
      }
      await api.uploadDataset(files);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  };

  if (loading && !summary) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#08090c] text-slate-300">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        <p className="font-mono text-xs text-slate-500">
          Initializing Night Shift Handover Console...
        </p>
      </div>
    );
  }

  if (needsDataset) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#08090c] p-6">
        <div className="w-full max-w-lg rounded-lg border border-[#252a36] bg-[#0f1117] p-6 text-xs text-slate-300">
          <h2 className="text-base font-semibold text-white">
            Load Assessment CSVs to Initialize Hosted Console
          </h2>
          <p className="mt-2 text-slate-400">
            CSV datasets are excluded from the public Git repository by rule. Select{" "}
            <code className="text-slate-200">cells.csv</code>,{" "}
            <code className="text-slate-200">maintenance.csv</code>,{" "}
            <code className="text-slate-200">kpi_5min.csv</code>, and optionally{" "}
            <code className="text-slate-200">kpi_late.csv</code> to stream into this instance.
          </p>

          <label className="mt-5 flex cursor-pointer flex-col items-center justify-center gap-2 rounded border border-dashed border-[#343b4d] bg-[#0b0d12] p-6 transition hover:border-slate-400">
            {uploading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin text-slate-300" />
                <span className="font-mono text-slate-300">Streaming CSVs across workers...</span>
              </>
            ) : (
              <>
                <Upload className="h-5 w-5 text-slate-400" />
                <span className="font-medium text-slate-200">
                  Choose CSV files (multi-select)
                </span>
              </>
            )}
            <input
              type="file"
              multiple
              accept=".csv"
              disabled={uploading}
              onChange={(e) => void handleDatasetUpload(e.target.files)}
              className="hidden"
            />
          </label>

          {error && !error.includes("API 503") && (
            <div className="mt-3 rounded border border-red-500/30 bg-red-500/10 p-2.5 font-mono text-red-300">
              {error}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (error || !summary || !incidents || !sleeping || !heatmap) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#08090c] p-6">
        <div className="max-w-lg rounded-lg border border-red-500/30 bg-[#0f1117] p-5 text-sm text-red-200">
          <h2 className="font-semibold text-red-400">Console Initialization Error</h2>
          <p className="mt-2 font-mono text-xs">{error ?? "Missing API response"}</p>
          <button
            onClick={() => void loadAll()}
            className="mt-4 rounded border border-red-500/30 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/25"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#08090c] text-slate-100">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        telemetry={summary.telemetry}
        onOpenRules={() => setRuleDrawerOpen(true)}
      />

      <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
        {activeTab === "overview" && (
          <KpiCards
            summary={summary}
            onSelectTab={setActiveTab}
            onInspectCell={setInspectedCell}
          />
        )}

        {activeTab === "heatmap" && (
          <NetworkHeatmap data={heatmap} onInspectCell={setInspectedCell} />
        )}

        {activeTab === "incidents" && (
          <IncidentsView data={incidents} onInspectCell={setInspectedCell} />
        )}

        {activeTab === "sleeping" && (
          <SleepingCellsView data={sleeping} onInspectCell={setInspectedCell} />
        )}
      </main>

      <CellDetailModal cellId={inspectedCell} onClose={() => setInspectedCell(null)} />

      <RuleDrawer
        open={ruleDrawerOpen}
        config={summary.config}
        onClose={() => setRuleDrawerOpen(false)}
        onRecompute={handleRecompute}
      />
    </div>
  );
}

export default App;
