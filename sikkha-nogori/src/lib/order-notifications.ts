import "server-only";

import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { getSiteSettings } from "@/lib/site-settings";

export type OrderNotificationType =
  | "order_created"
  | "order_confirmed"
  | "order_shipped"
  | "order_delivered"
  | "payment_verified"
  | "payment_rejected";

type NotificationInput = {
  orderId: string;
  eventType: OrderNotificationType;
  customerEmail: string | null | undefined;
  orderNumber?: string;
  amount?: string | number;
  paymentMethod?: string;
  rejectionReason?: string;
};

const messages: Record<OrderNotificationType, { subject: string; heading: string; body: string }> = {
  order_created: { subject: "আপনার অর্ডার গ্রহণ করা হয়েছে", heading: "অর্ডার গ্রহণ করা হয়েছে", body: "আপনার অর্ডারটি সফলভাবে গ্রহণ করা হয়েছে। পরবর্তী আপডেট ইমেইলে জানানো হবে।" },
  order_confirmed: { subject: "আপনার অর্ডার নিশ্চিত হয়েছে", heading: "অর্ডার নিশ্চিত", body: "আপনার অর্ডারটি নিশ্চিত করা হয়েছে।" },
  order_shipped: { subject: "আপনার অর্ডার পাঠানো হয়েছে", heading: "অর্ডার পাঠানো হয়েছে", body: "আপনার অর্ডারটি ডেলিভারির জন্য পাঠানো হয়েছে।" },
  order_delivered: { subject: "আপনার অর্ডার পৌঁছে দেওয়া হয়েছে", heading: "অর্ডার ডেলিভারড", body: "সিস্টেমে আপনার অর্ডারটি ডেলিভারড হিসেবে চিহ্নিত হয়েছে।" },
  payment_verified: { subject: "আপনার পেমেন্ট যাচাই সম্পন্ন", heading: "পেমেন্ট যাচাই হয়েছে", body: "আপনার পেমেন্ট সফলভাবে যাচাই করা হয়েছে।" },
  payment_rejected: { subject: "আপনার পেমেন্ট যাচাই হয়নি", heading: "পেমেন্ট যাচাই হয়নি", body: "দুঃখিত, আপনার পেমেন্ট তথ্য গ্রহণ করা যায়নি। অনুগ্রহ করে অর্ডার পেজে কারণ ও পরবর্তী নির্দেশনা দেখুন।" },
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

/** Best-effort, durable at-most-once notification dispatch. Never throws into order mutations. */
export async function dispatchOrderEmail(input: NotificationInput): Promise<void> {
  const email = input.customerEmail?.trim();
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.ORDER_EMAIL_FROM?.trim();
  if (!email || !apiKey || !from) {
    console.warn("[order-notification] safely skipped: recipient or Resend configuration missing", {
      eventType: input.eventType,
      orderId: input.orderId,
      missing: [!email && "recipient", !apiKey && "RESEND_API_KEY", !from && "ORDER_EMAIL_FROM"].filter(Boolean),
    });
    return;
  }

  let admin: ReturnType<typeof createSupabaseServiceRoleClient>;
  try {
    admin = createSupabaseServiceRoleClient();
  } catch {
    console.warn("[order-notification] skipped: service-role client is not configured", { orderId: input.orderId, eventType: input.eventType });
    return;
  }

  const eventKey = `${input.orderId}:${input.eventType}`;
  try {
    const { data: claimed, error: claimError } = await admin
      .from("order_notification_events")
      .insert({ order_id: input.orderId, event_key: eventKey, event_type: input.eventType, channel: "email", status: "sending", attempts: 1 })
      .select("id")
      .maybeSingle();
    if (claimError?.code === "23505") return; // Already claimed: at-most-once delivery.
    if (claimError) throw claimError;
    if (!claimed) return; // Unique event_key means another invocation already claimed/sent it.

    const { general } = await getSiteSettings();
    const copy = messages[input.eventType];
    const siteName = general.siteName || "শিক্ষা নগরী";
    const contactLines = [general.contactEmail, general.contactPhone, general.address].filter(Boolean);
    const detail = input.orderNumber ? `অর্ডার নম্বর: ${input.orderNumber}` : `অর্ডার আইডি: ${input.orderId}`;
    const amount = input.amount !== undefined ? `<p>অর্ডারের পরিমাণ: ${escapeHtml(String(input.amount))} টাকা</p>` : "";
    const reason = input.rejectionReason ? `<p>কারণ: ${escapeHtml(input.rejectionReason)}</p>` : "";
    const html = `<div lang="bn" style="font-family:Arial,sans-serif;line-height:1.8"><h2>${escapeHtml(siteName)} — ${escapeHtml(copy.heading)}</h2><p>${escapeHtml(copy.body)}</p><p>${escapeHtml(detail)}</p>${amount}${reason}<hr/><p>${escapeHtml(siteName)}</p>${contactLines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}</div>`;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": eventKey },
      body: JSON.stringify({ from, to: [email], subject: copy.subject, html }),
      cache: "no-store",
    });
    const result = await response.json().catch(() => ({})) as { id?: string; message?: string };
    if (!response.ok) throw new Error(`Resend HTTP ${response.status}: ${result.message ?? "request failed"}`);
    const { error: updateError } = await admin.from("order_notification_events").update({ status: "sent", provider_message_id: result.id ?? null, sent_at: new Date().toISOString(), last_error: null }).eq("id", claimed.id);
    if (updateError) console.error("[order-notification] sent but ledger update failed", { orderId: input.orderId, eventType: input.eventType });
  } catch (error) {
    console.error("[order-notification] dispatch failed; order workflow remains unaffected", {
      orderId: input.orderId,
      eventType: input.eventType,
      error: error instanceof Error ? error.message.slice(0, 240) : "unknown error",
    });
    // A claimed event is intentionally not automatically resent: preserve at-most-once semantics.
    try {
      await admin.from("order_notification_events").update({ status: "failed", last_error: "Delivery failed; manual review required" }).eq("event_key", eventKey).eq("status", "sending");
    } catch { /* notification failures must never bubble into checkout/admin actions */ }
  }
}
