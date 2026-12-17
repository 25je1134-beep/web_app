export default function RepositoryLoading() {
  return (
    <section className="mx-auto max-w-6xl animate-pulse px-6 py-10" aria-label="Loading repository">
      <div className="h-4 w-28 rounded bg-slate-200" />
      <div className="mt-4 h-8 w-64 rounded bg-slate-200" />
      <div className="mt-8 h-80 rounded-xl border border-slate-200 bg-white" />
      <div className="mt-8 h-48 rounded-xl border border-slate-200 bg-white" />
    </section>
  );
}
