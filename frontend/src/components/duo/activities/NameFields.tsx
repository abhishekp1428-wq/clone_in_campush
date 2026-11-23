import { type KeyboardEvent, useEffect, useId, useRef } from "react";
import { NAME_GAME_FIELD_MAX } from "@/data/duoActivities";
import { FIELD_LABELS, NAME_FIELDS } from "@/lib/games/npat";
import { cn } from "@/lib/utils";
import type { NameField } from "@/types";

/**
 * Four strips of paper to write on, each with its label in the margin. Enter
 * moves down to the next; on the last it hands the sheet in. The first takes
 * focus as the letter appears.
 */
export function NameFields({
  letter,
  values,
  readOnly,
  onChange,
  onDone,
}: {
  /** The round's letter: each empty field shows it, so it's in view with the keyboard up. */
  letter: string;
  values: Record<NameField, string>;
  readOnly: boolean;
  onChange: (field: NameField, value: string) => void;
  onDone: () => void;
}) {
  const id = useId();
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => {
    inputs.current[0]?.focus();
  }, []);

  const onKey = (index: number) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (index < NAME_FIELDS.length - 1) inputs.current[index + 1]?.focus();
    else onDone();
  };

  return (
    // The margin is at least 5.25rem and grows with its widest label (Android's
    // text size grows the words but not a rem width), so "Animal" never touches
    // its line. Where the browser has subgrid, one column for all four, so the
    // margin lines stay in line.
    <div
      className={cn(
        "mx-4 mt-5 flex flex-col gap-2.5",
        "supports-[grid-template-columns:subgrid]:grid supports-[grid-template-columns:subgrid]:grid-cols-[minmax(5.25rem,max-content)_minmax(0,1fr)]",
      )}
    >
      {NAME_FIELDS.map((field, index) => (
        <div
          key={field}
          className={cn(
            "field-paper col-span-2 flex min-h-12 items-stretch rounded-[0.9rem]",
            "supports-[grid-template-columns:subgrid]:grid supports-[grid-template-columns:subgrid]:grid-cols-subgrid",
          )}
        >
          <label
            htmlFor={`${id}-${field}`}
            className="flex min-w-[5.25rem] shrink-0 items-center whitespace-nowrap border-r-[1.5px] border-primary/45 pl-4 pr-3 font-title text-[0.875rem] text-muted-foreground"
          >
            {FIELD_LABELS[field]}
          </label>
          <input
            ref={(element) => {
              inputs.current[index] = element;
            }}
            id={`${id}-${field}`}
            value={values[field]}
            onChange={(event) => onChange(field, event.target.value)}
            onKeyDown={onKey(index)}
            placeholder={`${letter}…`}
            readOnly={readOnly}
            maxLength={NAME_GAME_FIELD_MAX}
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint={index < NAME_FIELDS.length - 1 ? "next" : "done"}
            className="min-w-0 flex-1 bg-transparent px-3 text-[1rem] font-semibold text-primary-ink outline-none"
          />
        </div>
      ))}
    </div>
  );
}
