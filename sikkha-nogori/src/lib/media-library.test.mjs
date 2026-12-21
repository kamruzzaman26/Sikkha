import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canAssignCover,
  extractRokomariBookIdFromFilename,
  extractRokomariBookIdFromUrl,
  mediaFilenameMatchesSlug,
  productHasCover,
  sanitizeMediaFilename,
  uniqueMediaFilename,
  validateQuickAssignMappings,
  validateUniqueMediaAssignments,
} from "./media-library.mjs";

test("sanitizes filenames to lowercase ASCII slugs", () => {
  assert.equal(sanitizeMediaFilename("  My Book_cover (2026).JPG"), "my-book-cover-2026");
  assert.equal(sanitizeMediaFilename("বাংলা প্রচ্ছদ.png"), "image");
});

test("matches slugs exactly after removing supported extensions, case-insensitively", () => {
  assert.equal(mediaFilenameMatchesSlug("Book-Slug.JPEG", "book-slug"), true);
  assert.equal(mediaFilenameMatchesSlug("book-slug-old.jpg", "book-slug"), false);
  assert.equal(mediaFilenameMatchesSlug("book-slug.gif", "book-slug"), false);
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
