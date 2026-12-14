import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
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
  const [inspectedCell, setInspectedCell] = useState<string | null>(null);
  const [ruleDrawerOpen, setRuleDrawerOpen] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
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
      setError(err instanceof Error ? err.message : String(err));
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
