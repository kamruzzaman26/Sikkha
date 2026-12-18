"use client";

import { useEffect, useRef, useState } from "react";
import type { AdminProductsLanguage } from "@/lib/admin-products-copy";

export function AdminCopyLinkButton({ url, language = "bn" }: { url: string; language?: AdminProductsLanguage }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  async function copy() {
    if (timer.current) clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      timer.current = setTimeout(() => { setCopied(false); timer.current = null; }, 2000);
    } catch { setCopied(false); }
  }
  return <div className="flex min-w-0 items-center gap-2"><span className="min-w-0 truncate font-mono text-xs text-slate-600" title={url}>{url}</span><button type="button" onClick={copy} aria-live="polite" className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">{copied ? (language === "bn" ? "কপি হয়েছে" : "Copied") : (language === "bn" ? "কপি" : "Copy")}</button></div>;
}
