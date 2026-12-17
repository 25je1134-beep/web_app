"use client";

import type { Severity } from "../app/lib/types";

const severityClasses: Record<Severity, string> = {
  critical: "border-red-200 bg-red-50 text-red-700",
  high: "border-orange-200 bg-orange-50 text-orange-700",
  medium: "border-yellow-200 bg-yellow-50 text-yellow-700",
  low: "border-blue-200 bg-blue-50 text-blue-700",
  info: "border-gray-200 bg-gray-50 text-gray-700",
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${severityClasses[severity]}`}
    >
      {severity}
    </span>
  );
}
