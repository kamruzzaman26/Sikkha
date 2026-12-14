"use client";

import { useEffect, useRef, useState } from "react";

export function BookPreviewDialog({
  title,
  description,
  preview,
}: {
  title: string;
  description: string;
  preview?: {
    text: string;
    sourceName: string;
    sourceUrl: string;
    licenseNote: string;
    licenseUrl: string;
  };
}) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      closeButtonRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="mt-3 inline-flex min-h-11 items-center justify-center rounded-lg border border-emerald-700 bg-white px-4 py-2 text-sm font-bold text-emerald-800 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
      >
        একটু পড়ে দেখুন
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby="book-preview-title"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
        className="fixed inset-0 z-[60] m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-transparent p-3 text-slate-900 backdrop:bg-slate-950/60 sm:grid sm:place-items-center sm:p-6"
      >
        <section className="mx-auto flex min-h-full w-full max-w-2xl items-center justify-center sm:min-h-0">
          <div className="w-full rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
            <header className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-emerald-700">একটু পড়ে দেখুন</p>
                <h2 id="book-preview-title" className="mt-1 text-xl font-extrabold text-slate-950">
                  {title}
                </h2>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
              >
                বন্ধ করুন
              </button>
            </header>
            <div className="mt-5 max-h-[60dvh] overflow-y-auto rounded-xl bg-slate-50 p-4 sm:p-5">
              {preview ? (
                <>
                  <p className="whitespace-pre-line text-sm leading-8 text-slate-800 sm:text-base">
                    {preview.text}
                  </p>
                  <p className="mt-4 border-t border-slate-200 pt-3 text-xs leading-5 text-slate-500">
                    {preview.licenseNote}{" "}
                    <a
                      href={preview.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-emerald-800 underline"
                    >
                      উৎস: {preview.sourceName}
                    </a>
                    {" · "}
                    <a
                      href={preview.licenseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-emerald-800 underline"
                    >
                      লাইসেন্স
                    </a>
                  </p>
                </>
              ) : description.trim() ? (
                <>
                  <p className="whitespace-pre-line text-sm leading-7 text-slate-700 sm:text-base">
                    {description}
                  </p>
                  <p className="mt-4 border-t border-slate-200 pt-3 text-xs leading-5 text-slate-500">
                    এটি বইয়ের প্রকাশিত পরিচিতি; আসল নমুনা পৃষ্ঠা নয়।
                  </p>
                </>
              ) : (
                <p className="text-sm leading-7 text-slate-600">
                  এই বইয়ের নমুনা বা বিবরণ এখনো যোগ করা হয়নি।
                </p>
              )}
            </div>
          </div>
        </section>
      </dialog>
    </>
  );
}
