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

test("create a new active row only when no non-deleted link exists", () => {
  assert.deepEqual(planAffiliateLinkSync([{ id: "deleted", deleted_at: "2026-01-01" }]), { updateIds: [], createActive: true });
  assert.deepEqual(planAffiliateLinkSync([]), { updateIds: [], createActive: true });
});
