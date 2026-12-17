"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../../lib/client-api";
import type { AuditLog } from "../../../lib/types";
import { StatusBadge } from "../../../../components/StatusBadge";
import { LoadingSpinner } from "../../../../components/LoadingSpinner";

export function ReviewHistoryTable({ repoId }: { repoId: string }) {
  const [entries, setEntries] = useState<AuditLog[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadReviews = useCallback(async (nextPage: number) => {
    setLoading(true);
    setError("");

    try {
      const response = await apiFetch(
        `/api/logs/${repoId}?page=${nextPage}&limit=20`
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load review history");

      setEntries(data.data);
      setTotal(data.total);
      setPage(data.page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load review history");
    } finally {
      setLoading(false);
    }
  }, [repoId]);

  useEffect(() => {
    void loadReviews(1);
  }, [loadReviews]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <LoadingSpinner label="Loading review history…" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5">
        <p className="text-sm text-red-700">{error}</p>
        <button
          type="button"
          onClick={() => void loadReviews(page)}
          className="mt-3 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700"
        >
          Retry
        </button>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-600">
        No PR reviews have been processed yet.
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 bg-slate-50 text-sm text-slate-600">
            <tr>
              <th className="px-4 py-3">PR</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Findings</th>
              <th className="px-4 py-3">Reviewed</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry._id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-4 text-sm">#{entry.prNumber}</td>
                <td className="px-4 py-4">
                  <a
                    href={`/dashboard/repos/${repoId}/reviews/${entry._id}`}
                    className="font-medium text-slate-950 hover:underline"
                  >
                    {entry.prTitle}
                  </a>
                </td>
                <td className="px-4 py-4">
                  <StatusBadge status={entry.status} />
                </td>
                <td className="px-4 py-4 text-sm">{entry.findings.length}</td>
                <td className="px-4 py-4 text-sm text-slate-600">
                  {new Date(entry.createdAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => void loadReviews(page - 1)}
            className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-sm text-slate-600">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => void loadReviews(page + 1)}
            className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
