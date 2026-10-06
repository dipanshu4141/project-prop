export default function PropertiesLoading() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
      <div className="h-3 w-20 rounded-full bg-slate-200/70 animate-pulse" />
      <div className="mt-2 h-8 w-40 rounded-full bg-slate-200/70 animate-pulse" />

      <div className="mt-6 flex gap-2">
        <div className="h-11 flex-1 rounded-full bg-white animate-pulse" />
        <div className="h-11 w-11 rounded-full bg-white animate-pulse sm:w-28" />
      </div>
      <div className="mt-3 flex gap-2">
        {[64, 56, 72, 88, 80].map((w, i) => (
          <div key={i} className="h-9 rounded-full bg-white animate-pulse" style={{ width: w }} />
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="h-3 w-24 rounded-full bg-slate-100 animate-pulse" />
            <div className="mt-3 h-4 w-36 rounded-full bg-slate-100 animate-pulse" />
            <div className="mt-2 h-6 w-28 rounded-full bg-slate-100 animate-pulse" />
            <div className="mt-4 h-3 w-40 rounded-full bg-slate-100 animate-pulse" />
            <div className="mt-4 h-px bg-slate-100" />
            <div className="mt-3 flex items-center justify-between">
              <div className="h-6 w-24 rounded-full bg-slate-100 animate-pulse" />
              <div className="h-6 w-6 rounded-full bg-slate-100 animate-pulse" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}