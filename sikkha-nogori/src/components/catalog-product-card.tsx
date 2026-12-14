import { ProductCover } from "@/components/product-cover";
import Link from "next/link";
import { formatBDT } from "@/lib/money";
import type { CatalogProduct, PublishedProductType } from "@/lib/catalog";
import { AddToCartButton } from "@/components/add-to-cart-button";
import { getActiveAffiliateLinks } from "@/lib/supabase/affiliate-links";

const ctaClass =
  "inline-flex h-8 w-full items-center justify-center rounded-md bg-sky-50 px-2 text-center text-xs font-semibold text-blue-700 transition hover:bg-blue-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

/** Compact catalog card: cover, title, author, price, and one CTA. */
export async function CatalogProductCard({
  product,
}: {
  product: CatalogProduct;
  productType?: PublishedProductType;
}) {
  const affiliateLinks = product.commerce_mode === "affiliate" ? await getActiveAffiliateLinks(product.slug) : null;
  const affiliateLink = affiliateLinks?.[0] ?? null;
  const isDirect = product.commerce_mode === "direct";

  return (
    <article className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-lg border border-slate-100 bg-white shadow-sm transition duration-200 hover:border-emerald-200 hover:shadow-md">
      <Link
        href={`/products/${product.slug}`}
        aria-label={`Product details: ${product.title}`}
        className="relative flex aspect-[2/3] w-full items-center justify-center overflow-hidden bg-slate-50 p-1"
      >
        <ProductCover src={product.image_url} title={product.title} alt={`${product.title} product image`} className="h-full w-full max-h-full max-w-full object-contain transition duration-300 group-hover:scale-[1.03]" />
      </Link>

      <div className="flex flex-1 flex-col p-1.5">
        <Link href={`/products/${product.slug}`} className="group/title">
          <h3 className="line-clamp-2 min-h-[2rem] break-words text-[11px] font-semibold leading-4 text-slate-900 group-hover/title:text-emerald-700 sm:text-xs">
            {product.title}
          </h3>
        </Link>
        {product.author && (
          <Link
            href={`/products?author=${encodeURIComponent(product.author)}`}
            aria-label={`Search products by author ${product.author}`}
            className="mt-0.5 line-clamp-1 text-[10px] text-slate-500 hover:text-emerald-800 hover:underline sm:text-[11px]"
          >
            {product.author}
          </Link>
        )}

        <div className="mt-1 min-h-4 whitespace-nowrap text-[11px] font-bold text-slate-900 sm:text-xs">
          {product.price !== null ? formatBDT(product.price) : "See details for price"}
        </div>

        <div className="mt-auto pt-1.5">
          {isDirect && product.price !== null ? (
            <AddToCartButton productId={product.id} variant="card" />
          ) : affiliateLink ? (
            <a href={affiliateLink.url} target="_blank" rel="noopener noreferrer sponsored" className="inline-flex h-8 w-full items-center justify-center rounded-md bg-sky-50 px-2 text-center text-xs font-semibold text-blue-700 transition hover:bg-blue-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
              {affiliateLink.partner === "rokomari" ? "Buy on Rokomari" : affiliateLink.partner === "10_minute_school" ? "10 Minute School-এ কিনুন" : "পার্টনারের সাইটে কিনুন"}
            </a>
          ) : (
            <Link
              href={`/products/${product.slug}`}
              className={ctaClass}
            >
              View Details
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
