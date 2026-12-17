import { cookies } from "next/headers";
import { getApiUrl } from "../../../lib/api";
import type { Repository } from "../../../lib/types";
import { ReviewHistoryTable } from "./ReviewHistoryTable";
import { SeverityChart } from "./SeverityChart";

export default async function RepositoryReviewPage({
  params,
}: {
  params: { repoId: string };
}) {
  const cookieHeader = cookies().toString();
  let repositories: Repository[];
  try {
    const response = await fetch(`${getApiUrl()}/api/repos`, {
      headers: cookieHeader ? { cookie: cookieHeader } : undefined,
      cache: "no-store",
    });
    if (!response.ok) {
      return (
        <section className="mx-auto max-w-6xl px-6 py-10">
          <p className="rounded-xl border border-red-200 bg-white p-6 text-red-700">
            Unable to load this repository. Please return to the repository list
            and try again.
          </p>
        </section>
      );
    }
    repositories = (await response.json()) as Repository[];
  } catch {
    return (
      <section className="mx-auto max-w-6xl px-6 py-10">
        <p className="rounded-xl border border-red-200 bg-white p-6 text-red-700">
          The API is unavailable. Check the backend connection and try again.
        </p>
      </section>
    );
  }
  const repository = repositories.find((item) => item._id === params.repoId);

  if (!repository) {
    return (
      <section className="mx-auto max-w-6xl px-6 py-10">
        <a href="/dashboard" className="text-sm text-slate-600 hover:text-slate-950">
          ← Repositories
        </a>
        <div className="mt-5 rounded-xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-slate-950">
            Repository not found
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            It may have been disconnected or you may not have access.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <a href="/dashboard" className="text-sm text-slate-600 hover:text-slate-950">
        ← Repositories
      </a>
      <h1 className="mt-3 text-2xl font-bold text-slate-950">
        {repository?.fullName || "Repository"}
      </h1>

      <div className="mt-6">
        <SeverityChart key={params.repoId} repoId={params.repoId} />
      </div>

      <h2 className="mb-4 mt-8 text-lg font-semibold text-slate-950">
        PR review history
      </h2>
      <ReviewHistoryTable key={params.repoId} repoId={params.repoId} />
    </section>
  );
}
