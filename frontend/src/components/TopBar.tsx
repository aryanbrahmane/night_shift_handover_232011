import {
  Activity,
  AlertTriangle,
  Download,
  Grid3X3,
  Moon,
  Radio,
  SlidersHorizontal,
} from "lucide-react";
import type { Telemetry } from "../types";

export type TabId = "overview" | "heatmap" | "incidents" | "sleeping";

interface TopBarProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  telemetry: Telemetry;
  onOpenRules: () => void;
}

export function TopBar({
  activeTab,
  onTabChange,
  telemetry,
  onOpenRules,
}: TopBarProps) {
  const tabs: { id: TabId; label: string; badge?: number; icon: typeof Activity }[] = [
    { id: "overview", label: "Shift Overview", icon: Activity },
    { id: "heatmap", label: "Cell Matrix (480×576)", icon: Grid3X3 },
    {
      id: "incidents",
      label: "Incidents",
      badge: telemetry.unplanned_incidents,
      icon: AlertTriangle,
    },
    {
      id: "sleeping",
      label: "Sleeping Cells",
      badge: telemetry.sleeping_cells_count,
      icon: Moon,
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060911]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400 shadow-lg shadow-cyan-500/10">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-white sm:text-lg">
                Night Shift Handover NOC
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                48H FEED READY
              </span>
            </div>
            <p className="font-mono text-[11px] text-slate-400">
              2026-12-07 00:00Z → 2026-12-09 00:00Z · {telemetry.total_sites} Sites ·{" "}
              {telemetry.total_cells} Cells
            </p>
          </div>
        </div>

        <nav className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#0b1120] p-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? "bg-cyan-500/15 text-cyan-300 shadow-sm ring-1 ring-cyan-500/30"
                    : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`ml-0.5 rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                      tab.id === "incidents"
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-violet-500/20 text-violet-300"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-[#0b1120] px-2.5 py-1.5 font-mono text-[11px] text-slate-300 xl:flex">
            <span className="text-slate-500">STREAM:</span>
            <span className="text-cyan-400">{telemetry.workers}W</span>
            <span className="text-slate-600">·</span>
            <span>{Math.round(telemetry.rows_per_second).toLocaleString()} rows/s</span>
          </div>

          <button
            onClick={onOpenRules}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#0d1424] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300"
            title="Rule Engine & Change Request Simulator"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
            <span>Rule Config</span>
          </button>

          <a
            href="/api/export/handover"
            className="flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export Brief</span>
          </a>
        </div>
      </div>
    </header>
  );
}
