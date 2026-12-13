"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logActivity, requirePermission } from "@/lib/supabase/admin";

const BASE = "/admin/coupons";

function text(form: FormData, key: string) {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

// Dhaka is UTC+6 all year; datetime-local values carry no zone.
function dhakaDate(value: string): string | null | undefined {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  const d = new Date(`${value}:00+06:00`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export async function createCoupon(form: FormData) {
  const { supabase } = await requirePermission("manage_marketing", "/admin/dashboard");
  const code = text(form, "code").toUpperCase();
  const percent = Number(text(form, "percent"));
  const description = text(form, "description");
  const minOrder = text(form, "minOrder") === "" ? 0 : Number(text(form, "minOrder"));
  const limitRaw = text(form, "usageLimit");
  const usageLimit = limitRaw === "" ? null : Number(limitRaw);
  const noExpiry = text(form, "expiry") === "none";
  const startsAt = noExpiry ? null : dhakaDate(text(form, "startsAt"));
  const expiresAt = noExpiry ? null : dhakaDate(text(form, "expiresAt"));

  if (
    !/^[A-Z0-9]{3,20}$/.test(code) ||
    !(percent > 0 && percent <= 100) ||
    description.length > 140 ||
    !(minOrder >= 0 && minOrder <= 10_000_000) ||
    (usageLimit !== null && (!Number.isInteger(usageLimit) || usageLimit < 1 || usageLimit > 1_000_000)) ||
    startsAt === undefined || expiresAt === undefined ||
    (!noExpiry && !expiresAt) ||
    (startsAt && expiresAt && expiresAt <= startsAt) ||
    (expiresAt && new Date(expiresAt) <= new Date())
  ) {
    redirect(`${BASE}?status=invalid`);
  }

  const { error } = await supabase.from("coupons").insert({
    code, description, discount_percent: Math.round(percent * 100) / 100,
    discount_type: "percent", discount_value: Math.round(percent * 100) / 100,
    min_order_amount: minOrder, usage_limit: usageLimit,
    starts_at: startsAt, expires_at: expiresAt,
    is_active: true, show_publicly: text(form, "showPublicly") === "on",
  });
  if (error) {
    if (error.code === "23505") redirect(`${BASE}?status=duplicate`);
    throw new Error("Unable to create the coupon.", { cause: error });
  }
  await logActivity(supabase, "coupon_created", "coupons", code);
  revalidatePath(BASE);
  revalidatePath("/checkout");
  redirect(`${BASE}?status=created`);
}


export async function updateCoupon(form: FormData) {
  const { supabase } = await requirePermission("manage_marketing", "/admin/dashboard");
  const id = text(form, "id");
  const discountType = text(form, "discountType");
  const value = Number(text(form, "value"));
  const description = text(form, "description");
  const minOrder = text(form, "minOrder") === "" ? 0 : Number(text(form, "minOrder"));
  const maxDiscountRaw = text(form, "maxDiscount");
  const maxDiscount = maxDiscountRaw === "" ? null : Number(maxDiscountRaw);
  const usageRaw = text(form, "usageLimit");
  const usageLimit = usageRaw === "" ? null : Number(usageRaw);
  const perUserRaw = text(form, "perUserLimit");
  const perUserLimit = perUserRaw === "" ? null : Number(perUserRaw);
  const startsAt = dhakaDate(text(form, "startsAt"));
  const expiresAt = dhakaDate(text(form, "expiresAt"));
  const isActive = text(form, "isActive") === "true";
  const showPublicly = text(form, "showPublicly") === "true";

  if (
    !/^[0-9a-f-]{36}$/i.test(id) ||
    !["percent", "fixed"].includes(discountType) ||
    !(value > 0 && value <= (discountType === "percent" ? 100 : 10_000_000)) ||
    description.length > 140 ||
    !(minOrder >= 0 && minOrder <= 10_000_000) ||
    (maxDiscount !== null && !(maxDiscount > 0 && maxDiscount <= 10_000_000)) ||
    (usageLimit !== null && (!Number.isInteger(usageLimit) || usageLimit < 1 || usageLimit > 1_000_000)) ||
    (perUserLimit !== null && (!Number.isInteger(perUserLimit) || perUserLimit < 1 || perUserLimit > 1_000_000)) ||
    startsAt === undefined || expiresAt === undefined ||
    (startsAt && expiresAt && expiresAt <= startsAt)
  ) {
    redirect(`${BASE}?status=invalid`);
  }

  const { data: existing, error: lookupError } = await supabase
    .from("coupons").select("used_count").eq("id", id).maybeSingle();
  if (lookupError) throw new Error("Unable to verify coupon usage.", { cause: lookupError });
  if (!existing) redirect(`${BASE}?status=invalid`);
  if (usageLimit !== null && usageLimit < existing.used_count) {
    redirect(`${BASE}?status=usage-limit-too-low`);
  }

  const legacyPercent = discountType === "percent" ? value : 1;
  let updateQuery = supabase.from("coupons").update({
    description,
    discount_type: discountType,
    discount_value: Math.round(value * 100) / 100,
    discount_percent: Math.round(legacyPercent * 100) / 100,
    min_order_amount: Math.round(minOrder * 100) / 100,
    max_discount: maxDiscount === null ? null : Math.round(maxDiscount * 100) / 100,
    starts_at: startsAt,
    expires_at: expiresAt,
    usage_limit: usageLimit,
    per_user_limit: perUserLimit,
    is_active: isActive,
    show_publicly: showPublicly,
    updated_at: new Date().toISOString(),
  }).eq("id", id);
  // Recheck the usage floor in the UPDATE predicate to close the race with a
  // checkout redeeming the coupon after the earlier friendly validation read.
  if (usageLimit !== null) updateQuery = updateQuery.lte("used_count", usageLimit);
  const { data: updated, error } = await updateQuery.select("id").maybeSingle();
  if (error) throw new Error("Unable to update the coupon.", { cause: error });
  if (!updated) redirect(`${BASE}?status=usage-limit-too-low`);

  await logActivity(supabase, "coupon_updated", "coupons", id, {
    discount_type: discountType,
    discount_value: value,
    usage_limit: usageLimit,
    per_user_limit: perUserLimit,
  });
  revalidatePath(BASE);
  revalidatePath("/checkout");
  redirect(`${BASE}?status=updated`);
}

export async function updateCouponFlag(form: FormData) {
  const { supabase } = await requirePermission("manage_marketing", "/admin/dashboard");
  const id = text(form, "id");
  const field = text(form, "field");
  const value = text(form, "value") === "true";
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["is_active", "show_publicly"].includes(field)) {
    redirect(`${BASE}?status=invalid`);
  }
  const { error } = await supabase.from("coupons").update({ [field]: value, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error("Unable to update the coupon.", { cause: error });
  await logActivity(supabase, "coupon_updated", "coupons", id);
  revalidatePath(BASE);
  revalidatePath("/checkout");
  redirect(`${BASE}?status=updated`);
}

export async function deleteCoupon(form: FormData) {
  const { supabase } = await requirePermission("manage_marketing", "/admin/dashboard");
  const id = text(form, "id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect(`${BASE}?status=invalid`);
  const { error } = await supabase.from("coupons").delete().eq("id", id);
  if (error) {
    // Already used on an order: keep the history, just switch it off and hide it.
    if (error.code === "23503") {
      await supabase.from("coupons").update({ is_active: false, show_publicly: false, updated_at: new Date().toISOString() }).eq("id", id);
      await logActivity(supabase, "coupon_archived", "coupons", id);
      revalidatePath(BASE);
      revalidatePath("/checkout");
      redirect(`${BASE}?status=archived`);
    }
    throw new Error("Unable to delete the coupon.", { cause: error });
  }
  await logActivity(supabase, "coupon_deleted", "coupons", id);
  revalidatePath(BASE);
  revalidatePath("/checkout");
  redirect(`${BASE}?status=deleted`);
}
