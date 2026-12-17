import { cookies } from "next/headers";
import { getApiUrl } from "../../../../../lib/api";
import type { AuditLog } from "../../../../../lib/types";
import { SeverityBadge } from "../../../../../../components/SeverityBadge";
import { StatusBadge } from "../../../../../../components/StatusBadge";

export default async function ReviewDetailPage({
  params,
}: {
  params: { repoId: string; logId: string };
}) {
  const cookieHeader = cookies().toString();
  let response: Response;
  try {
    response = await fetch(
      `${getApiUrl()}/api/logs/${params.repoId}/${params.logId}`,
      {
        headers: cookieHeader ? { cookie: cookieHeader } : undefined,
        cache: "no-store",
      }
    );
  } catch {
    return (
      <section className="mx-auto max-w-5xl px-6 py-10">
        <p className="rounded-lg border border-red-200 bg-white p-4 text-red-700">
          The API is unavailable. Check the backend connection and try again.
        </p>
      </section>
    );
  }

  if (!response.ok) {
    return (
      <section className="mx-auto max-w-5xl px-6 py-10">
        <p className="rounded-lg border border-red-200 bg-white p-4 text-red-700">
          Unable to load this review (HTTP {response.status}).
        </p>
      </section>
    );
  }

  const entry = (await response.json()) as AuditLog;

  return (
    <section className="mx-auto max-w-5xl px-6 py-10">
      <a
        href={`/dashboard/repos/${params.repoId}`}
        className="text-sm text-slate-600 hover:text-slate-950"
      >
        ← Review history
      </a>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-slate-600">PR #{entry.prNumber}</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">
            {entry.prTitle}
          </h1>
        </div>
        <StatusBadge status={entry.status} />
      </div>

      <div className="mt-5 grid gap-3 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-3">
        <div>
          <span className="block text-slate-500">Reviewed</span>
          <span>{new Date(entry.createdAt).toLocaleString()}</span>
        </div>
        <div>
          <span className="block text-slate-500">Findings</span>
          <span>{entry.findings.length}</span>
        </div>
        <div>
          <span className="block text-slate-500">Diff size</span>
          <span>{entry.diffCharCount.toLocaleString()} chars</span>
        </div>
      </div>

      {entry.errorMessage && (
        <p className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {entry.errorMessage}
        </p>
      )}

      <div className="mt-8 space-y-4">
        {entry.findings.length === 0 ? (
          <div className="rounded-xl border border-green-200 bg-green-50 p-6 text-green-700">
            No issues found.
          </div>
        ) : (
          entry.findings.map((finding, index) => (
            <article key={`${finding.title}-${index}`} className="rounded-xl border border-slate-200 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="font-semibold text-slate-950">{finding.title}</h2>
                <SeverityBadge severity={finding.severity} />
              </div>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-slate-500">Category</dt>
                  <dd className="capitalize">{finding.category}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">File</dt>
                  <dd>{finding.file}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Line</dt>
                  <dd>{finding.line ?? "N/A"}</dd>
                </div>
              </dl>
              <div className="mt-4">
                <h3 className="text-sm font-semibold text-slate-700">Description</h3>
                <p className="mt-1 text-sm text-slate-700">{finding.description}</p>
              </div>
              <div className="mt-4">
                <h3 className="text-sm font-semibold text-slate-700">Suggestion</h3>
                <p className="mt-1 text-sm text-slate-700">{finding.suggestion}</p>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
