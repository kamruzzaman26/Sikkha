import "server-only";

import { createSupabasePublicServerClient } from "@/lib/supabase/server";
import { logSupabaseError } from "@/lib/supabase/error-logging";

export function isValidExternalAffiliateUrl(value: string): boolean {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && !url.port && !["sikkha-nogori.vercel.app", "sikkha-nogori-kamruzzaman1.vercel.app", "sikkha-nogori-git-main-kamruzzaman1.vercel.app"].includes(url.hostname.toLowerCase()); } catch { return false; }
}

export type PublicAffiliateLink = {
  id: string;
  url: string;
  partner: string | null;
};

export async function getActiveAffiliateLinks(
  productSlug: string,
): Promise<PublicAffiliateLink[] | null> {
  const supabase = createSupabasePublicServerClient();
  const { data, error } = await supabase
    .from("affiliate_links")
    .select("id, url, partner, products!inner(slug)")
    .eq("products.slug", productSlug)
    .eq("is_active", true)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    if (
      ["42P01", "42703", "PGRST204", "PGRST205"].includes(error.code ?? "")
    ) {
      console.error(
        "Affiliate-link migration is missing from the configured database.",
        error,
      );
      return null;
    }
    throw new Error("Unable to load affiliate links for this product.", {
      cause: error,
    });
  }

  return data.filter((link) => isValidExternalAffiliateUrl(link.url));
}

export async function getActiveAffiliateLinkMap(
  productSlugs: string[],
): Promise<Record<string, PublicAffiliateLink>> {
  if (productSlugs.length === 0) {
    return {};
  }

  try {
    const supabase = createSupabasePublicServerClient();
    const { data, error } = await supabase
      .from("affiliate_links")
      .select("id, url, partner, products!inner(slug)")
      .in("products.slug", productSlugs)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (error) {
      logSupabaseError("Homepage affiliate-link map query failed.", error);
      return {};
    }

    const linkMap: Record<string, PublicAffiliateLink> = {};
    for (const row of data ?? []) {
      const product = Array.isArray(row.products) ? row.products[0] : row.products;
      if (product && !linkMap[product.slug] && isValidExternalAffiliateUrl(row.url)) {
        linkMap[product.slug] = { id: row.id, url: row.url, partner: row.partner };
      }
    }
    return linkMap;
  } catch (error) {
    logSupabaseError("Homepage affiliate-link map loader failed.", error);
    return {};
  }
}
