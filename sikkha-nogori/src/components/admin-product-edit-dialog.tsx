"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AdminIcon } from "@/components/admin-icons";
import type { AdminProductsLanguage } from "@/lib/admin-products-copy";

export function AdminProductEditDialog({ title, children, language = "bn" }: { title: string; children: ReactNode; language?: AdminProductsLanguage }) {
  const [open, setOpen] = useState(false);
  const bn = language === "bn";
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", onKeyDown); };
  }, [open]);
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={bn ? `${title} সম্পাদনা করুন` : `Edit ${title}`} className="h-8 rounded-lg bg-emerald-700 px-3 text-[11px] font-semibold text-white transition hover:bg-emerald-800">{bn ? "সম্পাদনা" : "Edit"}</button>
    {open && <div className="fixed inset-0 z-[120] flex justify-end bg-slate-950/50 backdrop-blur-[2px]"}>
      <button type="button" aria-label={bn ? "প্রোডাক্ট এডিটর বন্ধ করুন" : "Close product editor"} onClick={() => setOpen(false)} className="absolute inset-0 size-full cursor-default" />
      <section role="dialog" aria-modal="true" aria-label={bn ? `প্রোডাক্ট সম্পাদনা: ${title}` : `Edit product: ${title}`} className="relative z-10 flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-4"><div className="min-w-0"><p className={`text-[10px] font-bold text-emerald-700 ${bn ? "tracking-normal" : "uppercase tracking-[0.16em]"}`}>{bn ? "প্রোডাক্ট এডিটর" : "Product editor"}</p><h2 className="truncate text-base font-bold text-slate-900">{title}</h2></div>
          <button type="button" onClick={() => setOpen(false)} aria-label={bn ? "এডিটর বন্ধ করুন" : "Close editor"} className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><AdminIcon name="x" className="size-4" /></button>
        </header><div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">{children}</div>
      </section>
    </div>}
  </>;
}
