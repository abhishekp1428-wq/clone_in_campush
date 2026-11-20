import { useRef, type RefObject } from "react";

export interface DobValue {
  day: string;
  month: string;
  year: string;
}

interface DobFieldsProps {
  value: DobValue;
  onChange: (value: DobValue) => void;
}

const FIELD_CLASS =
  "field-paper w-full rounded-[0.9rem] border-2 px-2 py-4 text-center text-lg font-semibold outline-hidden transition focus:border-foreground";

// Polished day / month / year entry with auto-advance between fields.
export function DobFields({ value, onChange }: DobFieldsProps) {
  const monthRef = useRef<HTMLInputElement>(null);
  const yearRef = useRef<HTMLInputElement>(null);

  const update = (
    field: keyof DobValue,
    raw: string,
    length: number,
    nextRef: RefObject<HTMLInputElement | null> | null,
  ) => {
    const digits = raw.replace(/\D/g, "").slice(0, length);
    onChange({ ...value, [field]: digits });
    if (digits.length === length) nextRef?.current?.focus();
  };

  return (
    <div className="mt-8 flex gap-3">
      <input
        inputMode="numeric"
        aria-label="Day"
        placeholder="DD"
        value={value.day}
        onChange={(e) => update("day", e.target.value, 2, monthRef)}
        className={FIELD_CLASS}
      />
      <input
        ref={monthRef}
        inputMode="numeric"
        aria-label="Month"
        placeholder="MM"
        value={value.month}
        onChange={(e) => update("month", e.target.value, 2, yearRef)}
        className={FIELD_CLASS}
      />
      <input
        ref={yearRef}
        inputMode="numeric"
        aria-label="Year"
        placeholder="YYYY"
        value={value.year}
        onChange={(e) => update("year", e.target.value, 4, null)}
        className={FIELD_CLASS}
      />
    </div>
  );
}
