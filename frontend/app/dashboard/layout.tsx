import { redirect } from "next/navigation";
import { getAuthUser } from "../lib/api";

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
    <main className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-6">
            <a href="/dashboard" className="font-bold text-slate-950">
              DevGuard AI
            </a>
            <nav className="flex gap-4 text-sm">
              <a href="/dashboard" className="text-slate-600 hover:text-slate-950">
                Repositories
              </a>
              <a href="/dashboard/status" className="text-slate-600 hover:text-slate-950">
                Status Logs
              </a>
            </nav>
          </div>
          <span className="text-sm text-slate-600">{user.login}</span>
        </div>
      </header>
      {children}
    </main>
  );
}
