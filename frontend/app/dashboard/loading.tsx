export default function DashboardLoading() {
  return (
    <section className="mx-auto max-w-6xl animate-pulse px-6 py-10" aria-label="Loading dashboard">
      <div className="h-8 w-64 rounded bg-slate-200" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="h-36 rounded-xl border border-slate-200 bg-white" />
        <div className="h-36 rounded-xl border border-slate-200 bg-white" />
      </div>
    </section>
  );
}
