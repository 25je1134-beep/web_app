"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "../lib/client-api";
import type { Repository } from "../lib/types";
import { LoadingSpinner } from "../../components/LoadingSpinner";

type GitHubRepo = {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  description: string | null;
};

export function RepoManager({
  initialRepositories,
  initialError,
}: {
  initialRepositories: Repository[];
  initialError: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState<GitHubRepo[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [connectingId, setConnectingId] = useState<number | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);

  async function openConnectModal() {
    setOpen(true);
    setError("");
    setLoading(true);

    try {
      const response = await apiFetch("/api/repos/available");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load repositories");
      setAvailable(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load repositories");
    } finally {
      setLoading(false);
    }
  }

  async function connectRepo(repo: GitHubRepo) {
    setError("");
    setConnectingId(repo.id);
    const [owner, repoName] = repo.full_name.split("/");

    try {
      const response = await apiFetch("/api/repos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner,
          repo: repoName,
          githubRepoId: repo.id,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to connect repository");

      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to connect repository");
    } finally {
      setConnectingId(null);
    }
  }

  async function disconnectRepo(repo: Repository) {
    if (!window.confirm(`Disconnect ${repo.fullName}?`)) return;

    setError("");
    setDisconnectingId(repo._id);
    try {
      const response = await apiFetch(`/api/repos/${repo._id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Unable to disconnect repository");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to disconnect repository");
    } finally {
      setDisconnectingId(null);
    }
  }

  return (
    <>
      <div className="mb-5 flex justify-end">
        <button
          type="button"
          onClick={openConnectModal}
          className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Connect repository
        </button>
      </div>

      {!open && (initialError || error) && (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error || initialError}
        </p>
      )}

      {initialError ? (
        <div className="rounded-xl border border-red-200 bg-white p-8 text-center text-slate-700">
          <p>Repositories are unavailable until the backend responds.</p>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="mt-3 font-semibold text-indigo-700 hover:underline"
          >
            Retry
          </button>
        </div>
      ) : initialRepositories.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-slate-600">
          No repositories connected yet.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {initialRepositories.map((repo) => (
            <article key={repo._id} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-semibold text-slate-950">{repo.fullName}</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {repo.lastReviewedAt
                      ? `Last reviewed ${new Date(repo.lastReviewedAt).toLocaleString()}`
                      : "No reviews processed"}
                  </p>
                </div>
                <span className="rounded-full border border-green-200 bg-green-50 px-2 py-1 text-xs font-semibold text-green-700">
                  Connected
                </span>
              </div>
              <div className="mt-5 flex gap-3">
                <a
                  href={`/dashboard/repos/${repo._id}`}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
                >
                  View reviews
                </a>
                <button
                  type="button"
                  disabled={disconnectingId === repo._id}
                  onClick={() => disconnectRepo(repo)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
                >
                  {disconnectingId === repo._id ? "Disconnecting…" : "Disconnect"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <section className="max-h-[80vh] w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h2 className="font-semibold">Connect a repository</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close">
                ×
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-5">
              {error && (
                <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              )}
              {loading && <LoadingSpinner label="Loading repositories…" />}
              {!loading && available.length === 0 && (
                <p className="text-sm text-slate-600">No accessible repositories found.</p>
              )}
              {available
                .filter(
                  (repo) =>
                    !initialRepositories.some(
                      (connected) => connected.githubRepoId === repo.id
                    )
                )
                .map((repo) => (
                <button
                  key={repo.id}
                  type="button"
                  disabled={connectingId !== null}
                  onClick={() => connectRepo(repo)}
                  className="mb-2 flex w-full items-start justify-between rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50"
                >
                  <span>
                    <span className="block font-medium">{repo.full_name}</span>
                    {repo.description && (
                      <span className="mt-1 block text-sm text-slate-600">
                        {repo.description}
                      </span>
                    )}
                  </span>
                  <span className="ml-3 text-xs text-slate-500">
                    {connectingId === repo.id
                      ? "Connecting…"
                      : repo.private
                        ? "Private"
                        : "Public"}
                  </span>
                </button>
                ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
