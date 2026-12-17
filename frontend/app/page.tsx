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
    <main className="flex min-h-screen items-center justify-center px-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-3xl font-bold text-slate-950">DevGuard AI</h1>
        <p className="mt-3 text-slate-600">
          Automated security and code quality reviews for your pull requests.
        </p>
        {searchParams.error && (
          <p className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {searchParams.error.replaceAll("_", " ")}
          </p>
        )}
        <a
          href={`${getApiUrl()}/api/auth/github`}
          className="mt-6 inline-flex w-full items-center justify-center rounded-lg bg-slate-950 px-4 py-3 font-semibold text-white transition hover:bg-slate-800"
        >
          Sign in with GitHub
        </a>
      </section>
    </main>
  );
}
