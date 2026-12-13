import Link from "next/link";
import { CatalogProductCard } from "@/components/catalog-product-card";
import type { Listing } from "@/lib/merchandising";

function Rows({ listings }: { listings: Listing[] }) {
  if (listings.length === 0) return null;
  const seen = new Set<string>();
  const uniqueListings = listings.map((listing) => ({
    ...listing,
    products: listing.products.filter((product) => {
      if (seen.has(product.id)) return false;
      seen.add(product.id);
      return true;
    }),
  })).filter((listing) => listing.products.length > 0);
  return (
    <>
      {uniqueListings.map((listing) => (
        <section key={`${listing.kind}-${listing.id}`} aria-label={listing.title} className="mt-8">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-extrabold text-[#073f33] sm:text-2xl">{listing.title}</h2>
              {listing.description && <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 sm:text-sm">{listing.description}</p>}
            </div>
            <Link href={`${listing.kind === "collection" ? "/collections" : "/lists"}/${listing.slug}`} className="shrink-0 text-sm font-bold text-emerald-800 hover:underline">সব দেখুন ›</Link>
          </div>
          <ul className="-mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:grid lg:grid-cols-4 lg:overflow-visible xl:grid-cols-5">
            {listing.products.slice(0, 10).map((product) => (
              <li key={product.id} className="w-40 shrink-0 snap-start lg:w-auto"><CatalogProductCard product={product} /></li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function HomeMerchandising({ listings }: { listings: Listing[] }) {
  return <Rows listings={listings} />;
}
