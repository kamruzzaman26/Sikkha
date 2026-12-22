import { Suspense } from "react";
import HomeContent from "@/components/home-content";

function HomeLoadingSkeleton() {
  return (
    <main
      aria-busy="true"
      className="min-h-screen w-full bg-[#f6f8f7] px-3 pt-3 sm:px-6 sm:pt-5 lg:px-8"
    >
      <div className="mx-auto w-full max-w-7xl">
        <p role="status" className="mb-4 text-center text-sm font-semibold text-slate-600">
          লোড হচ্ছে...
        </p>
        <div aria-hidden="true" className="mb-4 h-40 rounded-2xl bg-slate-200/70 sm:h-56" />
        <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="h-44 rounded-xl bg-slate-200/60" />
          ))}
        </div>
      </div>
    </main>
  );
}

export default function Home({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  return (
    <Suspense fallback={<HomeLoadingSkeleton />}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}
