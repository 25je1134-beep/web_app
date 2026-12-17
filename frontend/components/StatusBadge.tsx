export function StatusBadge({
  status,
}: {
  status: "success" | "partial" | "error";
}) {
  const classes = {
    success: "border-green-200 bg-green-50 text-green-700",
    partial: "border-yellow-200 bg-yellow-50 text-yellow-700",
    error: "border-red-200 bg-red-50 text-red-700",
  };

  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${classes[status]}`}
    >
      {status}
    </span>
  );
}
