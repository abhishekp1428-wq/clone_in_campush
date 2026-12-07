/** Both totals side by side, yours in your pen: under a scored game's finish. */
export function ScoreTotals({ totals, partnerName }: { totals: { mine: number; theirs: number }; partnerName: string }) {
  return (
    <div className="mx-auto mt-4 flex items-baseline justify-center gap-6 font-shout text-[1.125rem]">
      <span className="text-primary-ink">
        You <b className="text-[1.9rem]">{totals.mine}</b>
      </span>
      <span className="max-w-[45%] truncate">
        {partnerName} <b className="text-[1.9rem]">{totals.theirs}</b>
      </span>
    </div>
  );
}
