/**
 * What a page shows while the server builds it (loading.tsx), so a click answers at once. It fades in after a
 * moment, so a fast page never flashes it.
 */
const bar = 'rounded-lg bg-[#ECE8DF] animate-pulse motion-reduce:animate-none';

export function PageSkeleton({ kind = 'page', label = 'Loading…' }: { kind?: 'page' | 'deal' | 'results' | 'list'; label?: string }) {
  return (
    <div className="skeleton-in max-w-6xl mx-auto" role="status" aria-live="polite" data-skeleton="">
      <span className="sr-only">{label}</span>
      <div className={`${bar} h-3 w-24`} />
      <div className={`${bar} mt-3 h-7 w-64 max-w-full`} />
      <div className={`${bar} mt-2 h-3.5 w-80 max-w-full`} />
      {kind === 'deal' && (
        <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="rounded-[14px] border border-[#ECE8DF] bg-white p-4">
                <div className={`${bar} h-4 w-40`} />
                <div className={`${bar} mt-3 h-9 w-full`} />
                <div className={`${bar} mt-2 h-9 w-2/3`} />
              </div>
            ))}
          </div>
          <div className="hidden space-y-3 lg:block">
            <div className={`${bar} h-40 w-full`} />
            <div className={`${bar} h-28 w-full`} />
          </div>
        </div>
      )}
      {kind === 'results' && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`${bar} h-24`} />
            ))}
          </div>
          <div className={`${bar} mt-4 h-64 w-full`} />
        </>
      )}
      {kind === 'list' && (
        <div className="mt-6 space-y-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className={`${bar} h-14 w-full`} />
          ))}
        </div>
      )}
      {kind === 'page' && <div className={`${bar} mt-6 h-[60vh] w-full`} />}
    </div>
  );
}
