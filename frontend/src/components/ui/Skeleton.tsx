/**
 * Loading skeletons. Plain light-grey pulsing blocks — no shimmer gradients,
 * no emoji, no invented content.
 */

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-cream ${className}`} />;
}

export function ProductCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="overflow-hidden rounded-[10px] border border-black/10 bg-white dark:border-nightline dark:bg-nightcard"
    >
      <Skeleton className="aspect-[4/3] w-full rounded-none" />
      <div className="space-y-3 p-4">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-9 w-full rounded-full" />
      </div>
    </div>
  );
}
