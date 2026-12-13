import Link from "next/link";

type Option = { label: string; value: string };

export function DesktopCatalogSidebar({
  action,
  query,
  sort,
  category,
  categories,
  authors,
  publishers,
  selectedAuthors = [],
  selectedPublishers = [],
  inStock,
  title = "Filter By",
}: {
  action: "/books" | "/products";
  query: string;
  sort: string;
  category: string;
  categories: Option[];
  authors: string[];
  publishers: string[];
  selectedAuthors?: string[];
  selectedPublishers?: string[];
  inStock: boolean;
  title?: string;
}) {
  const clearHref = query ? `${action}?q=${encodeURIComponent(query)}` : action;
  return (
    <aside aria-label="Catalog filters" className="hidden h-fit rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-36 lg:block">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-base font-extrabold text-slate-900">{title}</h2>
        <Link href={clearHref} className="text-xs font-semibold text-emerald-800 hover:underline">Clear All</Link>
      </div>
      <form action={action} method="get" className="space-y-5">
        {query && <input type="hidden" name="q" value={query} />}
        {sort && sort !== "name-asc" && <input type="hidden" name="sort" value={sort} />}
        <section>
          <label htmlFor="desktop-category" className="mb-2 block text-sm font-bold text-slate-800">Shop By Categories</label>
          <select id="desktop-category" name="category" defaultValue={category} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">All Categories</option>
            {categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </section>
        <section className="border-t border-slate-100 pt-4">
          <label className="flex min-h-10 items-center gap-2 text-sm font-semibold text-slate-800">
            <input type="checkbox" name="instock" value="1" defaultChecked={inStock} className="size-4 accent-emerald-700" />
            In Stock
          </label>
        </section>
        {authors.length > 0 && <Facet title="Author" name="author" options={authors} selected={selectedAuthors} />}
        {publishers.length > 0 && <Facet title="Publisher" name="publisher" options={publishers} selected={selectedPublishers} />}
        <button type="submit" className="min-h-11 w-full rounded-lg bg-emerald-800 px-4 text-sm font-bold text-white hover:bg-emerald-900">Apply Filters</button>
      </form>
    </aside>
  );
}

function Facet({ title, name, options, selected }: { title: string; name: string; options: string[]; selected: string[] }) {
  const visible = options.slice(0, 12);
  return (
    <fieldset id={name === "author" ? "authors" : "publishers"} className="border-t border-slate-100 pt-4">
      <legend className="mb-2 text-sm font-bold text-slate-800">{title}</legend>
      <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
        {visible.map((value) => (
          <label key={value} className="flex cursor-pointer items-start gap-2 py-1.5 text-xs leading-5 text-slate-700">
            <input type="checkbox" name={name} value={value} defaultChecked={selected.includes(value)} className="mt-0.5 size-4 shrink-0 accent-emerald-700" />
            <span>{value}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
