"use client";

import Image from "next/image";
import { useState } from "react";

export function ProductCover({ src, title, alt, className = "" }: { src?: string | null; title: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <div role="img" aria-label={alt} className={`flex min-h-24 items-center justify-center overflow-hidden rounded-md border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-emerald-50 p-3 text-center shadow-inner ${className}`}><div className="max-w-full border-y border-amber-300/70 px-2 py-3"><span className="block text-[10px] font-semibold tracking-[0.2em] text-emerald-800">শিক্ষা নগরী</span><span className="mt-2 line-clamp-4 block break-words text-sm font-extrabold leading-5 text-slate-800">{title}</span><span className="mt-2 block text-[9px] text-slate-500">বই / পণ্য</span></div></div>;
  return <Image src={src} alt={alt} width={360} height={480} unoptimized referrerPolicy="no-referrer" onError={() => setFailed(true)} className={className} />;
}
