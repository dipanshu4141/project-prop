export default function PropertyDetailLoading() {
  return (
    <div className="min-h-screen bg-[#F7F5F0]">
      <div className="mx-auto max-w-2xl lg:pt-6">
        <div className="bg-[#0B1F14] px-5 pt-5 pb-12 lg:rounded-t-3xl">
          <div className="h-9 w-9 rounded-full bg-white/10" />
          <div className="mt-5 flex gap-2">
            <div className="h-7 w-20 rounded-full bg-white/10 animate-pulse" />
            <div className="h-7 w-24 rounded-full bg-white/10 animate-pulse" />
          </div>
          <div className="mt-3 h-3 w-40 rounded-full bg-white/10 animate-pulse" />
        </div>

        <div className="relative -mt-6 space-y-3 rounded-t-3xl bg-white px-5 pt-6 pb-5">
          <div className="h-3 w-16 rounded-full bg-slate-100 animate-pulse" />
          <div className="h-7 w-48 rounded-full bg-slate-100 animate-pulse" />
          <div className="h-4 w-36 rounded-full bg-slate-100 animate-pulse" />
          <div className="h-8 w-32 rounded-full bg-slate-100 animate-pulse" />
          <div className="grid grid-cols-4 gap-2 border-y border-slate-100 py-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex flex-col items-center gap-2">
                <div className="h-5 w-5 rounded-full bg-slate-100 animate-pulse" />
                <div className="h-3 w-12 rounded-full bg-slate-100 animate-pulse" />
              </div>
            ))}
          </div>
          <div className="h-20 w-full rounded-2xl bg-slate-100 animate-pulse" />
        </div>

        <div className="space-y-3 px-4 pt-4">
          <div className="h-11 rounded-xl bg-slate-200/60 animate-pulse" />
          <div className="space-y-3 rounded-2xl bg-white p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between">
                <div className="h-3 w-20 rounded-full bg-slate-100 animate-pulse" />
                <div className="h-3 w-28 rounded-full bg-slate-100 animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}