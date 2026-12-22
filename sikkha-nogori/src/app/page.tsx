import { Suspense } from "react";
import HomeContent from "@/components/home-content";

export default function Home({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen animate-pulse bg-[#f7faf8] px-4 py-5 sm:px-8" role="status" aria-live="polite">
          <p className="mx-auto mb-5 max-w-7xl text-sm font-semibold text-emerald-800">লোড হচ্ছে...</p>
          <div className="mx-auto max-w-7xl space-y-5" aria-hidden="true">
            <div className="h-12 w-40 rounded-xl bg-emerald-100" />
            <div className="h-40 rounded-2xl bg-emerald-100 sm:h-56" />
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="h-20 rounded-xl bg-white shadow-sm sm:h-24" />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="h-48 rounded-xl bg-white shadow-sm sm:h-56" />
              ))}
            </div>
          </div>
        </div>
      }
    >
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}
