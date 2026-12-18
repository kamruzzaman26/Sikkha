import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isNoActiveSessionError } from "@/lib/supabase/auth-errors";

async function AdminEntry({
  searchParams,
}: Pick<PageProps<"/admin">, "searchParams">): Promise<never> {
  await connection();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError && !isNoActiveSessionError(userError)) {
    throw new Error("Unable to verify the signed-in user.", { cause: userError });
  }
  if (!user) return redirect("/admin/login");

  const [reports, products, legacyAdmin] = await Promise.all([
    supabase.rpc("has_permission", { p_permission: "view_reports" }),
    supabase.rpc("has_permission", { p_permission: "manage_products" }),
    supabase.rpc("is_admin"),
  ]);

  const permissionError = reports.error ?? products.error ?? legacyAdmin.error;
  if (permissionError) {
    throw new Error("Unable to resolve the admin landing route.", { cause: permissionError });
  }

  const params = await searchParams;
  const statusValue = Array.isArray(params.status) ? params.status[0] : params.status;
  const suffix = statusValue ? `?status=${encodeURIComponent(statusValue)}` : "";

  if (reports.data === true || legacyAdmin.data === true) {
    return redirect(`/admin/dashboard${suffix}`);
  }
  if (products.data === true) {
    return redirect(`/admin/products${suffix}`);
  }

  return redirect("/admin/login?error=unauthorized");
}

export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#f2f7f5] p-6"><div className="mx-auto h-40 max-w-3xl animate-pulse rounded-2xl bg-white" /></main>}>
      <AdminEntry searchParams={searchParams} />
    </Suspense>
  );
}
