"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "../../../lib/client-api";
import type { Severity } from "../../../lib/types";
import { LoadingSpinner } from "../../../../components/LoadingSpinner";

type SeverityData = Record<Severity, number>;

const colors: Record<Severity, string> = {
  critical: "#dc2626",
  high: "#ea580c",
  medium: "#ca8a04",
  low: "#2563eb",
  info: "#6b7280",
};

export function SeverityChart({ repoId }: { repoId: string }) {
  const [data, setData] = useState<SeverityData | null>(null);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setError("");
    try {
      const response = await apiFetch(`/api/analytics/${repoId}/severity`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load severity data");
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load severity data");
    }
  }, [repoId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5">
        <p className="text-sm text-red-700">{error}</p>
        <button type="button" onClick={() => void loadData()} className="mt-3 text-sm underline">
          Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-200 bg-white p-5">
        <LoadingSpinner label="Loading severity breakdown…" />
      </div>
    );
  }

  const chartData = (Object.keys(data) as Severity[]).map((severity) => ({
    severity,
    count: data[severity],
  }));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="mb-4 font-semibold text-slate-950">Severity breakdown</h2>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="severity" />
            <YAxis allowDecimals={false} />
            <Tooltip />
            <Bar dataKey="count">
              {chartData.map((item) => (
                <Cell key={item.severity} fill={colors[item.severity]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 grid grid-cols-5 gap-2 text-center text-xs">
        {chartData.map((item) => (
          <div key={item.severity}>
            <div className="font-semibold">{item.count}</div>
            <div className="capitalize text-slate-600">{item.severity}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
