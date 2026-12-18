"use client";

import { useRouter } from "next/navigation";
import type { AdminProductsLanguage } from "@/lib/admin-products-copy";

export function AdminProductsLanguageToggle({ language }: { language: AdminProductsLanguage }) {
  const router = useRouter();
  function chooseLanguage(nextLanguage: AdminProductsLanguage) {
    if (nextLanguage === language) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `admin-products-language=${nextLanguage}; Path=/admin; Max-Age=31536000; SameSite=Lax${secure}`;
    router.refresh();
  }
  return (
    <div role="group" aria-label="Admin language" className="inline-flex rounded-full border border-slate-200 bg-white p-1 text-xs font-semibold">
      <button type="button" aria-pressed={language === "bn"} onClick={() => chooseLanguage("bn")} className={`rounded-full px-3 py-1.5 ${language === "bn" ? "bg-emerald-800 text-white" : "text-slate-600 hover:bg-emerald-50"}`}>বাং</button>
      <button type="button" aria-pressed={language === "en"} onClick={() => chooseLanguage("en")} className={`rounded-full px-3 py-1.5 ${language === "en" ? "bg-emerald-800 text-white" : "text-slate-600 hover:bg-emerald-50"}`}>EN</button>
    </div>
  );
}
