import type { Metadata } from "next";
import { connection } from "next/server";
import { requirePermission } from "@/lib/supabase/admin";
import { AdminMediaLibrary } from "@/components/admin-media-library";
export const metadata: Metadata = { title: "Media Library | Sikkha Nogori Admin", robots: { index: false, follow: false } };
export default async function MediaLibraryPage() {
 await connection();
 const {supabase}=await requirePermission("manage_media","/admin/dashboard");
 const {data: canManageProducts, error: permissionError}=await supabase.rpc("has_permission",{p_permission:"manage_products"});
 if(permissionError) throw new Error("Unable to verify product-management permission.",{cause:permissionError});
 const files: Array<{
  name: string;
  id?: string;
  created_at?: string;
  metadata?: { mimetype?: string | null; size?: number } | null;
 }> = [];
 let reachedSafetyLimit = false;
 for (let page = 0; page < 10; page += 1) {
  const {data,error}=await supabase.storage.from("product-images").list("catalog",{limit:200,offset:page*200,sortBy:{column:"created_at",order:"desc"}});
  if(error) throw new Error("Unable to load media library.",{cause:error});
  const batch = data ?? [];
  files.push(...batch
   .filter(file => {
    if (!file.name || file.name.startsWith(".") || file.name.endsWith("/")) return false;
    const mimetype = file.metadata?.mimetype;
    if (mimetype !== null && mimetype !== undefined) return ["image/jpeg","image/png","image/webp"].includes(mimetype);
    return /\.(jpe?g|png|webp)$/i.test(file.name);
   })
   .map(file=>({name:file.name,id:file.id??undefined,created_at:file.created_at??undefined,metadata:file.metadata})));
  if (batch.length < 200) break;
  if (page === 9) reachedSafetyLimit = true;
 }
 return <main lang="en" className="min-h-screen min-w-0 overflow-x-hidden px-3 py-5 text-slate-900 sm:px-8 sm:py-7"><div className="mx-auto min-w-0 max-w-7xl"><header className="min-w-0 rounded-3xl bg-[#0f172a] p-5 text-white sm:p-7"><p className="text-xs font-bold uppercase tracking-[.2em] text-brand-200">Website assets</p><h1 className="mt-2 text-2xl font-black sm:text-3xl">Media Library</h1><p className="mt-2 text-sm leading-6 text-brand-50/75">Manage product and catalog images stored in Supabase Storage.</p></header><AdminMediaLibrary initialFiles={files} initialTruncated={reachedSafetyLimit} canManageProducts={canManageProducts === true}/></div></main>;
}
