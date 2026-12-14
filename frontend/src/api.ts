import type {
  CellSeriesResponse,
  HeatmapResponse,
  IncidentsResponse,
  SleepingResponse,
  SummaryResponse,
} from "./types";

const BASE = "";

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, init);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getSummary: () => fetchJson<SummaryResponse>("/api/summary"),
  getIncidents: () => fetchJson<IncidentsResponse>("/api/incidents"),
  getSleeping: () => fetchJson<SleepingResponse>("/api/sleeping"),
  getHeatmap: () => fetchJson<HeatmapResponse>("/api/heatmap"),
  getCellSeries: (cellId: string) =>
    fetchJson<CellSeriesResponse>(`/api/cells/${encodeURIComponent(cellId)}/series`),
  recompute: (overrides: Record<string, unknown>) =>
    fetchJson<Pick<SummaryResponse, "answers" | "telemetry" | "config">>("/api/recompute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(overrides),
    }),
  uploadDataset: (files: Record<string, string>) =>
    fetchJson<{ status: string; saved_files: string[] }>("/api/upload-dataset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ files }),
    }),
};
