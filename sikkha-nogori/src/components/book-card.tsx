import { ProductCover } from "@/components/product-cover";
import Link from "next/link";
import { formatPrice, type Book } from "@/lib/books";
import type { PublicAffiliateLink } from "@/lib/supabase/affiliate-links";
import { AddToCartButton } from "@/components/add-to-cart-button";

function partnerLabel(partner: string | null): string {
  if (partner === "rokomari") return "Buy on Rokomari";
  if (partner === "10_minute_school") return "10 Minute School-এ কিনুন";
  return "পার্টনারের সাইটে কিনুন";
}

const ctaClass =
  "inline-flex h-8 w-full items-center justify-center rounded-md bg-sky-50 px-2 text-center text-xs font-semibold text-blue-700 transition hover:bg-blue-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

/** Compact catalog card: cover, title, author, price, and one CTA. */
export default function BookCard({
  book,
  buyLink,
}: {
  book: Book;
  buyLink?: PublicAffiliateLink | null;
}) {
  const isDirect = book.commerceMode === "direct" && Boolean(book.productId);

  return (
    <article className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-lg border border-slate-100 bg-white shadow-sm transition duration-200 hover:border-emerald-200 hover:shadow-md">
      <Link
        href={`/books/${book.slug}`}
        aria-label={`Book details: ${book.title}`}
        className="relative flex aspect-[2/3] w-full items-center justify-center overflow-hidden bg-slate-50 p-1"
      >
        <ProductCover src={book.imageUrl} title={book.title} alt={`${book.title} book cover`} className="h-full w-full max-h-full max-w-full object-contain transition duration-300 group-hover:scale-[1.03]" />
      </Link>

      <div className="flex flex-1 flex-col p-1.5">
        <Link href={`/books/${book.slug}`} className="group/title">
          <h3 className="line-clamp-2 min-h-[2rem] break-words text-[11px] font-semibold leading-4 text-slate-900 group-hover/title:text-emerald-700 sm:text-xs">
            {book.title}
          </h3>
        </Link>
        {book.author && (
          <Link
            href={`/books?author=${encodeURIComponent(book.author)}`}
            aria-label={`Search books by author ${book.author}`}
            className="mt-0.5 line-clamp-1 text-[10px] text-slate-500 hover:text-emerald-800 hover:underline sm:text-[11px]"
          >
            {book.author}
          </Link>
        )}

        <div className="mt-1 min-h-4 whitespace-nowrap text-[11px] font-bold text-slate-900 sm:text-xs">
          {book.price !== null && book.price !== undefined ? formatPrice(book.price) : "See details for price"}
        </div>

        <div className="mt-auto pt-1.5">
          {buyLink ? (
            <a
              href={buyLink.url}
              target="_blank"
              rel="noopener noreferrer sponsored"
              className={ctaClass}
            >
              {partnerLabel(buyLink.partner)}
            </a>
          ) : isDirect && book.productId ? (
            <AddToCartButton productId={book.productId} variant="card" />
          ) : (
            <Link href={`/books/${book.slug}`} className={ctaClass}>
              View Details
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
