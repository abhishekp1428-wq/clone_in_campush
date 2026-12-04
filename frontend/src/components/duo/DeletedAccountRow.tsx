import { UserRoundX } from "lucide-react";

/**
 * A Duo whose other person deleted their account. The account is held for 30
 * days in case they come back, so the Duo stays, but there is nobody to open
 * it with: no name, no photo, nothing to send. Plain text, not a card.
 */
export function DeletedAccountRow() {
  return (
    <div className="flex min-h-16 w-full items-center gap-3 px-2 py-2.5" aria-disabled>
      <span className="flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <UserRoundX className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-muted-foreground">Deleted account</span>
        <span className="mt-0.5 block truncate text-sm text-muted-foreground">
          If they come back within 30 days, so does this Duo.
        </span>
      </span>
    </div>
  );
}
