export function ChartSkeleton({ height = 200 }: { height?: number }) {
  return (
    <div className="shimmer w-full rounded-lg" style={{ height }} aria-hidden>
      <div className="shimmer-sweep" />
    </div>
  );
}

export function ErrorState({ message, height = 200 }: { message?: string; height?: number }) {
  return (
    <div
      className="flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-crit/20 bg-crit/5 text-center"
      style={{ height }}
    >
      <span className="text-sm font-medium text-crit">Backend unreachable</span>
      <span className="max-w-xs px-4 text-xs text-faint">{message ?? "Could not load metrics."}</span>
    </div>
  );
}
