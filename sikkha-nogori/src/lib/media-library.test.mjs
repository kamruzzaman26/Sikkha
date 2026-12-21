import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  buildMediaReferenceFilter,
  canAssignCover,
  extractRokomariBookIdFromFilename,
  extractRokomariBookIdFromUrl,
  findMediaReferences,
  mediaFilenameMatchesSlug,
  productHasCover,
  sanitizeMediaFilename,
  uniqueMediaFilename,
  validateQuickAssignMappings,
  validateUniqueMediaAssignments,
} from "./media-library.mjs";
import {
  uploadWithProgress,
  UploadRequestError,
} from "./signed-media-upload.mjs";

class MockXMLHttpRequest {
  upload = {};
  headers = {};
  status = 200;
  responseText = "";

  constructor() {
    MockXMLHttpRequest.lastInstance = this;
  }

  open(method, url) {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name, value) {
    this.headers[name] = value;
  }

  send(body) {
    this.body = body;
    this.onload();
  }
}

async function withMockedXMLHttpRequest(run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "XMLHttpRequest");
  globalThis.XMLHttpRequest = MockXMLHttpRequest;
  try {
    await run();
  } finally {
    if (original) {
      Object.defineProperty(globalThis, "XMLHttpRequest", original);
    } else {
      delete globalThis.XMLHttpRequest;
    }
  }
}

test("sanitizes filenames to lowercase ASCII slugs", () => {
  assert.equal(sanitizeMediaFilename("  My Book_cover (2026).JPG"), "my-book-cover-2026");
  assert.equal(sanitizeMediaFilename("বাংলা প্রচ্ছদ.png"), "image");
});

test("matches slugs exactly after removing supported extensions, case-insensitively", () => {
  assert.equal(mediaFilenameMatchesSlug("Book-Slug.JPEG", "book-slug"), true);
  assert.equal(mediaFilenameMatchesSlug("book-slug-old.jpg", "book-slug"), false);
  assert.equal(mediaFilenameMatchesSlug("book-slug.gif", "book-slug"), false);
});

test("builds safe PostgREST reference filters for raw and encoded filenames", () => {
  const fileName = "special,(name)*%_test.jpg";
  assert.equal(
    buildMediaReferenceFilter(fileName),
    [
      'image_url.ilike."%special,(name)\\*\\%\\_test.jpg%"',
      'image_path.ilike."%special,(name)\\*\\%\\_test.jpg%"',
      'image_url.ilike."%special\\%2C(name)\\*\\%25\\_test.jpg%"',
      'image_path.ilike."%special\\%2C(name)\\*\\%25\\_test.jpg%"',
    ].join(","),
  );
  assert.equal(buildMediaReferenceFilter("../outside.jpg"), null);
  assert.equal(buildMediaReferenceFilter("back\\slash.jpg"), null);
  assert.equal(buildMediaReferenceFilter("invalid-\ud800.jpg"), null);
});

test("exact media reference matching accepts encoded URLs but rejects partial matches", () => {
  const fileName = "special,(name)*%_test.jpg";
  const encodedUrl =
    `https://storage.example.test/storage/v1/object/public/product-images/catalog/${encodeURIComponent(fileName)}`;
  const products = [
    { id: "raw", title: "Raw", slug: "raw", product_type: "book", image_path: `catalog/${fileName}` },
    { id: "encoded", title: "Encoded", slug: "encoded", product_type: "course", image_url: encodedUrl },
    { id: "partial", title: "Partial", slug: "partial", product_type: "book", image_url: `${encodedUrl}.backup` },
    { id: "other", title: "Other", slug: "other", product_type: "book", image_path: "catalog/other.jpg" },
  ];

  assert.deepEqual(
    findMediaReferences(products, fileName).map(({ id }) => id),
    ["raw", "encoded"],
  );
});

test("reference lookup targets image fields, paginates candidates, and keeps exact matching", () => {
  const source = readFileSync(
    new URL("../app/admin/media/actions.ts", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("async function findProductReferences");
  const end = source.indexOf("export async function loadMediaProducts", start);
  const lookup = source.slice(start, end);

  assert.match(lookup, /buildMediaReferenceFilter\(fileName\)/);
  assert.match(lookup, /if \(!filter\)[\s\S]*?loadProducts\(supabase\)/);
  assert.match(lookup, /\.or\(filter\)[\s\S]*?\.range\(offset, offset \+ 999\)/);
  assert.match(lookup, /findMediaReferences\(products, fileName\)/);
});

test("adds increasing collision suffixes without reusing an existing name", () => {
  assert.equal(
    uniqueMediaFilename("a book", "jpg", ["a-book.jpg", "a-book-2.jpg"]),
    "a-book-3.jpg",
  );
  assert.equal(uniqueMediaFilename("new-book", ".webp", []), "new-book.webp");
});

test("cover detection treats either image_url or image_path as an existing cover", () => {
  assert.equal(productHasCover({ image_url: null, image_path: null }), false);
  assert.equal(canAssignCover({ image_url: null, image_path: null }), true);
  assert.equal(productHasCover({ image_url: null, image_path: "catalog/legacy.jpg" }), true);
  assert.equal(canAssignCover({ image_url: "https://example.test/cover.jpg" }), false);
  assert.equal(canAssignCover({ image_url: "https://example.test/cover.jpg" }, true), true);
});

test("validates Quick Assign mappings against unique coverless book targets", () => {
  const products = [
    { id: "book-1", product_type: "book", image_url: null, image_path: null },
    { id: "book-2", product_type: "book", image_url: null, image_path: null },
    { id: "covered", product_type: "book", image_url: "cover.jpg", image_path: null },
    { id: "course", product_type: "course", image_url: null, image_path: null },
  ];

  assert.deepEqual(
    validateQuickAssignMappings([{ fileName: "IMG_001.jpg", productId: "book-1" }], products),
    { valid: true },
  );
  assert.equal(
    validateQuickAssignMappings(
      [
        { fileName: "one.jpg", productId: "book-1" },
        { fileName: "two.jpg", productId: "book-1" },
      ],
      products,
    ).reason,
    "duplicate-product",
  );
  assert.equal(
    validateQuickAssignMappings([{ fileName: "one.jpg", productId: "covered" }], products).reason,
    "product-already-covered",
  );
  assert.equal(
    validateQuickAssignMappings([{ fileName: "one.jpg", productId: "course" }], products).reason,
    "invalid-product",
  );
});

test("extracts only five-to-seven digit Rokomari book IDs", () => {
  assert.equal(extractRokomariBookIdFromFilename("cover-2026.jpg"), null);
  assert.equal(extractRokomariBookIdFromFilename("cover-12345-final.png"), "12345");
  assert.equal(extractRokomariBookIdFromFilename("cover-1234567.png"), "1234567");
  assert.equal(extractRokomariBookIdFromFilename("cover-12345678.png"), null);
  assert.equal(
    extractRokomariBookIdFromUrl("https://www.rokomari.com/book/123456/details"),
    "123456",
  );
  assert.equal(extractRokomariBookIdFromUrl("https://example.com/book/123456"), null);
});

test("validates duplicate files and products across assignment batches", () => {
  const assignments = Array.from({ length: 501 }, (_, index) => ({
    fileName: `cover-${index}.jpg`,
    productId: `book-${index}`,
  }));
  assert.deepEqual(validateUniqueMediaAssignments(assignments), { valid: true });

  assignments[500] = { fileName: "cover-0.jpg", productId: "book-500" };
  assert.equal(validateUniqueMediaAssignments(assignments).reason, "duplicate-file");

  assignments[500] = { fileName: "cover-500.jpg", productId: "book-0" };
  assert.equal(validateUniqueMediaAssignments(assignments).reason, "duplicate-product");
});

test("uploads the raw image with PUT, its actual content type, and upsert disabled", async () => {
  await withMockedXMLHttpRequest(async () => {
    for (const contentType of ["image/webp", "image/jpeg", "image/png"]) {
      const body = new Blob(["image data"], { type: contentType });
      let progress = 0;
      const requestPromise = uploadWithProgress(
        "https://storage.example.test/object/upload/sign/catalog/image?token=private-token",
        body,
        contentType,
        (value) => {
          progress = value;
        },
      );
      await requestPromise;

      const request = MockXMLHttpRequest.lastInstance;
      assert.equal(progress, 100);
      assert.equal(request.method, "PUT");
      assert.equal(request.headers["Content-Type"], contentType);
      assert.equal(request.headers["x-upsert"], "false");
      assert.equal(request.body, body);
      assert.equal(body.type, contentType);
    }
  });
});

test("reports HTTP status and safe JSON errors without exposing signed URL credentials", async () => {
  await withMockedXMLHttpRequest(async () => {
    const signedUrl =
      "https://storage.example.test/object/upload/sign/catalog/image?token=private-token";
    const originalSend = MockXMLHttpRequest.prototype.send;
    MockXMLHttpRequest.prototype.send = function send(body) {
      this.body = body;
      this.status = 403;
      this.responseText = JSON.stringify({
        message: `Upload denied; ${signedUrl}; token=private-token; key=private-key-value`,
      });
      this.onload();
    };

    try {
      await assert.rejects(
        uploadWithProgress(signedUrl, new Blob(["image"]), "image/jpeg", () => {}),
        (error) => {
          assert.ok(error instanceof UploadRequestError);
          assert.equal(error.status, 403);
          assert.match(error.message, /HTTP 403/);
          assert.match(error.message, /Upload denied/);
          assert.doesNotMatch(error.message, /private-token|private-key-value|storage\.example\.test/);
          return true;
        },
      );
    } finally {
      MockXMLHttpRequest.prototype.send = originalSend;
    }
  });
});

test("missing-cover WebP upload sends a MIME type rather than the filename", () => {
  const source = readFileSync(
    new URL("../components/admin-media-library.tsx", import.meta.url),
    "utf8",
  );

  assert.match(
    source,
    /uploadWithProgress\(upload\.signedUrl,\s*webp,\s*"image\/webp",\s*setMissingUploadProgress\)/,
  );
  assert.doesNotMatch(
    source,
    /uploadWithProgress\(upload\.signedUrl,\s*webp,\s*upload\.fileName,/,
  );
});

test("media deletion opens immediately, reports progress, and ignores stale inspections", () => {
  const source = readFileSync(
    new URL("../components/admin-media-library.tsx", import.meta.url),
    "utf8",
  );
  const openStart = source.indexOf("async function openDeleteDialog");
  const confirmStart = source.indexOf("async function confirmDelete", openStart);
  const openHandler = source.slice(openStart, confirmStart);
  const confirmHandler = source.slice(
    confirmStart,
    source.indexOf("async function confirmMissingCover", confirmStart),
  );

  assert.ok(openHandler.indexOf("setDeleteDialog({ file, references: null") < openHandler.indexOf("await inspectMediaFileUsage(file.name)"));
  assert.match(openHandler, /requestId === deleteRequestId\.current/);
  assert.match(source, /deleteRequestId\.current \+= 1/);
  assert.match(source, /"পণ্যে ব্যবহৃত কি না যাচাই হচ্ছে\.\.\."/);
  assert.match(source, /"যাচাই হচ্ছে\.\.\."/);
  assert.match(source, /"মুছে ফেলা হচ্ছে\.\.\."/);
  assert.match(source, /disabled=\{deleteDialog\.status === "deleting"\}/);
  assert.match(source, /disabled=\{busy \|\| deleteDialog\.status !== "ready"\}/);
  assert.match(confirmHandler, /setFiles\(\(current\) =>/);
  assert.doesNotMatch(confirmHandler, /await reload\(\)/);
});
