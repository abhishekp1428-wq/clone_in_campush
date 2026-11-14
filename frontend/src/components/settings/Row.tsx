import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const ROW_CLASS =
  "flex min-h-14 w-full items-center gap-3 border-t border-border py-3 text-left";

export interface RowProps {
  icon: LucideIcon;
  label: string;
  sub?: string;
  /** Trailing control or value; a row that opens something gets a chevron. */
  right?: ReactNode;
  onClick?: () => void;
}

/** A settings row: a button (with a chevron) when it opens something, a plain row when it holds a control. */
export function Row({ icon: Icon, label, sub, right, onClick }: RowProps) {
  const content = (
    <>
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
      </span>
      {right ?? (onClick && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />)}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(ROW_CLASS, "transition-colors hover:bg-muted/50")}>
      {content}
    </button>
  ) : (
    <div className={ROW_CLASS}>{content}</div>
  );
}
