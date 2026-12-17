"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../lib/client-api";
import type { StatusLogEntry } from "../../lib/types";
import { StatusBadge } from "../../../components/StatusBadge";
import { LoadingSpinner } from "../../../components/LoadingSpinner";

export default function StatusLogsPage() {
  const [entries, setEntries] = useState<StatusLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch("/api/logs");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load status logs");
      setEntries(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load status logs");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    const interval = window.setInterval(() => void loadStatus(), 15_000);
    return () => window.clearInterval(interval);
  }, [loadStatus]);

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">Status logs</h1>
          <p className="mt-1 text-sm text-slate-600">
            Automatically refreshes every 15 seconds.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="mt-5 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>
          <button type="button" onClick={() => void loadStatus()} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="mt-6 flex justify-center rounded-xl border border-slate-200 bg-white p-8">
          <LoadingSpinner label="Loading status logs…" />
        </div>
      ) : entries.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-600">
          No events have been processed yet.
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left">
            <thead className="border-b border-slate-200 bg-slate-50 text-sm text-slate-600">
              <tr>
                <th className="px-4 py-3">Repository</th>
                <th className="px-4 py-3">PR</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Error</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry._id} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-4 text-sm">{entry.repoFullName}</td>
                  <td className="px-4 py-4 text-sm">#{entry.prNumber}</td>
                  <td className="px-4 py-4">
                    <StatusBadge status={entry.status} />
                  </td>
                  <td className="px-4 py-4 text-sm text-slate-600">
                    {new Date(entry.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-4 text-sm text-red-700">
                    {entry.errorMessage || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
