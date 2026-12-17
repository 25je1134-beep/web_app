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
  const response = await fetch(`${getApiUrl()}/api/repos`, {
    headers: cookieHeader ? { cookie: cookieHeader } : undefined,
    cache: "no-store",
  });
  const repositories = response.ok
    ? ((await response.json()) as Repository[])
    : [];
  const repository = repositories.find((item) => item._id === params.repoId);

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <a href="/dashboard" className="text-sm text-slate-600 hover:text-slate-950">
        ← Repositories
      </a>
      <h1 className="mt-3 text-2xl font-bold text-slate-950">
        {repository?.fullName || "Repository"}
      </h1>

      <div className="mt-6">
        <SeverityChart repoId={params.repoId} />
      </div>

      <h2 className="mb-4 mt-8 text-lg font-semibold text-slate-950">
        PR review history
      </h2>
      <ReviewHistoryTable repoId={params.repoId} />
    </section>
  );
}
