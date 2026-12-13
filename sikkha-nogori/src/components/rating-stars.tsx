export function RatingStars({ rating, count }: { rating?: number | null; count?: number | null }) {
  if (typeof count !== "number" || count <= 0) return null;

  const hasRating = typeof rating === "number" && rating > 0;
  const filled = hasRating ? Math.floor(rating) : 0;
  return (
    <div className="mt-1 flex items-center gap-1" aria-label={hasRating ? `Rating ${rating} from ${count} reviews` : `${count} reviews`}>
      <span className="flex" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <svg key={i} viewBox="0 0 20 20" className={`size-3 ${i < filled ? "fill-amber-400" : "fill-slate-200"}`}>
            <path d="M10 1.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6L10 14.9 4.6 18l1.2-6L1.3 7.8l6.1-.7L10 1.5z" />
          </svg>
        ))}
      </span>
      <span className="text-[10px] font-semibold text-slate-500">
        {hasRating ? `${rating} (${count})` : `${count} reviews`}
      </span>
    </div>
  );
}
