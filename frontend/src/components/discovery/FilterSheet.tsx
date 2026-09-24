import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { activeFilterCount, EMPTY_FILTERS } from "@/config/discovery";
import { useDeferredMount } from "@/hooks/useDeferredMount";
import { useApp } from "@/state/useApp";
import type { DiscoveryPreferences } from "@/types";
import { FilterFields } from "./FilterFields";

interface FilterSheetProps {
  open: boolean;
  onClose: () => void;
  /** How many people a set of preferences would show right now. */
  countFor: (preferences: DiscoveryPreferences) => number;
}

/** Discover's filter sheet. Edits a draft; "Show me people" applies it. */
export function FilterSheet({ open, onClose, countFor }: FilterSheetProps) {
  const { preferences, updatePreferences } = useApp();
  const [draft, setDraft] = useState<DiscoveryPreferences>(preferences);
  const fieldsReady = useDeferredMount(open);

  // Each opening starts from the saved filters.
  useEffect(() => {
    if (open) setDraft(preferences);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const count = countFor(draft);
  const selected = activeFilterCount(draft.filters);

  const apply = () => {
    updatePreferences(draft);
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Filters"
      footer={
        <div>
          <p className="mb-2.5 text-center text-xs text-muted-foreground" aria-live="polite">
            {count === 0
              ? "No one fits these filters right now."
              : `${count} ${count === 1 ? "person fits" : "people fit"} right now`}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDraft((d) => ({ ...d, filters: EMPTY_FILTERS }))}
              disabled={selected === 0}
              className="min-h-12 rounded-full px-5 text-sm font-semibold text-foreground/75 ring-1 ring-border transition hover:bg-muted disabled:opacity-40 tap"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={apply}
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-foreground text-sm font-semibold text-background tap"
            >
              Show me people <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      }
    >
      <p className="-mt-1 mb-5 text-sm text-muted-foreground">
        Narrow down who you see. Leave a group empty to include anyone.
      </p>
      {/* ~70 chips: rendered a frame into the slide-up so opening stays smooth. */}
      {fieldsReady ? (
        <FilterFields value={draft} onChange={setDraft} />
      ) : (
        // Tall enough that the sheet opens at its full height (no jump when the chips arrive).
        <div className="h-[60rem]" aria-hidden />
      )}
    </BottomSheet>
  );
}
