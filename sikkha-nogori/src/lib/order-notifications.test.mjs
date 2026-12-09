import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("order notifications use durable unique event claims and service role only", async () => {
  const migration = await readFile(new URL("../../../supabase/migrations/202612100001_order_notification_events.sql", import.meta.url), "utf8");
  const notificationModule = await readFile(new URL("./order-notifications.ts", import.meta.url), "utf8");
  assert.match(migration, /event_key text not null unique/);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all on public\.order_notification_events from public, anon, authenticated/i);
  assert.match(migration, /grant all on public\.order_notification_events to service_role/i);
  assert.match(notificationModule, /createSupabaseServiceRoleClient/);
  assert.match(module, /Idempotency-Key/);
  assert.match(module, /dispatch failed; order workflow remains unaffected/);
  assert.match(module, /getSiteSettings/);
  assert.match(module, /RESEND_API_KEY/);
  assert.match(module, /ORDER_EMAIL_FROM/);
});
