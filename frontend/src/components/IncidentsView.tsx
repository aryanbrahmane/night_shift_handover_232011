import { useMemo, useState } from "react";
import { Search, Wrench } from "lucide-react";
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
    <div className="space-y-5">
      {/* 48h Site Incident Gantt */}
      <section className="rounded-lg border border-[#1d212b] bg-[#0f1117] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              48-Hour Site Outage Timeline (R4 · R5 · R6)
            </h2>
            <p className="text-xs text-slate-400">
              Consecutive avail_sec = 0 streaks (≥2 intervals) merged per site; outages fully inside IST windows classify as planned.
            </p>
          </div>
          <div className="flex items-center gap-4 font-mono text-[11px]">
            <span className="flex items-center gap-1.5 text-red-400">
              <span className="h-2.5 w-2.5 rounded-xs bg-red-500" /> Unplanned ({unplannedCount})
            </span>
            <span className="flex items-center gap-1.5 text-blue-400">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" /> Planned ({plannedCount})
            </span>
          </div>
        </div>

        <div className="rounded border border-[#1d212b] bg-[#090b10] p-3">
          <div className="mb-2 flex justify-between font-mono text-[10px] text-slate-500">
            <span>2026-12-07 00:00Z</span>
            <span className="text-slate-400">Day 2 (2026-12-08 00:00Z)</span>
            <span>2026-12-09 00:00Z</span>
          </div>

          <div className="relative space-y-1">
            <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px border-l border-dashed border-slate-600/60" />

            {data.incidents.map((inc) => {
              const leftPct = (inc.start_idx / 576) * 100;
              const widthPct = Math.max(0.9, ((inc.end_idx - inc.start_idx) / 576) * 100);
              const isPlanned = inc.classification === "planned";
              return (
                <div key={inc.incident_id} className="flex items-center gap-2 text-[11px]">
                  <span className="w-16 shrink-0 font-mono text-slate-400">{inc.site_id}</span>
                  <div className="relative h-3.5 flex-1 rounded-xs bg-[#141720]">
                    <div
                      title={`${inc.site_id} · ${inc.duration_minutes}m · ${inc.start_utc} / ${inc.start_ist}`}
                      className={`absolute top-0.5 bottom-0.5 rounded-xs ${
                        isPlanned ? "bg-blue-500" : "bg-red-500"
                      }`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="w-10 shrink-0 text-right font-mono text-[10px] text-slate-400">
                    {inc.duration_minutes}m
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Evidence Ledger Table */}
      <section className="rounded-lg border border-[#1d212b] bg-[#0f1117]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1d212b] px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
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
                className={`rounded border px-2.5 py-1 text-xs font-medium transition ${
                  filterClass === key
                    ? "border-slate-500 bg-[#1a1e29] text-white"
                    : "border-[#1d212b] bg-[#12151e] text-slate-400 hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            ))}

            <button
              onClick={() => setShowMaint((v) => !v)}
              className="ml-1 flex items-center gap-1.5 rounded border border-[#1d212b] bg-[#12151e] px-2.5 py-1 text-xs text-slate-300 hover:border-slate-500"
            >
              <Wrench className="h-3 w-3 text-blue-400" />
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
              className="w-56 rounded border border-[#252a36] bg-[#0b0d12] py-1 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-slate-500 focus:outline-none"
            />
          </div>
        </div>

        {showMaint && (
          <div className="border-b border-[#1d212b] bg-[#0b0d12] p-4">
            <div className="mb-2 font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Approved Maintenance Windows (IST → UTC)
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              {data.maintenance_windows.map((mw) => {
                const used = usedTickets.has(mw.ticket);
                return (
                  <div
                    key={mw.ticket}
                    className="rounded border border-[#1d212b] bg-[#101218] p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-100">
                        {mw.ticket} · {mw.site_id}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          used
                            ? "bg-blue-500/15 text-blue-400"
                            : "bg-slate-800 text-slate-500"
                        }`}
                      >
                        {used ? "Matched Outage" : "No Outage"}
                      </span>
                    </div>
                    <div className="mt-1 text-slate-400">{mw.activity}</div>
                    <div className="mt-1 font-mono text-[10px] text-slate-500">
                      IST: {mw.start_ist} → {mw.end_ist.slice(11)}
                    </div>
                    <div className="font-mono text-[10px] text-slate-300">
                      UTC: {mw.start_utc} → {mw.end_utc.slice(11)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1d212b] bg-[#13161f] font-mono text-[11px] uppercase tracking-wider text-slate-400">
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Site</th>
                <th className="px-4 py-2.5">Affected Cells</th>
                <th className="px-4 py-2.5">Start (UTC / IST)</th>
                <th className="px-4 py-2.5">End (UTC / IST)</th>
                <th className="px-4 py-2.5 text-right">Duration</th>
                <th className="px-4 py-2.5">Ticket</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#181b24]">
              {filtered.map((inc) => {
                const isPlanned = inc.classification === "planned";
                return (
                  <tr key={inc.incident_id} className="hover:bg-[#141720]">
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                          isPlanned
                            ? "border-blue-500/30 bg-blue-500/10 text-blue-400"
                            : "border-red-500/30 bg-red-500/10 text-red-400"
                        }`}
                      >
                        {inc.classification}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-semibold text-slate-100">{inc.site_id}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {inc.cluster} · {inc.vendor}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {inc.cells.map((cid) => (
                          <button
                            key={cid}
                            onClick={() => onInspectCell(cid)}
                            className="rounded border border-[#252a36] bg-[#151822] px-1.5 py-0.5 font-mono text-[11px] text-slate-200 transition hover:border-slate-400"
                          >
                            {cid}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      <div className="text-slate-200">{inc.start_utc}</div>
                      <div className="text-slate-500">{inc.start_ist}</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      <div className="text-slate-200">{inc.end_utc}</div>
                      <div className="text-slate-500">{inc.end_ist}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-medium text-slate-200">
                      {inc.duration_minutes} min
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {inc.ticket ? (
                        <div>
                          <div className="text-blue-400">{inc.ticket}</div>
                          <div className="text-[10px] text-slate-500">{inc.activity}</div>
                        </div>
                      ) : (
                        <span className="text-slate-500">no ticket</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
