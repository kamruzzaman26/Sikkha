import { ProductCover } from "@/components/product-cover";
import Link from "next/link";
import { formatBDT } from "@/lib/money";
import type { CatalogProduct, PublishedProductType } from "@/lib/catalog";
import { AddToCartButton } from "@/components/add-to-cart-button";
import { RatingStars } from "@/components/rating-stars";
import { StockLabel } from "@/components/stock-label";
import { getActiveAffiliateLinks } from "@/lib/supabase/affiliate-links";

/** Compact catalog card: cover, title, brand/author, rating, stock, price + discount, one CTA. */
export async function CatalogProductCard({
  product,
}: {
  product: CatalogProduct;
  productType?: PublishedProductType;
}) {
  const affiliateLinks = product.commerce_mode === "affiliate" ? await getActiveAffiliateLinks(product.slug) : null;
  const affiliateLink = affiliateLinks?.[0] ?? null;
  const discountPercent =
    product.price !== null &&
    product.list_price !== null &&
    product.list_price > product.price
      ? Math.round(((product.list_price - product.price) / product.list_price) * 100)
      : null;
  const isDirect = product.commerce_mode === "direct";

  return (
    <article className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm transition duration-200 hover:border-emerald-200 hover:shadow-md">
      <Link
        href={`/products/${product.slug}`}
        aria-label={`Product details: ${product.title}`}
        className="relative flex aspect-[2/3] max-h-[165px] w-full items-center justify-center overflow-hidden bg-slate-50 p-1.5 sm:max-h-[190px]"
      >
        <ProductCover src={product.image_url} title={product.title} alt={`${product.title} product image`} className="h-full w-full max-h-full max-w-full object-contain transition duration-300 group-hover:scale-[1.03]" />
      </Link>

      <div className="flex flex-1 flex-col p-2">
        <Link href={`/products/${product.slug}`} className="group/title">
          <h3 className="line-clamp-2 min-h-[2.25rem] break-words text-xs font-semibold leading-[1.125rem] text-slate-900 group-hover/title:text-emerald-700 sm:text-sm">
            {product.title}
          </h3>
        </Link>
        {product.author && (
          <Link
            href={`/products?author=${encodeURIComponent(product.author)}`}
            aria-label={`Search products by author ${product.author}`}
            className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 hover:text-emerald-800 hover:underline sm:text-xs"
          >
            {product.author}
          </Link>
        )}
        <RatingStars rating={product.rating_average} count={product.rating_count} />
        {isDirect && <StockLabel inStock={product.in_stock} />}

        <div className="mt-1 min-h-5">
          {product.price !== null ? (
            <div className="flex flex-nowrap items-center gap-1 whitespace-nowrap">
              <p className="text-xs font-bold text-slate-900 sm:text-sm">{formatBDT(product.price)}</p>
              {discountPercent !== null && product.list_price !== null && (
                <p className="text-[10px] font-medium text-slate-400 line-through sm:text-xs">{formatBDT(product.list_price)}</p>
              )}
              {discountPercent !== null && (
                <span className="rounded bg-rose-500 px-1 py-0.5 text-[9px] font-bold text-white sm:text-[10px]">-{discountPercent}%</span>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">See details for price</p>
          )}
        </div>

        <div className="mt-auto pt-2">
          {isDirect && product.price !== null ? (
            <AddToCartButton productId={product.id} variant="card" />
          ) : affiliateLink ? (
            <a href={affiliateLink.url} target="_blank" rel="noopener noreferrer sponsored" className="inline-flex h-8 w-full items-center justify-center rounded-md bg-sky-50 px-2 text-center text-xs font-semibold text-blue-700 transition hover:bg-blue-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
              {affiliateLink.partner === "rokomari" ? "Buy on Rokomari" : affiliateLink.partner === "10_minute_school" ? "10 Minute School-এ কিনুন" : "পার্টনারের সাইটে কিনুন"}
            </a>
          ) : (
            <Link
              href={`/products/${product.slug}`}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-full bg-sky-50 px-3 py-2 text-center text-sm font-bold text-blue-700 transition hover:bg-blue-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              View Details
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
