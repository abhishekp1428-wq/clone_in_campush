import { Loader2 } from "lucide-react";

/** A screen on its way: the spinner the app shows while the server says who is signed in, so one hands over to the next. */
export function ScreenLoading() {
  return (
    <div className="flex min-h-app items-center justify-center" role="status" aria-label="Loading">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
    </div>
  );
}
