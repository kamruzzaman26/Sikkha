"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  extractRokomariBookIdFromFilename,
  extractRokomariBookIdFromUrl,
  mediaFilenameMatchesSlug,
  productHasCover,
  sanitizeMediaFilename,
  uniqueMediaFilename,
  validateQuickAssignMappings,
  validateUniqueMediaAssignments,
} from "@/lib/media-library.mjs";
import {
  uploadWithProgress,
  UploadRequestError,
} from "@/lib/signed-media-upload.mjs";
import {
  applyMediaImageAssignments,
  copyMediaToMissingBook,
  deleteMediaFile,
  inspectMediaFileUsage,
  loadMediaProducts,
  prepareMissingBookWebpUpload,
  setMissingBookWebpCover,
  type MediaAssignment,
  type MediaProduct,
} from "@/app/admin/media/actions";

type Media = {
  name: string;
  id?: string;
  created_at?: string;
  metadata?: { mimetype?: string | null; size?: number } | null;
};
type Tab = "library" | "matches" | "missing";
type MatchRow = { file: Media; product: MediaProduct; covered: boolean };
type UploadItem = {
  id: string;
  name: string;
  status: "pending" | "uploading" | "success" | "error";
  progress: number;
  error?: string;
  note?: string;
};
type MediaReferences = Awaited<ReturnType<typeof inspectMediaFileUsage>>;
type DeleteDialog =
  | { file: Media; references: null; status: "checking" }
  | { file: Media; references: MediaReferences; status: "ready" | "deleting" }
  | {
      file: Media;
      references: MediaReferences | null;
      status: "error";
      error: string;
    };

const MEDIA_PAGE_SIZE = 200;
const MEDIA_MAX_PAGES = 10;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const supportedMimeTypes = ["image/jpeg", "image/png", "image/webp"];

function getSupportedMimeType(file: File): string | null {
  if (file.type) return supportedMimeTypes.includes(file.type) ? file.type : null;
  const extension = file.name.match(/\.(jpe?g|png|webp)$/i)?.[1]?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  return null;
}

function isImageFile(file: Media): boolean {
  if (!file.name || file.name.startsWith(".") || file.name.endsWith("/")) return false;
  const mimetype = file.metadata?.mimetype;
  if (mimetype !== null && mimetype !== undefined) {
    return supportedMimeTypes.includes(mimetype);
  }
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

function imageExtension(mimeType: string): "jpg" | "png" | "webp" {
  return mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
}

function messageFromError(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function compressAsWebp(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const width = Math.min(bitmap.width, 600);
    const height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("এই ব্রাউজারে ছবি কম্প্রেস করা যাচ্ছে না।");
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.82),
    );
    if (!blob || blob.type !== "image/webp") {
      throw new Error("এই ব্রাউজারে WebP কম্প্রেশন সমর্থিত নয়।");
    }
    return blob;
  } finally {
    bitmap.close();
  }
}

function getPublicUrl(fileName: string): string {
  const supabase = createSupabaseBrowserClient();
  return supabase.storage
    .from("product-images")
    .getPublicUrl(`catalog/${fileName}`).data.publicUrl;
}

export function AdminMediaLibrary({
  initialFiles,
  initialTruncated = false,
  canManageProducts,
}: {
  initialFiles: Media[];
  initialTruncated?: boolean;
  canManageProducts: boolean;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [files, setFiles] = useState(initialFiles);
  const [tab, setTab] = useState<Tab>("library");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [libraryWarning, setLibraryWarning] = useState(
    initialTruncated ? "নিরাপত্তার সীমায় সর্বশেষ ২,০০০টি ছবি দেখানো হয়েছে।" : "",
  );
  const [products, setProducts] = useState<MediaProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(canManageProducts);
  const [productsError, setProductsError] = useState(
    canManageProducts ? "" : "প্রোডাক্ট পরিবর্তনের অনুমতি নেই (manage_products প্রয়োজন)।",
  );
  const [useSlugNames, setUseSlugNames] = useState(true);
  const [compressImages, setCompressImages] = useState(false);
  const [compressMissingImage, setCompressMissingImage] = useState(false);
  const [missingUploadProgress, setMissingUploadProgress] = useState<number | null>(null);
  const [uploadItems, setUploadItems] = useState<UploadItem[]>([]);
  const [selectedMatches, setSelectedMatches] = useState<Record<string, boolean>>({});
  const [quickTargets, setQuickTargets] = useState<Record<string, string>>({});
  const [quickSearch, setQuickSearch] = useState<Record<string, string>>({});
  const [missingSearch, setMissingSearch] = useState("");
  const [gallerySearch, setGallerySearch] = useState("");
  const [pendingBook, setPendingBook] = useState<MediaProduct | null>(null);
  const [pendingImage, setPendingImage] = useState<Media | null>(null);
  const [deleteDialog, setDeleteDialog] = useState<DeleteDialog | null>(null);
  const deleteRequestId = useRef(0);

  async function reload() {
    setLibraryWarning("");
    try {
      const filesByName = new Map<string, Media>();
      for (let page = 0; page < MEDIA_MAX_PAGES; page += 1) {
        const { data, error } = await supabase.storage
          .from("product-images")
          .list("catalog", {
            limit: MEDIA_PAGE_SIZE,
            offset: page * MEDIA_PAGE_SIZE,
            sortBy: { column: "created_at", order: "desc" },
          });
        if (error) throw error;
        const batch = (data ?? []) as Media[];
        for (const file of batch) {
          if (isImageFile(file)) filesByName.set(file.name, file);
        }
        if (batch.length < MEDIA_PAGE_SIZE) break;
        if (page === MEDIA_MAX_PAGES - 1) {
          setLibraryWarning("নিরাপত্তার সীমায় সর্বশেষ ২,০০০টি ছবি দেখানো হয়েছে।");
        }
      }
      setFiles([...filesByName.values()]);
    } catch {
      setMessage("Media Library লোড করা যায়নি। সংযোগ ও media permission যাচাই করে আবার চেষ্টা করুন।");
    }
  }

  async function refreshProducts() {
    if (!canManageProducts) {
      setProducts([]);
      setProductsLoading(false);
      setProductsError("প্রোডাক্ট পরিবর্তনের অনুমতি নেই (manage_products প্রয়োজন)।");
      return;
    }
    setProductsLoading(true);
    setProductsError("");
    try {
      setProducts(await loadMediaProducts());
    } catch (error) {
      setProductsError(
        messageFromError(error, "পণ্যের তালিকা লোড করা যায়নি। manage_products permission যাচাই করুন।"),
      );
    } finally {
      setProductsLoading(false);
    }
  }

  useEffect(() => {
    if (!canManageProducts) return;
    let active = true;
    loadMediaProducts()
      .then((loadedProducts) => {
        if (active) setProducts(loadedProducts);
      })
      .catch((error: unknown) => {
        if (active) {
          setProductsError(
            messageFromError(error, "পণ্যের তালিকা লোড করা যায়নি। manage_products permission যাচাই করুন।"),
          );
        }
      })
      .finally(() => {
        if (active) setProductsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canManageProducts]);

  async function uploadFiles(selectedFiles: File[]) {
    if (busy || selectedFiles.length === 0) return;
    setBusy(true);
    setMessage("");
    const uploadQueue = selectedFiles.map((file, index) => ({
      id: `${index}-${file.name}`,
      name: file.name,
      status: "pending" as const,
      progress: 0,
    }));
    setUploadItems(uploadQueue);
    const existingNames = files.map(({ name }) => name);

    for (let index = 0; index < selectedFiles.length; index += 1) {
      const file = selectedFiles[index];
      const itemId = uploadQueue[index].id;
      const updateItem = (update: Partial<UploadItem>) => {
        setUploadItems((current) =>
          current.map((item) => (item.id === itemId ? { ...item, ...update } : item)),
        );
      };
      const mimeType = getSupportedMimeType(file);
      if (!mimeType || file.size > MAX_FILE_SIZE) {
        updateItem({
          status: "error",
          error: "JPG, PNG বা WebP ছবি দিন; সর্বোচ্চ ৫ MB।",
        });
        continue;
      }

      updateItem({ status: "uploading" });
      try {
        let blob: Blob = file;
        let contentType = mimeType;
        let extension = imageExtension(mimeType);
        let compressionNote: string | undefined;
        if (compressImages) {
          try {
            const compressed = await compressAsWebp(file);
            if (compressed.size > MAX_FILE_SIZE) {
              throw new Error("Compressed image exceeds the 5 MB limit.");
            }
            blob = compressed;
            contentType = "image/webp";
            extension = "webp";
          } catch {
            blob = file;
            extension = imageExtension(mimeType);
            compressionNote = "WebP compression failed; uploaded original format.";
          }
        }
        if (blob.size > MAX_FILE_SIZE) {
          throw new Error("প্রস্তুত ছবিটির আকার ৫ MB-এর বেশি।");
        }
        const baseName = useSlugNames ? sanitizeMediaFilename(file.name) : crypto.randomUUID();
        let candidate = uniqueMediaFilename(baseName, extension, existingNames);
        let uploaded = false;
        for (let attempt = 0; attempt < 20; attempt += 1) {
          const path = `catalog/${candidate}`;
          const { data, error } = await supabase.storage
            .from("product-images")
            .createSignedUploadUrl(path, { upsert: false });
          if (error) {
            const statusCode = "statusCode" in error ? String(error.statusCode) : "";
            const duplicate = statusCode === "409" || statusCode === "Duplicate";
            if (!duplicate) throw error;
          } else {
            try {
              await uploadWithProgress(data.signedUrl, blob, contentType, (progress) =>
                updateItem({ progress }),
              );
              uploaded = true;
              existingNames.push(candidate);
              updateItem({ status: "success", progress: 100, note: compressionNote });
              break;
            } catch (uploadError) {
              if (!(uploadError instanceof UploadRequestError) || uploadError.status !== 409) {
                throw uploadError;
              }
            }
          }
          existingNames.push(candidate);
          candidate = useSlugNames
            ? uniqueMediaFilename(baseName, extension, existingNames)
            : `${crypto.randomUUID()}.${extension}`;
        }
        if (!uploaded) throw new Error("একটি খালি filename পাওয়া যায়নি; আবার চেষ্টা করুন।");
      } catch (error) {
        updateItem({
          status: "error",
          error: messageFromError(error, "এই ফাইলটি আপলোড করা যায়নি।"),
        });
      }
    }
    setBusy(false);
    await reload();
  }

  const slugMatches: MatchRow[] = [];
  const idMatches: MatchRow[] = [];
  const unmatchedFiles: Media[] = [];
  for (const file of files) {
    const slugProduct = products.find((product) =>
      mediaFilenameMatchesSlug(file.name, product.slug),
    );
    if (slugProduct) {
      slugMatches.push({ file, product: slugProduct, covered: productHasCover(slugProduct) });
      continue;
    }
    const fileId = extractRokomariBookIdFromFilename(file.name);
    const matchingProducts = fileId
      ? products.filter(
          (product) =>
            product.product_type === "book" &&
            product.affiliate_url &&
            extractRokomariBookIdFromUrl(product.affiliate_url) === fileId,
        )
      : [];
    if (matchingProducts.length === 1) {
      const product = matchingProducts[0];
      idMatches.push({ file, product, covered: productHasCover(product) });
    } else {
      unmatchedFiles.push(file);
    }
  }

  const missingBooks = products
    .filter((product) => product.product_type === "book" && !productHasCover(product))
    .filter((product) => {
      const query = missingSearch.trim().toLowerCase();
      return !query || `${product.title} ${product.slug}`.toLowerCase().includes(query);
    });
  const quickBooks = products.filter(
    (product) => product.product_type === "book" && !productHasCover(product),
  );
  const assignments: MediaAssignment[] = [
    ...slugMatches
      .filter(({ file, covered }) => selectedMatches[file.name] ?? !covered)
      .map(({ file, product, covered }) => ({
        productId: product.id,
        fileName: file.name,
        matchType: "slug" as const,
        replaceExisting: covered,
      })),
    ...idMatches
      .filter(({ file }) => selectedMatches[file.name] === true)
      .map(({ file, product, covered }) => ({
        productId: product.id,
        fileName: file.name,
        matchType: "id" as const,
        replaceExisting: covered,
      })),
    ...unmatchedFiles.flatMap((file) => {
      const targetSlug = quickTargets[file.name];
      const product = quickBooks.find((candidate) => candidate.slug === targetSlug);
      return product ? [{
        productId: product.id,
        fileName: file.name,
        matchType: "quick" as const,
        replaceExisting: false,
      }] : [];
    }),
  ];
  const assignmentValidation = validateUniqueMediaAssignments(assignments);
  const quickValidation = validateQuickAssignMappings(
    assignments.filter(({ matchType }) => matchType === "quick"),
    products,
  );

  async function confirmAssignments() {
    if (busy || assignments.length === 0) return;
    if (!assignmentValidation.valid) {
      setMessage(
        assignmentValidation.reason === "duplicate-file"
          ? "একই ছবি একাধিক বইয়ের জন্য নির্বাচিত হয়েছে। প্রতিটি ছবির জন্য একটিই বই বাছুন।"
          : assignmentValidation.reason === "duplicate-product"
            ? "একই বইয়ের জন্য একাধিক ছবি নির্বাচিত হয়েছে। প্রতিটি বইয়ের জন্য একটি ছবি বাছুন।"
            : "নির্বাচিত অ্যাসাইনমেন্ট যাচাই করা যায়নি।",
      );
      return;
    }
    setBusy(true);
    setMessage("");
    let updatedAny = false;
    try {
      const results: Awaited<ReturnType<typeof applyMediaImageAssignments>> = [];
      for (let offset = 0; offset < assignments.length; offset += 500) {
        const batchResults = await applyMediaImageAssignments(assignments.slice(offset, offset + 500));
        results.push(...batchResults);
        updatedAny ||= batchResults.some(({ status }) => status === "updated");
      }
      const updated = results.filter(({ status }) => status === "updated").length;
      const skipped = results.filter(({ status }) => status === "skipped").length;
      const failed = results.filter(({ status }) => status === "error").length;
      setMessage(`আপডেট ${updated}টি · বাদ ${skipped}টি · ব্যর্থ ${failed}টি`);
      setSelectedMatches({});
      setQuickTargets({});
      await refreshProducts();
    } catch (error) {
      setMessage(messageFromError(error, "কভার আপডেট করা যায়নি। আবার যাচাই করে Confirm করুন।"));
      if (updatedAny) await refreshProducts();
    } finally {
      setBusy(false);
    }
  }

  async function openDeleteDialog(file: Media) {
    const requestId = ++deleteRequestId.current;
    setBusy(true);
    setMessage("");
    setDeleteDialog({ file, references: null, status: "checking" });
    try {
      const references = await inspectMediaFileUsage(file.name);
      if (requestId === deleteRequestId.current) {
        setDeleteDialog({ file, references, status: "ready" });
      }
    } catch (error) {
      if (requestId === deleteRequestId.current) {
        setDeleteDialog({
          file,
          references: null,
          status: "error",
          error: messageFromError(error, "ছবিটির ব্যবহার যাচাই করা যায়নি।"),
        });
      }
    } finally {
      if (requestId === deleteRequestId.current) setBusy(false);
    }
  }

  function closeDeleteDialog() {
    deleteRequestId.current += 1;
    setDeleteDialog(null);
    setBusy(false);
  }

  async function confirmDelete() {
    if (!deleteDialog || deleteDialog.status !== "ready" || busy) return;
    const activeDialog = deleteDialog;
    const references = activeDialog.references;
    const requestId = deleteRequestId.current;
    setBusy(true);
    setMessage("");
    setDeleteDialog({
      file: activeDialog.file,
      references,
      status: "deleting",
    });
    try {
      await deleteMediaFile(
        activeDialog.file.name,
        true,
        references.map(({ id }) => id),
      );
      if (requestId !== deleteRequestId.current) return;
      setFiles((current) =>
        current.filter(({ name }) => name !== activeDialog.file.name),
      );
      setDeleteDialog(null);
      setMessage("ছবিটি মুছে ফেলা হয়েছে।");
    } catch (error) {
      const errorMessage = messageFromError(error, "ছবিটি মুছে ফেলা যায়নি।");
      if (requestId === deleteRequestId.current) {
        setDeleteDialog({
          file: activeDialog.file,
          references,
          status: "error",
          error: errorMessage,
        });
      }
    } finally {
      if (requestId === deleteRequestId.current) setBusy(false);
    }
  }

  async function confirmMissingCover() {
    if (!pendingBook || !pendingImage || busy) return;
    setBusy(true);
    setMessage("");
    setGallerySearch("");
    try {
      if (compressMissingImage) {
        const response = await fetch(getPublicUrl(pendingImage.name));
        if (!response.ok) throw new Error("গ্যালারির ছবিটি ডাউনলোড করা যায়নি।");
        const sourceBlob = await response.blob();
        if (sourceBlob.size > MAX_FILE_SIZE) {
          throw new Error("মূল ছবিটির আকার ৫ MB-এর বেশি; নিরাপদে কপি করা যাবে না।");
        }
        const sourceFile = new File([sourceBlob], pendingImage.name, { type: sourceBlob.type });
        let webp: Blob | null = null;
        try {
          const compressed = await compressAsWebp(sourceFile);
          if (compressed.size > MAX_FILE_SIZE) throw new Error("Compressed image exceeds the 5 MB limit.");
          webp = compressed;
        } catch {
          webp = null;
        }
        if (webp) {
          const upload = await prepareMissingBookWebpUpload(pendingBook.id);
          await uploadWithProgress(upload.signedUrl, webp, "image/webp", setMissingUploadProgress);
          await setMissingBookWebpCover(pendingBook.id, upload.fileName);
        } else {
          await copyMediaToMissingBook(pendingBook.id, pendingImage.name);
          setMessage("WebP compression failed; original format uploaded and assigned.");
        }
      } else {
        await copyMediaToMissingBook(pendingBook.id, pendingImage.name);
      }
      setPendingBook(null);
      setPendingImage(null);
      setMissingUploadProgress(null);
      setMessage((current) =>
        current.startsWith("WebP compression failed")
          ? current
          : `${pendingBook.title} বইয়ের কভার আপলোড ও সেট হয়েছে।`,
      );
      await refreshProducts();
      await reload();
    } catch (error) {
      setMessage(messageFromError(error, "কভার আপলোড করা যায়নি।"));
    } finally {
      setMissingUploadProgress(null);
      setBusy(false);
    }
  }

  function mediaCard(file: Media) {
    const publicUrl = supabase.storage
      .from("product-images")
      .getPublicUrl(`catalog/${file.name}`).data.publicUrl;
    return (
      <article key={file.name} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <Image
          src={publicUrl}
          alt={file.name}
          width={400}
          height={400}
          unoptimized
          className="aspect-square w-full bg-slate-50 object-contain"
        />
        <div className="min-w-0 p-3">
          <p className="break-all text-sm font-semibold leading-5 text-slate-800" title={file.name}>{file.name}</p>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(publicUrl).then(() => setMessage("URL কপি হয়েছে।"))}
            className="mt-2 min-h-11 w-full rounded-lg border border-slate-200 px-2 text-sm font-bold text-brand-800"
          >
            URL কপি
          </button>
          {canManageProducts ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void openDeleteDialog(file)}
              className="mt-2 min-h-11 w-full rounded-lg border border-rose-200 px-2 text-sm font-bold text-rose-700 disabled:opacity-50"
            >
              {deleteDialog?.file.name === file.name &&
              deleteDialog.status === "checking"
                ? "যাচাই হচ্ছে..."
                : "Delete"}
            </button>
          ) : (
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Delete-এর reference যাচাইয়ে manage_products প্রয়োজন।
            </p>
          )}
        </div>
      </article>
    );
  }

  const tabButton = (value: Tab, label: string) => (
    <button
      key={value}
      type="button"
      role="tab"
      aria-selected={tab === value}
      onClick={() => setTab(value)}
      className={`min-h-11 rounded-xl px-3 text-sm font-bold sm:px-4 ${tab === value ? "bg-brand-700 text-white" : "border border-slate-200 bg-white text-slate-700"}`}
    >
      {label}
    </button>
  );

  return (
    <section className="mt-5 min-w-0">
      <nav role="tablist" aria-label="Media Library sections" className="flex min-w-0 flex-wrap gap-2">
        {tabButton("library", "মিডিয়া লাইব্রেরি")}
        {tabButton("matches", "Auto-Match by Slug")}
        {tabButton("missing", "কভারবিহীন বই")}
      </nav>

      {message && (
        <p role="status" className="mt-3 break-words rounded-xl bg-brand-50 p-3 text-sm text-brand-900">
          {message}
        </p>
      )}

      {tab === "library" && (
        <>
          <div className="mt-4 grid min-w-0 gap-4 rounded-2xl border bg-white p-4 sm:p-5">
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold">Bulk upload media</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                JPG, PNG, WebP · সর্বোচ্চ ৫ MB · product-images / catalog
              </p>
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm">
                <input type="checkbox" checked={useSlugNames} disabled={busy} onChange={(event) => setUseSlugNames(event.target.checked)} />
                <span>Sanitized filename ব্যবহার করুন (যেমন book-title.jpg)</span>
              </label>
              <label className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm">
                <input type="checkbox" checked={compressImages} disabled={busy} onChange={(event) => setCompressImages(event.target.checked)} />
                <span>WebP-তে কম্প্রেস ও সর্বোচ্চ ৬০০px করুন</span>
              </label>
            </div>
            <label className="inline-flex min-h-12 w-fit max-w-full cursor-pointer items-center justify-center rounded-xl bg-brand-700 px-5 text-sm font-bold text-white">
              {busy ? "কাজ চলছে…" : "একাধিক ছবি আপলোড"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={busy}
                className="sr-only"
                onChange={(event) => {
                  void uploadFiles(Array.from(event.currentTarget.files ?? []));
                  event.currentTarget.value = "";
                }}
              />
            </label>
            {uploadItems.length > 0 && (
              <div className="grid min-w-0 gap-2" aria-live="polite">
                {uploadItems.map((item) => (
                  <div key={item.id} className="min-w-0 rounded-lg border border-slate-200 p-3">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 break-all font-semibold">{item.name}</span>
                      <span className={item.status === "error" ? "text-rose-700" : item.status === "success" ? "text-emerald-700" : "text-slate-600"}>
                        {item.status === "pending" ? "অপেক্ষায়" : item.status === "uploading" ? `${item.progress}%` : item.status === "success" ? "সফল" : "ব্যর্থ"}
                      </span>
                    </div>
                    {item.status === "uploading" && (
                      <progress className="mt-2 h-2 w-full" max={100} value={item.progress} aria-label={`${item.name} upload progress`} />
                    )}
                    {item.error && <p className="mt-1 break-words text-sm text-rose-700">{item.error}</p>}
                    {item.note && <p className="mt-1 break-words text-xs text-amber-800">{item.note}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
          {libraryWarning && <p role="status" className="mt-3 text-sm text-amber-800">{libraryWarning}</p>}
          <div className="mt-4 grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            {files.map(mediaCard)}
          </div>
          {files.length === 0 && (
            <p className="mt-4 rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">
              এখনো কোনো মিডিয়া আপলোড করা হয়নি।
            </p>
          )}
        </>
      )}

      {tab === "matches" && (
        <section className="mt-4 min-w-0 rounded-2xl border bg-white p-4 sm:p-5">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold">Preview → Confirm</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">শুধু <code>product-images/catalog/</code>-এর ছবি; exact slug match, case-insensitive।</p>
            </div>
            <button
              type="button"
              disabled={busy || assignments.length === 0 || !quickValidation.valid || !assignmentValidation.valid}
              onClick={() => void confirmAssignments()}
              className="min-h-11 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              Confirm ({assignments.length})
            </button>
          </div>
          {!canManageProducts && (
            <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              প্রোডাক্ট পরিবর্তনের অনুমতি নেই (manage_products প্রয়োজন)। Media Library-তে ছবি আপলোড করতে পারবেন।
            </p>
          )}
          {canManageProducts && !assignmentValidation.valid && assignments.length > 0 && (
            <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              {assignmentValidation.reason === "duplicate-file"
                ? "একই ছবি একাধিক বইয়ের জন্য নির্বাচিত হয়েছে। প্রতিটি ছবির জন্য একটিই বই বাছুন।"
                : assignmentValidation.reason === "duplicate-product"
                  ? "একই বইয়ের জন্য একাধিক ছবি নির্বাচিত হয়েছে। প্রতিটি বইয়ের জন্য একটি ছবি বাছুন।"
                  : "নির্বাচিত অ্যাসাইনমেন্ট যাচাই করা যায়নি।"}
            </p>
          )}
          {canManageProducts && (
          <>
          {productsLoading && <p role="status" className="mt-4 text-sm text-slate-600">বই ও পণ্যের তালিকা লোড হচ্ছে…</p>}
          {productsError && <p role="alert" className="mt-4 break-words rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{productsError}</p>}
          {!productsLoading && !productsError && (
            <div className="mt-5 grid min-w-0 gap-6">
              <MatchGroup
                title="Matched (খালি কভার)"
                rows={slugMatches.filter(({ covered }) => !covered)}
                selectedMatches={selectedMatches}
                onSelect={(name, selected) => setSelectedMatches((current) => ({ ...current, [name]: selected }))}
              />
              <MatchGroup
                title="Already has cover"
                rows={slugMatches.filter(({ covered }) => covered)}
                selectedMatches={selectedMatches}
                onSelect={(name, selected) => setSelectedMatches((current) => ({ ...current, [name]: selected }))}
                covered
              />
              <MatchGroup
                title="ID Match (যাচাই করুন) · default unchecked"
                rows={idMatches}
                selectedMatches={selectedMatches}
                onSelect={(name, selected) => setSelectedMatches((current) => ({ ...current, [name]: selected }))}
                idMatch
              />
              <section className="min-w-0">
                <h3 className="text-base font-bold">Unmatched · Quick Assign</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">ছবি দেখে কভারবিহীন বই খুঁজুন; নির্বাচনগুলো একসাথে Confirm হবে।</p>
                {unmatchedFiles.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">কোনো unmatched ছবি নেই।</p>
                ) : (
                  <div className="mt-3 grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {unmatchedFiles.map((file) => {
                      const listId = `quick-books-${file.name.replace(/[^a-z0-9]/gi, "-")}`;
                      const query = (quickSearch[file.name] ?? "").toLowerCase();
                      const options = quickBooks.filter((book) =>
                        `${book.title} ${book.slug}`.toLowerCase().includes(query),
                      );
                      const targetSlug = quickTargets[file.name] ?? "";
                      return (
                        <article key={file.name} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 p-3">
                          <Image src={getPublicUrl(file.name)} alt={file.name} width={280} height={280} unoptimized className="aspect-square w-full bg-slate-50 object-contain" />
                          <p className="mt-2 break-all text-sm font-semibold">{file.name}</p>
                          <label className="mt-2 block text-sm font-semibold" htmlFor={`${listId}-input`}>কভারবিহীন বই খুঁজুন</label>
                          <input
                            id={`${listId}-input`}
                            type="search"
                            list={listId}
                            value={targetSlug}
                            onChange={(event) => {
                              setQuickTargets((current) => ({ ...current, [file.name]: event.target.value }));
                              setQuickSearch((current) => ({ ...current, [file.name]: event.target.value }));
                            }}
                            placeholder="বইয়ের নাম বা slug…"
                            className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm"
                          />
                          <datalist id={listId}>
                            {options.map((book) => (
                              <option key={book.id} value={book.slug}>{book.title}</option>
                            ))}
                          </datalist>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
              {assignments.length > 0 && (
                <div className="min-w-0 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <h3 className="text-sm font-extrabold">Confirm করার আগে Preview · {assignments.length}টি</h3>
                  <ul className="mt-2 grid min-w-0 gap-1 text-sm">
                    {assignments.map((entry) => {
                      const product = products.find(({ id }) => id === entry.productId);
                      return <li key={entry.fileName} className="break-words">{entry.fileName} → {product?.title ?? product?.slug}{entry.replaceExisting ? " (কভার বদলাবে)" : ""}</li>;
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
          </>
          )}
        </section>
      )}

      {tab === "missing" && (
        <section className="mt-4 min-w-0 rounded-2xl border bg-white p-4 sm:p-5">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold">কভারবিহীন বই</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">image_url এবং image_path দুটোই ফাঁকা এমন বই। ছবি দিলে catalog/ এ slug নামে কপি হবে।</p>
            </div>
            <input
              type="search"
              value={missingSearch}
              onChange={(event) => setMissingSearch(event.target.value)}
              placeholder="বই খুঁজুন…"
              aria-label="কভারবিহীন বই খুঁজুন"
              className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm sm:w-64"
            />
          </div>
          {!canManageProducts && (
            <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              প্রোডাক্ট পরিবর্তনের অনুমতি নেই (manage_products প্রয়োজন)। Media Library-তে ছবি আপলোড করতে পারবেন।
            </p>
          )}
          {canManageProducts && (
          <>
          {productsLoading && <p role="status" className="mt-4 text-sm text-slate-600">বইয়ের তালিকা লোড হচ্ছে…</p>}
          {productsError && <p role="alert" className="mt-4 break-words rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{productsError}</p>}
          {!productsLoading && !productsError && (
            <div className="mt-4 grid min-w-0 gap-2">
              {missingBooks.map((book) => (
                <article key={book.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                  <div className="min-w-0">
                    <h3 className="break-words text-base font-bold leading-6">{book.title}</h3>
                    <p className="break-all text-sm text-slate-600">{book.slug}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => { setPendingBook(book); setPendingImage(null); setMissingUploadProgress(null); }}
                    className="min-h-11 shrink-0 rounded-lg bg-brand-700 px-4 text-sm font-bold text-white disabled:opacity-50"
                  >
                    ছবি দিন
                  </button>
                </article>
              ))}
              {missingBooks.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">কভারবিহীন বই পাওয়া যায়নি।</p>}
            </div>
          )}
          </>
          )}
        </section>
      )}

      {pendingBook && (
        <div className="fixed inset-0 z-[160] flex min-w-0 items-center justify-center overflow-y-auto bg-slate-950/60 p-3 sm:p-6">
          <section role="dialog" aria-modal="true" aria-labelledby="missing-cover-title" className="flex max-h-[88dvh] w-full min-w-0 max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b p-4">
              <div className="min-w-0">
                <h2 id="missing-cover-title" className="break-words text-lg font-bold">ছবি দিন · {pendingBook.title}</h2>
                <p className="break-all text-sm text-slate-600">নতুন নাম: {sanitizeMediaFilename(pendingBook.slug)}-[suffix].ext</p>
              </div>
              <button type="button" onClick={() => { setPendingBook(null); setPendingImage(null); setMissingUploadProgress(null); }} className="min-h-11 rounded-lg border px-3 text-sm font-semibold">বন্ধ করুন</button>
            </header>
            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4">
              <input
                type="search"
                value={gallerySearch}
                onChange={(event) => setGallerySearch(event.target.value)}
                placeholder="গ্যালারির ছবি খুঁজুন…"
                aria-label="গ্যালারির ছবি খুঁজুন"
                className="mb-3 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm"
              />
              <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
                {files
                  .filter((file) => !gallerySearch || file.name.toLowerCase().includes(gallerySearch.toLowerCase()))
                  .map((file) => (
                    <button
                      key={file.name}
                      type="button"
                      aria-pressed={pendingImage?.name === file.name}
                      onClick={() => setPendingImage(file)}
                      className={`min-w-0 overflow-hidden rounded-xl border p-2 text-left ${pendingImage?.name === file.name ? "border-brand-700 ring-2 ring-brand-200" : "border-slate-200"}`}
                    >
                      <Image src={getPublicUrl(file.name)} alt={file.name} width={240} height={240} unoptimized className="aspect-square w-full bg-slate-50 object-contain" />
                      <span className="mt-1 block break-all text-sm font-semibold">{file.name}</span>
                    </button>
                  ))}
              </div>
              {pendingImage && (
                <div className="mt-4 flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <Image src={getPublicUrl(pendingImage.name)} alt={pendingImage.name} width={72} height={72} unoptimized className="h-16 w-16 shrink-0 rounded-lg bg-white object-contain" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm">Preview: <strong>{pendingImage.name}</strong> → <strong>{sanitizeMediaFilename(pendingBook.slug)}{compressMissingImage ? ".webp" : `.${pendingImage.name.split(".").pop()}`}</strong></p>
                    <label className="mt-2 flex min-h-11 items-center gap-2 text-sm font-semibold">
                      <input type="checkbox" checked={compressMissingImage} disabled={busy} onChange={(event) => setCompressMissingImage(event.target.checked)} />
                      WebP-তে কম্প্রেস ও সর্বোচ্চ ৬০০px resize করুন
                    </label>
                  </div>
                  <button type="button" disabled={busy} onClick={() => void confirmMissingCover()} className="min-h-11 w-full rounded-lg bg-brand-700 px-4 text-sm font-bold text-white disabled:opacity-50 sm:w-auto">Upload &amp; set cover</button>
                  {missingUploadProgress !== null && <progress className="h-2 w-full" max={100} value={missingUploadProgress} aria-label="Cover image upload progress" />}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {deleteDialog && (
        <div className="fixed inset-0 z-[170] flex min-w-0 items-center justify-center overflow-y-auto bg-slate-950/60 p-3 sm:p-6">
          <section role="dialog" aria-modal="true" aria-labelledby="delete-media-title" className="w-full min-w-0 max-w-lg rounded-2xl bg-white p-4 shadow-2xl sm:p-6">
            <h2 id="delete-media-title" className="break-words text-lg font-extrabold">ছবি মুছে ফেলার আগে যাচাই</h2>
            <p className="mt-2 break-all text-sm text-slate-700">{deleteDialog.file.name}</p>
            {(deleteDialog.status === "checking" ||
              deleteDialog.status === "deleting") && (
              <p role="status" className="mt-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 animate-spin text-brand-700"
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                {deleteDialog.status === "checking"
                  ? "পণ্যে ব্যবহৃত কি না যাচাই হচ্ছে..."
                  : "মুছে ফেলা হচ্ছে..."}
              </p>
            )}
            {deleteDialog.status === "error" && deleteDialog.error && (
              <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
                {deleteDialog.error}
              </p>
            )}
            {deleteDialog.status === "ready" &&
            deleteDialog.references.length > 0 ? (
              <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
                <p className="font-bold text-amber-950">সতর্কতা: এই ছবি {deleteDialog.references.length}টি পণ্যে ব্যবহৃত হচ্ছে।</p>
                <ul className="mt-2 grid max-h-40 gap-1 overflow-y-auto text-sm text-amber-950">
                  {deleteDialog.references.map((reference) => (
                    <li key={reference.id} className="break-words">{reference.title} · {reference.product_type} · {reference.slug}</li>
                  ))}
                </ul>
                <p className="mt-2 text-sm text-amber-950">Delete করলে বই/কোর্সের কভার ভেঙে যেতে পারে। আগে কভার বদলানোর পরামর্শ দেওয়া হচ্ছে।</p>
              </div>
            ) : deleteDialog.status === "ready" ? (
              <p className="mt-3 text-sm text-slate-700">কোনো পণ্যে ব্যবহারের তথ্য পাওয়া যায়নি। ছবিটি স্থায়ীভাবে মুছে যাবে।</p>
            ) : null}
            <div className="mt-5 flex min-w-0 flex-wrap justify-end gap-2">
              <button type="button" disabled={deleteDialog.status === "deleting"} onClick={closeDeleteDialog} className="min-h-11 rounded-lg border px-4 text-sm font-bold disabled:opacity-50">বাতিল</button>
              <button type="button" disabled={busy || deleteDialog.status !== "ready"} onClick={() => void confirmDelete()} className="min-h-11 rounded-lg bg-rose-700 px-4 text-sm font-bold text-white disabled:opacity-50">
                {deleteDialog.status === "ready" && deleteDialog.references.length > 0
                  ? "সতর্কতা বুঝে Delete"
                  : "Confirm Delete"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

function MatchGroup({
  title,
  rows,
  selectedMatches,
  onSelect,
  covered = false,
  idMatch = false,
}: {
  title: string;
  rows: MatchRow[];
  selectedMatches: Record<string, boolean>;
  onSelect: (fileName: string, selected: boolean) => void;
  covered?: boolean;
  idMatch?: boolean;
}) {
  return (
    <section className="min-w-0">
      <h3 className="text-base font-bold">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">কোনো ছবি নেই।</p>
      ) : (
        <div className="mt-3 grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map(({ file, product }) => {
            const checked = selectedMatches[file.name] ?? (!covered && !idMatch);
            const label = covered
              ? "বিদ্যমান কভার বদলান"
              : idMatch
                ? productHasCover(product) ? "কভার বদলান" : "ID match নির্বাচন"
                : "Confirm-এ অন্তর্ভুক্ত";
            return (
              <article key={file.name} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 p-3">
                <Image src={getPublicUrl(file.name)} alt={file.name} width={280} height={280} unoptimized className="aspect-square w-full bg-slate-50 object-contain" />
                <p className="mt-2 break-all text-sm font-semibold">{file.name}</p>
                <p className="mt-1 break-words text-sm text-slate-600">{product.title} · {product.slug}</p>
                <label className="mt-2 flex min-h-11 items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={checked} onChange={(event) => onSelect(file.name, event.target.checked)} />
                  {label}
                </label>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
