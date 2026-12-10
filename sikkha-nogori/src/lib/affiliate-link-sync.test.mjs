import test from "node:test";
import assert from "node:assert/strict";
import { planAffiliateLinkSync } from "./affiliate-link-sync.mjs";

test("sync includes non-deleted active and inactive rows without toggling status", () => {
  assert.deepEqual(planAffiliateLinkSync([
    { id: "active", is_active: true, deleted_at: null },
    { id: "inactive", is_active: false, deleted_at: null },
    { id: "soft-deleted", is_active: true, deleted_at: "2026-01-01" },
  ]), { updateIds: ["active", "inactive"], createActive: false });
});

test("do not create a replacement active link when only soft-deleted rows exist", () => {
  assert.deepEqual(planAffiliateLinkSync([{ id: "deleted", deleted_at: "2026-01-01" }]), { updateIds: [], createActive: false });
});

test("create a new active row only for a product with no affiliate rows", () => {
  assert.deepEqual(planAffiliateLinkSync([]), { updateIds: [], createActive: true });
});
