import { useMemo, useState } from "react";
import { AlertTriangle, CalendarCheck2, Clock, Search, Wrench } from "lucide-react";
import type { IncidentsResponse } from "../types";

interface IncidentsViewProps {
  data: IncidentsResponse;
  onInspectCell: (cellId: string) => void;
}

export function IncidentsView({ data, onInspectCell }: IncidentsViewProps) {
  const [filterClass, setFilterClass] = useState<"all" | "unplanned" | "planned">("all");
  const [search, setSearch] = useState("");
  const [showMaint, setShowMaint] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.incidents.filter((inc) => {
      if (filterClass !== "all" && inc.classification !== filterClass) return false;
      if (q) {
        const hit =
          inc.site_id.toLowerCase().includes(q) ||
          inc.incident_id.toLowerCase().includes(q) ||
          inc.cluster.toLowerCase().includes(q) ||
          inc.vendor.toLowerCase().includes(q) ||
          (inc.ticket && inc.ticket.toLowerCase().includes(q)) ||
          inc.cells.some((c) => c.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [data.incidents, filterClass, search]);

  const unplannedCount = data.incidents.filter((i) => i.classification === "unplanned").length;
  const plannedCount = data.incidents.filter((i) => i.classification === "planned").length;

  const usedTickets = new Set(data.incidents.map((i) => i.ticket).filter(Boolean));

  return (
    <div className="space-y-6">
      {/* 48-hour Incident Gantt Timeline */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              48-Hour Site Incident Timeline (R4 · R5 · R6)
            </h2>
            <p className="text-xs text-slate-400">
              Overlapping sector outages on the same site merge into one incident. Only outages fully inside IST maintenance windows are planned.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-rose-400">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Unplanned ({unplannedCount})
            </span>
            <span className="flex items-center gap-1.5 text-blue-400">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> Planned ({plannedCount})
            </span>
          </div>
        </div>

        <div className="relative space-y-1.5 rounded-xl border border-slate-800 bg-[#060911] p-3">
          <div className="mb-2 flex justify-between font-mono text-[10px] text-slate-500">
            <span>2026-12-07 00:00Z</span>
            <span className="text-violet-400">Day 2 (2026-12-08 00:00Z)</span>
            <span>2026-12-09 00:00Z</span>
          </div>

          <div className="relative space-y-1">
            {/* Day 2 midpoint marker */}
            <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px border-l border-dashed border-violet-500/50" />

            {data.incidents.map((inc) => {
              const leftPct = (inc.start_idx / 576) * 100;
              const widthPct = Math.max(0.8, ((inc.end_idx - inc.start_idx) / 576) * 100);
              const isPlanned = inc.classification === "planned";
              return (
                <div key={inc.incident_id} className="flex items-center gap-2 text-[11px]">
                  <span className="w-16 shrink-0 font-mono text-slate-400">{inc.site_id}</span>
                  <div className="relative h-4 flex-1 rounded bg-slate-900/80">
                    <div
                      title={`${inc.incident_id} · ${inc.site_id} (${inc.duration_minutes}m) · ${inc.start_utc} → ${inc.end_utc}`}
                      className={`absolute top-0.5 bottom-0.5 rounded-sm transition hover:brightness-125 ${
                        isPlanned ? "bg-blue-500" : "bg-rose-500"
                      }`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="w-12 shrink-0 text-right font-mono text-[10px] text-slate-400">
                    {inc.duration_minutes}m
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Incident Table & Approved Maintenance Toggle */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["all", `All (${data.incidents.length})`],
                ["unplanned", `Unplanned (${unplannedCount})`],
                ["planned", `Planned (${plannedCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilterClass(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  filterClass === key
                    ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                    : "border border-slate-800 bg-[#0f172a] text-slate-400 hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            ))}

            <button
              onClick={() => setShowMaint((v) => !v)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0f172a] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-blue-500/40"
            >
              <Wrench className="h-3.5 w-3.5 text-blue-400" />
              {showMaint ? "Hide" : "Show"} Approved Windows ({data.maintenance_windows.length})
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter site, cell, ticket..."
              className="w-56 rounded-lg border border-slate-800 bg-[#0f172a] py-1.5 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500/50 focus:outline-none"
            />
          </div>
        </div>

        {showMaint && (
          <div className="mt-4 rounded-xl border border-blue-500/20 bg-blue-500/5 p-3">
            <div className="mb-2 text-xs font-semibold text-blue-300">
              Approved Maintenance Windows (IST converted to UTC)
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              {data.maintenance_windows.map((mw) => {
                const used = usedTickets.has(mw.ticket);
                return (
                  <div
                    key={mw.ticket}
                    className="rounded-lg border border-slate-800 bg-[#0b1120] p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-white">
                        {mw.ticket} · {mw.site_id}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          used
                            ? "bg-blue-500/20 text-blue-300"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {used ? "Executed" : "No Outage"}
                      </span>
                    </div>
                    <div className="mt-1 text-slate-300">{mw.activity}</div>
                    <div className="mt-1 font-mono text-[10px] text-slate-400">
                      IST: {mw.start_ist} → {mw.end_ist.slice(11)}
                    </div>
                    <div className="font-mono text-[10px] text-cyan-400/80">
                      UTC: {mw.start_utc} → {mw.end_utc.slice(11)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Site</th>
                <th className="py-2.5 pr-3">Cluster / Vendor</th>
                <th className="py-2.5 pr-3">Affected Cells</th>
                <th className="py-2.5 pr-3">Window (UTC)</th>
                <th className="py-2.5 pr-3">Duration</th>
                <th className="py-2.5">Change Ticket</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.map((inc) => {
                const isPlanned = inc.classification === "planned";
                return (
                  <tr key={inc.incident_id} className="hover:bg-slate-900/50">
                    <td className="py-2.5 pr-3">
                      {isPlanned ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-300">
                          <CalendarCheck2 className="h-3 w-3" /> Planned
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300">
                          <AlertTriangle className="h-3 w-3" /> Unplanned
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-white">
                      {inc.site_id}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-300">
                      {inc.cluster} · {inc.vendor}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {inc.cells.map((cid) => (
                          <button
                            key={cid}
                            onClick={() => onInspectCell(cid)}
                            className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 font-mono text-[11px] text-cyan-300 transition hover:border-cyan-500/50 hover:bg-cyan-500/15"
                          >
                            {cid}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">
                      {inc.start_utc.replace("T", " ").slice(0, 16)} →{" "}
                      {inc.end_utc.replace("T", " ").slice(11, 16)}Z
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-200">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-slate-500" />
                        {inc.duration_minutes}m
                      </span>
                    </td>
                    <td className="py-2.5 font-mono text-[11px] text-slate-400">
                      {inc.ticket ? (
                        <span className="text-blue-300">
                          {inc.ticket} ({inc.activity})
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
