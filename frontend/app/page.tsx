import { redirect } from "next/navigation";
import { getApiUrl, getAuthUser } from "./lib/api";

type HomeProps = {
  searchParams: { error?: string };
};

export default async function Home({ searchParams }: HomeProps) {
  const user = await getAuthUser();
  if (user) {
    redirect("/dashboard");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-8 text-center shadow-2xl shadow-indigo-950/30">
        <span className="inline-flex rounded-full border border-indigo-400/30 bg-indigo-400/10 px-3 py-1 text-xs font-semibold tracking-wide text-indigo-300">
          AUTOMATED PR REVIEW
        </span>
        <h1 className="mt-5 text-3xl font-bold text-white">DevGuard AI</h1>
        <p className="mt-3 text-slate-300">
          Automated security and code quality reviews for your pull requests.
        </p>
        {searchParams.error && (
          <p className="mt-5 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">
            {searchParams.error.replaceAll("_", " ")}
          </p>
        )}
        <a
          href={`${getApiUrl()}/api/auth/github`}
          className="mt-6 inline-flex w-full items-center justify-center rounded-lg bg-indigo-500 px-4 py-3 font-semibold text-white transition hover:bg-indigo-400"
        >
          Sign in with GitHub
        </a>
      </section>
    </main>
  );
}
