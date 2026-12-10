"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logActivity, requirePermission } from "@/lib/supabase/admin";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { dispatchOrderEmail, type OrderNotificationType } from "@/lib/order-notifications";

const orderStatuses = [
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
] as const;
const paymentDecisions = ["verified", "rejected"] as const;

function getFormValue(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

async function notifyOrderCustomer(orderId: string, eventType: OrderNotificationType, rejectionReason?: string) {
  try {
    const privileged = createSupabaseServiceRoleClient();
    const { data: order, error } = await privileged.from("orders").select("user_id,total_amount").eq("id", orderId).maybeSingle();
    if (error || !order) {
      console.warn("[order-notification] skipped: order lookup unavailable", { orderId, eventType });
      return;
    }
    const { data: userResult, error: userError } = await privileged.auth.admin.getUserById(order.user_id);
    if (userError) {
      console.warn("[order-notification] skipped: customer lookup unavailable", { orderId, eventType });
      return;
    }
    await dispatchOrderEmail({ orderId, eventType, customerEmail: userResult.user?.email, orderNumber: orderId.slice(0, 8).toUpperCase(), amount: order.total_amount, rejectionReason });
  } catch {
    console.warn("[order-notification] skipped: privileged lookup/config unavailable", { orderId, eventType });
  }
}

function finishAction(status: string): never {
  revalidatePath("/admin/orders");
  revalidatePath("/account/orders");
  redirect(`/admin/orders?status=${status}`);
}

function handleRpcError(
  error: { code?: string; message: string },
): never | undefined {
  if (error.code === "42501") {
    redirect("/admin/orders?status=forbidden");
  }
  if (error.code === "P0002") {
    redirect("/admin/orders?status=not-found");
  }
  if (error.code === "23514") {
    redirect("/admin/orders?status=invalid-transition");
  }

  throw new Error("Unable to update the order.", { cause: error });
}

export async function updateOrderStatus(formData: FormData) {
  const { supabase } = await requirePermission("manage_orders", "/admin/orders?status=forbidden");
  const orderId = getFormValue(formData, "orderId");
  const nextStatus = getFormValue(formData, "nextStatus");

  if (
    !isUuid(orderId) ||
    !orderStatuses.some((status) => status === nextStatus)
  ) {
    redirect("/admin/orders?status=invalid");
  }

  const { error } = await supabase.rpc("admin_update_order_status", {
    p_order_id: orderId,
    p_next_status: nextStatus,
  });
  if (error) {
    handleRpcError(error);
  }

  await logActivity(supabase, "order_status_changed", "order", orderId, {
    next_status: nextStatus,
  });
  const notificationByStatus: Partial<Record<(typeof orderStatuses)[number], OrderNotificationType>> = { confirmed: "order_confirmed", shipped: "order_shipped", delivered: "order_delivered" };
  const notificationType = notificationByStatus[nextStatus as (typeof orderStatuses)[number]];
  if (notificationType) await notifyOrderCustomer(orderId, notificationType);
  finishAction("order-updated");
}

export async function reviewOrderPayment(formData: FormData) {
  const { supabase } = await requirePermission("manage_orders", "/admin/orders?status=forbidden");
  const orderId = getFormValue(formData, "orderId");
  const decision = getFormValue(formData, "decision");
  const rejectionReason = getFormValue(formData, "rejectionReason");

  if (
    !isUuid(orderId) ||
    !paymentDecisions.some((value) => value === decision) ||
    rejectionReason.length > 500 ||
    (decision === "rejected" && !rejectionReason)
  ) {
    redirect("/admin/orders?status=invalid");
  }

  const { error } = await supabase.rpc("review_order_payment", {
    p_order_id: orderId,
    p_decision: decision,
    p_rejection_reason: rejectionReason || null,
  });
  if (error) {
    handleRpcError(error);
  }

  await logActivity(supabase, "payment_reviewed", "order", orderId, {
    decision,
  });
  await notifyOrderCustomer(orderId, decision === "verified" ? "payment_verified" : "payment_rejected", rejectionReason);
  finishAction(
    decision === "verified" ? "payment-verified" : "payment-rejected",
  );
}

export async function recordOrderRefund(formData: FormData) {
  const { supabase } = await requirePermission("manage_orders", "/admin/orders?status=forbidden");
  const orderId = getFormValue(formData, "orderId");
  const reason = getFormValue(formData, "reason");

  if (!isUuid(orderId) || reason.length < 3 || reason.length > 500) {
    redirect("/admin/orders?status=invalid");
  }

  const { error } = await supabase.rpc("admin_record_order_refund", {
    p_order_id: orderId,
    p_reason: reason,
  });
  if (error) {
    handleRpcError(error);
  }

  await logActivity(supabase, "order_refund_recorded", "order", orderId);
  finishAction("refund-recorded");
}
