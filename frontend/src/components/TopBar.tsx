import { Download, SlidersHorizontal } from "lucide-react";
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
  const tabs: { id: TabId; label: string; count?: number; countTone?: string }[] = [
    { id: "overview", label: "Overview & Data Quality" },
    { id: "heatmap", label: "Cell Matrix (480×576)" },
    {
      id: "incidents",
      label: "Incidents",
      count: telemetry.unplanned_incidents,
      countTone: "text-red-400 bg-red-500/10 border-red-500/20",
    },
    {
      id: "sleeping",
      label: "Sleeping Cells",
      count: telemetry.sleeping_cells_count,
      countTone: "text-purple-400 bg-purple-500/10 border-purple-500/20",
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[#1d212b] bg-[#0b0d12]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5 py-3">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="text-sm font-semibold tracking-tight text-slate-100">
              Night Shift Handover
            </span>
            <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">
              2026-12-07 00:00Z → 12-09 00:00Z
            </span>
          </div>

          <nav className="flex items-center gap-1 self-stretch">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onTabChange(tab.id)}
                  className={`relative flex h-full items-center gap-2 border-b-2 px-3 py-3.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-slate-100 text-slate-100"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none ${
                        tab.countTone ?? "border-slate-700 bg-slate-800 text-slate-300"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 py-2">
          <div className="hidden items-center gap-2 rounded border border-[#1d212b] bg-[#101218] px-2.5 py-1 font-mono text-[11px] text-slate-400 xl:flex">
            <span>{telemetry.workers}W</span>
            <span className="text-slate-700">|</span>
            <span className="text-slate-200">
              {Math.round(telemetry.rows_per_second).toLocaleString()} rows/s
            </span>
            <span className="text-slate-700">|</span>
            <span>{telemetry.elapsed_seconds}s</span>
          </div>

          <button
            onClick={onOpenRules}
            className="flex items-center gap-1.5 rounded border border-[#252a36] bg-[#12151e] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" />
            <span>Rules</span>
          </button>

          <a
            href="/api/export/handover"
            className="flex items-center gap-1.5 rounded border border-[#252a36] bg-[#12151e] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:text-white"
          >
            <Download className="h-3.5 w-3.5 text-slate-400" />
            <span>Export JSON</span>
          </a>
        </div>
      </div>
    </header>
  );
}
