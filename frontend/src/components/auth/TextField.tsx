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
      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span
        className={cn(
          "mt-1.5 flex items-center gap-2.5 rounded-2xl border border-border bg-card px-4 py-3.5 transition focus-within:border-foreground/40 focus-within:ring-2 focus-within:ring-foreground/10",
          className,
        )}
      >
        {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />}
        <input
          {...inputProps}
          className="min-w-0 flex-1 bg-transparent text-[0.95rem] outline-none placeholder:text-muted-foreground/60"
        />
        {right}
      </span>
    </label>
  );
}
