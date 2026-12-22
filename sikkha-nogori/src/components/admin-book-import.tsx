"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { confirmBookImport, previewBookImport } from "@/app/admin/import-actions";
import { MAX_BOOK_IMPORT_BYTES } from "@/lib/book-import-limits.mjs";
import type { BookImportActionResult, BookImportRowResult } from "@/lib/book-import-types";
import { xlsxToCsv } from "@/lib/xlsx-to-csv.mjs";
import { jsonCatalogToCsv } from "@/lib/json-catalog-import.mjs";
import type { AdminProductsLanguage } from "@/lib/admin-products-copy";
import { adminProductsText } from "@/lib/admin-products-copy";

function statusLabel(status: BookImportRowResult["status"], language: AdminProductsLanguage): string {
  const bn = language === "bn";
  const labels = { ready: bn ? "ইমপোর্টের জন্য প্রস্তুত" : "Ready to import", invalid: adminProductsText("Needs correction", language), duplicate: bn ? "ডুপ্লিকেট" : "Duplicate", imported: bn ? "ড্রাফট হিসেবে সংরক্ষিত" : "Saved as draft", failed: bn ? "ব্যর্থ" : "Failed" };
  return labels[status];
}

function ImportRows({ rows, bn, language }: { rows: BookImportRowResult[]; bn: boolean; language: AdminProductsLanguage }) {
  return <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[78rem] border-collapse text-left text-sm"><thead className="bg-slate-50 text-slate-700"><tr>{[bn ? "ফাইলের সারি" : "File row", bn ? "প্রোডাক্ট" : "Product", bn ? "ধরন / বিক্রয়" : "Type / Sales", bn ? "লেখক / প্রকাশক" : "Authors / Publisher", bn ? "ক্যাটাগরি" : "Categories", bn ? "অ্যাফিলিয়েট / ছবি" : "Affiliate / Image", bn ? "বেস্টসেলার / অবস্থা" : "Bestseller / Status"].map((label) => <th key={label} scope="col" className="px-3 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row) => <tr key={row.rowNumber} className="align-top"><td className="whitespace-nowrap px-3 py-3 font-semibold">{row.rowNumber}</td><td className="max-w-64 whitespace-pre-wrap break-words px-3 py-3">{row.bookName || "—"}</td><td className="px-3 py-3"><p>{row.productType || "—"}</p><p className="text-xs text-slate-500">{row.salesType || "—"}</p></td><td className="max-w-56 px-3 py-3 text-xs"><p>{row.authors?.join(" · ") || "—"}</p><p className="mt-1 text-slate-500">{row.publishers?.join(" · ") || "—"}</p><p className="mt-1 text-slate-500">{row.brands?.join(" · ") || row.instructors?.join(" · ") || "—"}</p></td><td className="max-w-64 px-3 py-3 text-xs">{row.categories?.join(" | ") || "—"}</td><td className="max-w-64 break-all px-3 py-3 text-xs"><p>{row.affiliateUrl || "—"}</p><p className="mt-1 text-slate-500">{row.imageUrl || "—"}</p></td><td className="max-w-80 px-3 py-3"><p className="font-bold">{row.bestseller ? (bn ? "বেস্টসেলার তালিকা" : "Bestseller list") : "—"}</p><p className="mt-1 font-semibold">{statusLabel(row.status, language)}</p>{row.reasons.length > 0 && <ul className="mt-1 list-inside list-disc text-rose-700">{row.reasons.map((reason, index) => <li key={`${row.rowNumber}-${index}`}>{reason}</li>)}</ul>}</td></tr>)}</tbody></table></div>;
}

function Summary({ rows, bn }: { rows: BookImportRowResult[]; bn: boolean }) {
  const counts = { imported: rows.filter((row) => row.status === "imported").length, failed: rows.filter((row) => row.status === "failed").length, duplicate: rows.filter((row) => row.status === "duplicate").length, invalid: rows.filter((row) => row.status === "invalid").length, ready: rows.filter((row) => row.status === "ready").length };
  const items = [
    ...(counts.imported > 0 ? [`${bn ? "ইমপোর্ট হয়েছে" : "Imported"}: ${counts.imported}`] : []),
    `${bn ? "ব্যর্থ" : "Failed"}: ${counts.failed}`,
    `${bn ? "ডুপ্লিকেট" : "Duplicates"}: ${counts.duplicate}`,
    ...(counts.invalid > 0 ? [`${bn ? "সংশোধন প্রয়োজন" : "Needs correction"}: ${counts.invalid}`] : []),
    ...(counts.ready > 0 ? [`${bn ? "প্রস্তুত" : "Ready"}: ${counts.ready}`] : []),
  ];
  return <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">{items.join(" · ")}</p>;
}

export function AdminBookImport({ language = "bn" }: { language?: AdminProductsLanguage }) {
  const bn = language === "bn";
  const t = (key: string) => adminProductsText(key, language);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [csvText, setCsvText] = useState("");
  const [rows, setRows] = useState<BookImportRowResult[]>([]);
  const [report, setReport] = useState<BookImportActionResult | null>(null);
  const [error, setError] = useState("");
  const [loadingFile, setLoadingFile] = useState(false);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [createMissing, setCreateMissing] = useState(false);
  const [newCategories, setNewCategories] = useState<string[]>([]);
  const busy = loadingFile || validating || importing;

  async function prepareFile(file?: File) {
    if (busy || !file) return;
    setCsvText(""); setRows([]); setReport(null); setError(""); setSelectedFile(null);
    if (file.size === 0) { setError(bn ? "ফাইলটি খালি। একটি CSV, XLSX বা JSON ফাইল নির্বাচন করুন।" : "The file is empty. Choose a CSV, XLSX, or JSON file."); return; }
    if (file.size > MAX_BOOK_IMPORT_BYTES) { setError(bn ? "ফাইলের আকার 512 KB-এর বেশি হতে পারবে না।" : "The file must not exceed 512 KB."); return; }
    if (!file.name.includes(".")) { setError(bn ? "ফাইলের নামের শেষে .csv, .xlsx অথবা .json থাকতে হবে।" : "The filename must end in .csv, .xlsx, or .json."); return; }
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (extension !== "csv" && extension !== "xlsx" && extension !== "json") { setError(bn ? "শুধু .csv, .xlsx অথবা .json ফাইল গ্রহণযোগ্য।" : "Only .csv, .xlsx, or .json files are accepted."); return; }
    setLoadingFile(true);
    try {
      const text = extension === "csv"
        ? await file.text()
        : extension === "xlsx"
          ? await xlsxToCsv(await file.arrayBuffer())
          : jsonCatalogToCsv(await file.text(), language);
      if (extension === "json" && new TextEncoder().encode(text).length > MAX_BOOK_IMPORT_BYTES) {
        setError(bn ? "JSON থেকে তৈরি CSV-এর আকার 512 KB-এর বেশি। ছোট JSON ফাইল দিয়ে আবার চেষ্টা করুন।" : "The CSV generated from this JSON exceeds 512 KB. Use a smaller JSON file and try again.");
        return;
      }
      if (!text.trim()) {
        setError(bn ? "ফাইলটি খালি বা পড়ার উপযোগী নয়। CSV/XLSX/JSON ফাইল যাচাই করুন।" : "The file is empty or unreadable. Check the CSV/XLSX/JSON file.");
        return;
      }
      setSelectedFile(file); setCsvText(text);
    } catch (cause) {
      const jsonError = extension === "json" && cause instanceof Error && cause.name === "JsonCatalogImportError" ? cause.message : "";
      setError(jsonError || (bn ? "ফাইলটি পড়া যায়নি। CSV/XLSX/JSON ফাইল যাচাই করে আবার চেষ্টা করুন।" : "Could not read the file. Check the CSV/XLSX/JSON file and try again."));
    } finally { setLoadingFile(false); }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    await prepareFile(file);
  }
  async function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault(); setDragging(false);
    const file = event.dataTransfer.files[0]; if (!file) return;
    await prepareFile(file);
  }
  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault(); if (busy) return; setDragging(true);
  }

  async function handlePreview() {
    if (busy || !csvText) return;
    setValidating(true); setError(""); setReport(null); setRows([]);
    try {
      const result = await previewBookImport(csvText, createMissing); setRows(result.rows); setNewCategories(result.newCategories ?? []);
      if (result.error) setError(bn ? "প্রিভিউ যাচাই সম্পন্ন হয়নি। ফাইলের তথ্য সংশোধন করে আবার চেষ্টা করুন।" : "Preview validation could not be completed. Correct the file and try again.");
    } catch { setError(bn ? "ফাইল যাচাই করা যায়নি। আবার চেষ্টা করুন।" : "File validation failed. Please try again."); }
    finally { setValidating(false); }
  }
  async function handleConfirm() {
    if (busy || !csvText || !rows.some((row) => row.status === "ready")) { setError(bn ? "ইমপোর্টের জন্য যাচাইকৃত নতুন সারি নেই।" : "There are no validated new rows ready to import."); return; }
    const readyCount = rows.filter((row) => row.status === "ready").length;
    if (!window.confirm(t("Confirm import of {count} validated products?").replace("{count}", String(readyCount)))) return;
    setImporting(true); setError("");
    try { const result = await confirmBookImport(csvText, createMissing); setRows(result.rows); setNewCategories(result.newCategories ?? []); setReport(result); if (result.error) setError(bn ? "কিছু সারি ইমপোর্ট হয়নি। রিপোর্ট পর্যালোচনা করুন।" : "Some rows could not be imported. Review the report."); }
    catch { setError(bn ? "ইমপোর্ট সম্পন্ন করা যায়নি। অবস্থা অনিশ্চিত হলে আবার Preview চালান।" : "Import could not be completed. If any row status is uncertain, run the preview again."); }
    finally { setImporting(false); }
  }

  return <section aria-labelledby="book-import-heading" className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
    <h2 id="book-import-heading" className="scroll-mt-24 text-xl font-bold text-slate-900">{bn ? "বাল্ক প্রোডাক্ট ইমপোর্ট (CSV / XLSX / JSON)" : "Bulk Import Products (CSV / XLSX / JSON)"}</h2>
    <p className="mt-1 text-sm text-slate-600">{bn ? "সর্বোচ্চ 512 KB · একবারে সর্বোচ্চ 500টি সারি" : "Maximum 512 KB · Up to 500 rows per import"}</p>
    <details className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"><summary className="cursor-pointer text-sm font-semibold text-emerald-800">{t("Import rules & required columns")}</summary>
      <ul className="mt-3 list-inside list-disc space-y-2 text-sm leading-6 text-slate-700">
        <li>{bn ? "প্রয়োজনীয় কলাম:" : "Required columns:"} <code className="rounded bg-white px-1.5 py-0.5">product_name</code>, <code className="rounded bg-white px-1.5 py-0.5">image_url</code>, <code className="rounded bg-white px-1.5 py-0.5">sales_type</code>।</li>
        <li>{bn ? "একই JSON ফাইলে Direct Sale ও Affiliate—দুই ধরনের পণ্য রাখা যাবে। Direct Sale-এর জন্য" : "A single JSON file may contain both Direct Sale and Affiliate products. For Direct Sale use"} <code className="rounded bg-white px-1.5 py-0.5">sales_type=direct</code> {bn ? "ও" : "and"} <code className="rounded bg-white px-1.5 py-0.5">affiliate_url</code> {bn ? "ফাঁকা রাখুন; Affiliate-এর জন্য" : "empty; for Affiliate use"} <code className="rounded bg-white px-1.5 py-0.5">sales_type=affiliate</code> {bn ? "ও অনুমোদিত HTTPS partner URL দিন।" : "with an approved HTTPS partner URL."}</li>
        <li>{bn ? "পুরোনো" : "Legacy"} <code className="rounded bg-white px-1.5 py-0.5">book_name</code>, <code className="rounded bg-white px-1.5 py-0.5">affiliate_url</code>, <code className="rounded bg-white px-1.5 py-0.5">image_url</code> {bn ? "JSON রেকর্ডও সমর্থিত; JSON array অথবা products/items wrapper ব্যবহার করা যাবে।" : "JSON records remain supported; use a JSON array or products/items wrapper."} <code className="rounded bg-white px-1.5 py-0.5">author_names</code>, <code className="rounded bg-white px-1.5 py-0.5">instructor_names</code> {bn ? "ও" : "and"} <code className="rounded bg-white px-1.5 py-0.5">category_paths</code> {bn ? "অ্যারে দিলে | দিয়ে যুক্ত হবে।" : "arrays are joined with |."}</li>
        <li>{bn ? "Bestseller flag শুধু draft curated তালিকায় যোগ করে; বিক্রির র‍্যাঙ্কিং যাচাই করে না।" : "The bestseller flag adds to a draft curated list; it does not verify sales rankings."} <code className="rounded bg-white px-1.5 py-0.5">bestseller</code></li>
        <li>{bn ? "ক্যাটাগরি Catalog Entities-এ থাকতে হবে (শেষ নাম বা পুরো পথ দুটোই চলবে), না থাকলে নিচের অপশন টিক দিয়ে নতুন তৈরি করতে পারবেন; সব ইমপোর্ট করা পণ্য প্রথমে unpublished draft হিসেবে সংরক্ষিত হবে।" : "Categories must already exist in Catalog Entities (a leaf name or full path works) unless you tick the option below to create missing ones; all imported products are initially saved as unpublished drafts."}</li>
      </ul>
    </details>
    <div className="mt-3"><a href="/templates/smart-catalog-import-template.csv" download className="inline-flex min-h-10 items-center rounded-lg border border-emerald-200 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">{t("Download CSV Template")}</a><p className="mt-1 text-xs text-slate-500">{t("Open in Excel or Google Sheets to save as .xlsx")}</p></div>
    <div onDragOver={handleDragOver} onDragLeave={() => setDragging(false)} onDrop={handleDrop} className={`mt-5 rounded-xl border-2 border-dashed p-5 text-center transition ${dragging && !busy ? "border-emerald-600 bg-emerald-50" : "border-slate-300 bg-slate-50"} `}>
      <input ref={fileInputRef} id="book-import-csv" type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.json,application/json" disabled={busy} onChange={handleFileChange} className="sr-only" />
      <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800"><span aria-hidden="true" className="text-xl">⇧</span></div>
      <p className="mt-2 text-sm font-semibold text-slate-800">{bn ? "ফাইল এখানে টেনে আনুন অথবা নির্বাচন করুন" : "Drop a file here or browse"}</p>
      <p className="mt-1 text-xs text-slate-500">.csv / .xlsx / .json · 512 KB</p>
      <button type="button" disabled={busy} onClick={() => fileInputRef.current?.click()} className="mt-3 min-h-10 rounded-lg bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 disabled:opacity-50">{bn ? "ফাইল নির্বাচন" : "Choose file"}</button>
      {selectedFile && !error && <p className="mt-3 text-xs font-medium text-emerald-800" aria-live="polite">{selectedFile.name} · {(selectedFile.size / 1024).toFixed(1)} KB</p>}
      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{bn ? "ফাইল বাতিল:" : "File rejected:"} {error}</p>}
    </div>
    <label className="mt-4 flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={createMissing} disabled={busy} onChange={(event) => { setCreateMissing(event.target.checked); setNewCategories([]); }} className="mt-1 size-4" /><span>{bn ? "যে ক্যাটাগরি নেই সেগুলো ইমপোর্টের সময় স্বয়ংক্রিয়ভাবে তৈরি করুন (সক্রিয়, প্রয়োজনে পরে Categories থেকে সরান)" : "Create missing categories automatically during import (active; move them later from Categories)"}</span></label>
    <button type="button" disabled={busy || !csvText} onClick={handlePreview} className="mt-4 min-h-11 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50">{loadingFile ? t("Loading file…") : validating ? t("Validating…") : importing ? (bn ? "ইমপোর্ট হচ্ছে…" : "Importing…") : t("Preview & Validate")}</button>
    {newCategories.length > 0 && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><p className="font-semibold">{report ? (bn ? "নতুন তৈরি হওয়া ক্যাটাগরি:" : "Categories created:") : (bn ? "ইমপোর্টের সময় এই নতুন ক্যাটাগরিগুলো তৈরি হবে:" : "These new categories will be created on import:")}</p><ul className="mt-1 list-inside list-disc">{newCategories.map((path) => <li key={path}>{path}</li>)}</ul></div>}
    {report?.rows.length ? <Summary rows={report.rows} bn={bn} /> : null}
    {rows.length > 0 && <ImportRows rows={rows} bn={bn} language={language} />}
    {rows.some((row) => row.status === "ready") && !report && !error && <button type="button" disabled={busy} onClick={handleConfirm} className="mt-5 min-h-11 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-50">{importing ? (bn ? "ইমপোর্ট হচ্ছে…" : "Importing…") : (bn ? "প্রস্তুত সারিগুলো ইমপোর্ট নিশ্চিত করুন" : "Confirm Import of Valid Rows")}</button>}
    {report && <p role="status" className="mt-4 text-sm leading-6 text-slate-600">{bn ? "ইমপোর্ট রিপোর্ট দেখুন। ব্যর্থ বা ভুল সারি সংশোধন করে নতুন করে Preview চালান।" : "Review the import report. Fix failed or invalid rows, select the CSV again and run a new preview."}</p>}
  </section>;
}
