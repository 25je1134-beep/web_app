import { redirect } from "next/navigation";
import { getApiUrl, getAuthUser } from "../lib/api";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getAuthUser();
  if (!user) {
    redirect("/");
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-800 bg-slate-950 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-6">
            <a href="/dashboard" className="font-bold tracking-tight text-white">
              DevGuard AI
            </a>
            <nav className="flex gap-4 text-sm">
              <a href="/dashboard" className="text-slate-300 hover:text-white">
                Repositories
              </a>
              <a href="/dashboard/status" className="text-slate-300 hover:text-white">
                Status Logs
              </a>
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-300">{user.login}</span>
            <form action={`${getApiUrl()}/api/auth/logout`} method="post">
              <button
                type="submit"
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-500 hover:text-white"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      {children}
    </main>
  );
}
