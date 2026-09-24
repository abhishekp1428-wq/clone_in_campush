import { useState } from "react";
import { Pill } from "@/components/ui/Bits";
import { FILTER_GROUPS, GENDER_PREFERENCE_OPTIONS } from "@/config/discovery";
import { toggleItem } from "@/lib/array";
import type { DiscoveryPreferences } from "@/types";

/** Long groups start collapsed to this many options. */
const COLLAPSED_OPTIONS = 10;

interface FilterFieldsProps {
  value: DiscoveryPreferences;
  onChange: (next: DiscoveryPreferences) => void;
  /** Also show "Show me" (the Preferences page does; the Discover sheet doesn't). */
  includeGender?: boolean;
}

/** The campus-native filter groups, shared by the Discover sheet and Preferences. */
export function FilterFields({ value, onChange, includeGender = false }: FilterFieldsProps) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  return (
    <div className="space-y-6">
      {includeGender && (
        <fieldset>
          <legend className="text-sm font-semibold">Show me</legend>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {GENDER_PREFERENCE_OPTIONS.map((option) => (
              <Pill
                key={option.value}
                size="sm"
                active={value.genderPref === option.value}
                onClick={() => onChange({ ...value, genderPref: option.value })}
              >
                {option.label}
              </Pill>
            ))}
          </div>
        </fieldset>
      )}
      {FILTER_GROUPS.map((group) => {
        // Every group's values come from its own options, so reading them as
        // plain strings here is safe (intentions are ids, the rest are labels).
        const selected: readonly string[] = value.filters[group.key];
        const isExpanded = expanded.has(group.key);
        const visible =
          isExpanded || group.options.length <= COLLAPSED_OPTIONS + 2
            ? group.options
            : group.options.slice(0, COLLAPSED_OPTIONS);
        const hidden = group.options.length - visible.length;
        return (
          <fieldset key={group.key}>
            <legend className="flex w-full items-baseline justify-between text-sm font-semibold">
              {group.title}
              <span className="text-xs font-normal text-muted-foreground">
                {selected.length > 0 ? `${selected.length} selected` : "Anyone"}
              </span>
            </legend>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {visible.map((option) => (
                <Pill
                  key={option.value}
                  size="sm"
                  active={selected.includes(option.value)}
                  onClick={() =>
                    onChange({
                      ...value,
                      filters: {
                        ...value.filters,
                        [group.key]: toggleItem(selected, option.value),
                      },
                    })
                  }
                >
                  {option.label}
                </Pill>
              ))}
              {hidden > 0 && (
                <button
                  type="button"
                  onClick={() => setExpanded((keys) => new Set([...keys, group.key]))}
                  className="min-h-9 rounded-full px-3 text-[0.8rem] font-semibold text-primary-ink"
                >
                  Show all {group.options.length}
                </button>
              )}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
