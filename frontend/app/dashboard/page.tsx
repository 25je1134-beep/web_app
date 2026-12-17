import { cookies } from "next/headers";
import type { Repository } from "../lib/types";
import { getApiUrl } from "../lib/api";
import { RepoManager } from "./RepoManager";

export default async function DashboardPage() {
  const cookieHeader = cookies().toString();
  const response = await fetch(`${getApiUrl()}/api/repos`, {
    headers: cookieHeader ? { cookie: cookieHeader } : undefined,
    cache: "no-store",
  });

  const repositories = response.ok
    ? ((await response.json()) as Repository[])
    : [];

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            Connected repositories
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage repositories receiving DevGuard AI reviews.
          </p>
        </div>
      </div>
      <RepoManager initialRepositories={repositories} />
    </section>
  );
}
