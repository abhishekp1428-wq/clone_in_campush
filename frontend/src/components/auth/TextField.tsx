import type { LucideIcon } from "lucide-react";
import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  icon?: LucideIcon;
  /** Trailing content inside the field, e.g. a show-password toggle. */
  right?: ReactNode;
}

/** Labelled input with a leading icon; `className` styles the field box. */
export function TextField({
  label,
  icon: Icon,
  right = null,
  className = "",
  ...inputProps
}: TextFieldProps) {
  return (
    <label className="block">
      <span className="font-title text-[1rem] text-foreground">
        {label}
      </span>
      <span
        className={cn(
          "field-paper mt-1.5 flex min-h-14 items-center gap-2.5 rounded-[0.9rem] px-4 transition-shadow focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-background",
          className,
        )}
      >
        {Icon && <Icon className="h-5 w-5 shrink-0 text-ink/70" />}
        <input
          {...inputProps}
          className="min-w-0 flex-1 bg-transparent text-[1.1rem] font-medium outline-hidden"
        />
        {right}
      </span>
    </label>
  );
}
