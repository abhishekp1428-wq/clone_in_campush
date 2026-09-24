import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={cn("shimmer rounded-xl", className)} />;
}

/** Placeholder shaped like a Discover card. */
export function ProfileCardSkeleton() {
  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-[1.75rem] bg-card"
      role="status"
      aria-label="Loading profiles"
    >
      <Skeleton className="absolute inset-0 h-full w-full rounded-[1.75rem]" />
      <div className="absolute inset-x-0 bottom-0 p-5">
        <Skeleton className="h-6 w-36 rounded-full" />
        <Skeleton className="mt-2.5 h-3.5 w-52 rounded-full" />
        <Skeleton className="mt-2 h-3 w-24 rounded-full" />
        <div className="mt-4 flex gap-2">
          <Skeleton className="h-7 w-20 rounded-full" />
          <Skeleton className="h-7 w-24 rounded-full" />
        </div>
      </div>
    </div>
  );
}

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  body?: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, body, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center px-8 py-16 animate-float-up">
      {Icon && (
        <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent text-plum">
          <Icon className="h-7 w-7" />
        </span>
      )}
      <h3 className="font-display text-xl text-foreground">{title}</h3>
      {body && (
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">{body}</p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
