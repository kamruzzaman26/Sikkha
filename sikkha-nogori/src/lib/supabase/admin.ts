import "server-only";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isNoActiveSessionError } from "@/lib/supabase/auth-errors";

export type AdminRole = "admin" | "editor" | "super_admin";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;

export async function verifyCurrentUserIsAdmin(
  supabase: SupabaseServerClient,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_admin");

  if (error) {
    throw new Error("Unable to verify admin permissions.", { cause: error });
  }

  return data === true;
}

export async function requireAdmin(requiredRole: AdminRole = "admin") {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError && !isNoActiveSessionError(userError)) {
    throw new Error("Unable to verify the signed-in user.", {
      cause: userError,
    });
  }

  if (!user) redirect("/admin/login");
  if (requiredRole !== "admin") redirect("/admin?status=forbidden");

  const isAdmin = await verifyCurrentUserIsAdmin(supabase);
  if (!isAdmin) redirect("/admin/login?error=unauthorized");

  return { supabase, role: "admin" as const };
}

export type AdminPermission =
  | "manage_products"
  | "manage_categories"
  | "manage_orders"
  | "manage_customers"
  | "manage_payments"
  | "manage_homepage"
  | "manage_blog"
  | "manage_marketing"
  | "manage_seo"
  | "manage_media"
  | "manage_users"
  | "manage_settings"
  | "view_reports"
  | "view_activity_logs";

/**
 * Permission-based staff authorization. Legacy admin users without a staff_roles
 * row retain compatibility only after authoritative is_admin() verification.
 */
export async function requirePermissions(
  permissions: readonly AdminPermission[],
  forbiddenPath = "/admin?status=forbidden",
) {
  if (permissions.length === 0) {
    throw new Error("At least one permission is required.");
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError && !isNoActiveSessionError(userError)) {
    throw new Error("Unable to verify the signed-in user.", {
      cause: userError,
    });
  }
  if (!user) redirect("/admin/login");

  const { data: staff, error: staffError } = await supabase
    .from("staff_roles")
    .select("staff_role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (staffError) {
    throw new Error("Unable to verify staff role.", { cause: staffError });
  }

  const permissionResults = await Promise.all(
    permissions.map((permission) =>
      supabase.rpc("has_permission", { p_permission: permission }),
    ),
  );
  const failedPermission = permissionResults.find(({ error }) => error);
  if (failedPermission?.error) {
    throw new Error("Unable to verify permissions.", {
      cause: failedPermission.error,
    });
  }

  if (permissionResults.every(({ data }) => data === true)) {
    // Return the actual staff role; editor routes must not bounce through an
    // admin-only dashboard gate after passing their granted permission.
    return { supabase, role: staff?.staff_role ?? "admin" };
  }

  if (!staff) {
    // Missing staff row is not proof of admin membership: verify is_admin().
    const isLegacyAdmin = await verifyCurrentUserIsAdmin(supabase);
    if (isLegacyAdmin && !permissions.includes("manage_users")) {
      return { supabase, role: "admin" as const };
    }
  }

  redirect(forbiddenPath);
}

export async function requirePermission(
  permission: AdminPermission,
  forbiddenPath = "/admin?status=forbidden",
) {
  return requirePermissions([permission], forbiddenPath);
}

/** Best-effort audit entry. Never blocks the action it describes. */
export async function logActivity(
  supabase: SupabaseServerClient,
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown> = {},
) {
  const { error } = await supabase.rpc("log_admin_activity", {
    p_action: action,
    p_target_type: targetType,
    p_target_id: targetId,
    p_details: details,
  });
  if (error) console.error("Unable to write the activity log.", error);
}

/** Partner approvals and settlement controls are restricted to Super Admins. */
export async function requireSuperAdmin() {
  const context = await requireAdmin("admin");
  const {
    data: { user },
  } = await context.supabase.auth.getUser();
  const { data: staff, error } = await context.supabase
    .from("staff_roles")
    .select("staff_role")
    .eq("user_id", user?.id ?? "")
    .maybeSingle();
  if (error) throw new Error("Unable to verify Super Admin role.", { cause: error });
  if (staff?.staff_role !== "super_admin") redirect("/admin/dashboard?status=forbidden");
  return context;
}
