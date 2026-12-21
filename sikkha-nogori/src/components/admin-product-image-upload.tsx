"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { AdminProductsLanguage } from "@/lib/admin-products-copy";

type MediaFile = {
  id?: string | null;
  name: string;
  created_at?: string;
  metadata?: { mimetype?: string | null; size?: number };
};

const MEDIA_PAGE_SIZE = 200;
const MEDIA_MAX_PAGES = 10;

function isSupportedImage(file: MediaFile): boolean {
  if (!file.id || !file.name || file.name === ".emptyFolderPlaceholder" || file.name.startsWith(".")) {
    return false;
  }

  const mimetype = file.metadata?.mimetype;
  if (mimetype !== null && mimetype !== undefined) {
    return mimetype === "image/jpeg" || mimetype === "image/png" || mimetype === "image/webp";
  }

  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

type MediaTypeFilter = "all" | "jpg" | "png" | "webp";

function getMediaType(name: string, mimetype?: string | null): Exclude<MediaTypeFilter, "all"> | null {
  if (mimetype !== null && mimetype !== undefined) {
    if (mimetype === "image/jpeg") return "jpg";
    if (mimetype === "image/png") return "png";
    if (mimetype === "image/webp") return "webp";
    return null;
  }
  const match = name.match(/\.(jpe?g|png|webp)$/i);
  if (!match) return null;
  const extension = match[1].toLowerCase();
  if (extension === "jpg" || extension === "jpeg") return "jpg";
  if (extension === "png") return "png";
  return "webp";
}

export function ProductImageUpload({
  initialUrl = "",
  idPrefix,
  language = "bn",
}: {
  initialUrl?: string;
  idPrefix: string;
  language?: AdminProductsLanguage;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mediaFiles, setMediaFiles] = useState<MediaFile[]>([]);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const [mediaWarning, setMediaWarning] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<MediaTypeFilter>("all");
  const inputRef = useRef<HTMLInputElement>(null);
  const bn = language === "bn";

  const filteredFiles = useMemo(() => {
    const query = search.trim().toLowerCase();
    return mediaFiles.filter((file) => {
      if (!isSupportedImage(file)) return false;
      const matchesSearch = !query || file.name.toLowerCase().includes(query);
      const type = getMediaType(file.name, file.metadata?.mimetype);
      return matchesSearch && (typeFilter === "all" || type === typeFilter);
    });
  }, [mediaFiles, search, typeFilter]);

  async function loadMedia() {
    setMediaLoading(true);
    setMediaError("");
    setMediaWarning("");
    try {
      const supabase = createSupabaseBrowserClient();
      const filesByName = new Map<string, MediaFile>();
      let offset = 0;
      let reachedSafetyLimit = false;

      for (let page = 0; page < MEDIA_MAX_PAGES; page += 1) {
        const { data, error: listError } = await supabase.storage
          .from("product-images")
          .list("catalog", {
            limit: MEDIA_PAGE_SIZE,
            offset,
            sortBy: { column: "created_at", order: "desc" },
          });
        if (listError) throw listError;

        const batch = (data ?? []) as MediaFile[];
        for (const file of batch) {
          if (isSupportedImage(file)) filesByName.set(file.name, file);
        }

        if (batch.length < MEDIA_PAGE_SIZE) break;
        offset += batch.length;
        if (page === MEDIA_MAX_PAGES - 1) reachedSafetyLimit = true;
      }

      setMediaFiles([...filesByName.values()]);
      if (reachedSafetyLimit) {
        setMediaWarning(
          bn
            ? "নিরাপত্তার সীমায় সর্বশেষ ২,০০০টি ফাইল পর্যন্ত দেখানো হয়েছে। আরও পুরোনো ছবি খুঁজতে Media Library ব্যবহার করুন।"
            : "For safety, only the latest 2,000 files are shown. Use Media Library to find older images.",
        );
      }
    } catch {
      setMediaFiles([]);
      setMediaWarning("");
      setMediaError(
        bn
          ? "Media Library-এর সব পৃষ্ঠা লোড করা যায়নি। সংযোগ ও media permission যাচাই করে আবার চেষ্টা করুন।"
          : "Could not load every Media Library page. Check your connection and media permission, then try again.",
      );
    } finally {
      setMediaLoading(false);
    }
  }

  function openPicker() {
    setPickerOpen(true);
    setSearch("");
    setTypeFilter("all");
    void loadMedia();
  }

  useEffect(() => {
    if (!pickerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickerOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [pickerOpen]);

  async function upload(file?: File) {
    if (!file) return;
    if (![ "image/jpeg", "image/png", "image/webp" ].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError(bn ? "JPG, PNG বা WebP ছবি দিন (সর্বোচ্চ ৫ MB)।" : "Choose a JPG, PNG, or WebP image (maximum 5 MB).");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const supabase = createSupabaseBrowserClient();
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `catalog/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("product-images").upload(path, file, { cacheControl: "31536000", upsert: false, contentType: file.type });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from("product-images").getPublicUrl(path);
      setUrl(data.publicUrl);
    } catch {
      setError(bn ? "ছবি আপলোড করা যায়নি। ফাইল ও সংযোগ যাচাই করে আবার চেষ্টা করুন।" : "Image upload failed. Check the file and connection, then try again.");
    } finally {
      setBusy(false);
    }
  }

  function selectMedia(file: MediaFile) {
    const supabase = createSupabaseBrowserClient();
    const { data } = supabase.storage.from("product-images").getPublicUrl(`catalog/${file.name}`);
    setUrl(data.publicUrl);
    setPickerOpen(false);
    setError("");
  }

  return (
    <div className="grid gap-3">
      <label htmlFor={`${idPrefix}-image-file`} className="block text-sm font-semibold text-slate-700">
        {bn ? "কভার / প্রোডাক্ট ছবি" : "Cover / Product Image"}
      </label>
      <div className="flex flex-wrap items-center gap-3">
        {url ? (
          <Image src={url} alt={bn ? "প্রোডাক্ট কভারের প্রিভিউ" : "Product cover preview"} width={80} height={96} unoptimized referrerPolicy="no-referrer" className="h-24 w-20 rounded-lg border border-slate-200 object-cover" />
        ) : (
          <div className="flex h-24 w-20 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-500">{bn ? "ছবি নেই" : "No image"}</div>
        )}
        <div className="min-w-0 flex-1">
          <input ref={inputRef} id={`${idPrefix}-image-file`} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:font-semibold file:text-emerald-800" />
          <p className="mt-1 text-xs text-slate-500">{busy ? (bn ? "ছবি আপলোড হচ্ছে…" : "Uploading image…") : (bn ? "JPG, PNG বা WebP · সর্বোচ্চ ৫ MB" : "JPG, PNG or WebP · Maximum 5 MB")}</p>
          {error && <p role="alert" className="mt-1 text-xs text-rose-700">{error}</p>}
        </div>
      </div>

      <button
        type="button"
        onClick={openPicker}
        className="min-h-10 w-fit rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-100"
      >
        Select from Media Library
      </button>

      <label htmlFor={`${idPrefix}-image-url`} className="text-xs font-semibold text-slate-600">{bn ? "অথবা HTTPS Image URL দিন" : "Or enter an HTTPS image URL"}</label>
      <input id={`${idPrefix}-image-url`} name="imageUrl" type="url" inputMode="url" maxLength={2048} value={url} onChange={(e) => setUrl(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5" />

      {pickerOpen && (
        <div
          className="fixed inset-0 z-[150] flex min-w-0 items-center justify-center overflow-y-auto bg-slate-950/60 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPickerOpen(false);
          }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby={`${idPrefix}-media-title`} className="flex max-h-[88dvh] w-full min-w-0 max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
              <div>
                <h2 id={`${idPrefix}-media-title`} className="text-base font-bold text-slate-900">Select from Media Library</h2>
                <p className="mt-0.5 text-xs text-slate-500">product-images / catalog</p>
              </div>
              <button type="button" onClick={() => setPickerOpen(false)} className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700">{bn ? "বন্ধ করুন" : "Close"}</button>
            </header>

            <div className="grid min-w-0 gap-3 border-b border-slate-100 p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={bn ? "ফাইলের নাম দিয়ে খুঁজুন…" : "Search file names…"}
                aria-label={bn ? "মিডিয়া ফাইল খুঁজুন" : "Search media files"}
                className="min-h-10 w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm"
              />
              <div className="flex min-w-0 flex-wrap gap-2" aria-label="Filter by image type">
                {(["all", "jpg", "png", "webp"] as const).map((filter) => (
                  <button key={filter} type="button" onClick={() => setTypeFilter(filter)} aria-pressed={typeFilter === filter} className={`min-h-10 rounded-lg border px-3 text-xs font-semibold ${typeFilter === filter ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 bg-white text-slate-700"}`}>
                    {filter === "all" ? (bn ? "সব" : "All") : filter.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4">
              {mediaLoading ? (
                <p role="status" className="py-10 text-center text-sm text-slate-500">{bn ? "ছবি লোড হচ্ছে…" : "Loading images…"}</p>
              ) : mediaError ? (
                <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{mediaError}</p>
              ) : filteredFiles.length > 0 ? (
                <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {filteredFiles.map((file) => {
                    const supabase = createSupabaseBrowserClient();
                    const { data } = supabase.storage.from("product-images").getPublicUrl(`catalog/${file.name}`);
                    return (
                      <button key={file.name} type="button" onClick={() => selectMedia(file)} className="group overflow-hidden rounded-xl border border-slate-200 text-left transition hover:border-emerald-500 hover:ring-2 hover:ring-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600">
                        <Image src={data.publicUrl} alt={file.name} width={320} height={320} unoptimized referrerPolicy="no-referrer" className="aspect-square w-full bg-slate-50 object-contain" />
                        <span className="block truncate px-2 py-2 text-xs font-semibold text-slate-700" title={file.name}>{file.name}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                  {bn ? "কোনো ছবি পাওয়া যায়নি। অন্য নামে খুঁজুন বা Media Library-তে ছবি আপলোড করুন।" : "No images found. Try another search or upload an image in Media Library."}
                </p>
              )}
              {!mediaLoading && mediaWarning && (
                <p role="status" className="mt-3 text-center text-xs text-amber-700">{mediaWarning}</p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
