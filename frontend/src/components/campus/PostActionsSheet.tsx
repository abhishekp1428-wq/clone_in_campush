import { Flag, Trash2 } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { firstName } from "@/lib/campus";
import type { CampusPost, CampusReportReason } from "@/services";

const REPORT_REASONS: readonly { reason: CampusReportReason; label: string }[] = [
  { reason: "inappropriate", label: "It's inappropriate or explicit" },
  { reason: "harassment", label: "It's harassment or hate" },
  { reason: "fake_or_spam", label: "It's fake or spam" },
  { reason: "other", label: "Something else" },
];

interface PostActionsSheetProps {
  post: CampusPost | null;
  onClose: () => void;
  onDelete: (post: CampusPost) => void;
  onReport: (post: CampusPost, reason: CampusReportReason) => void;
}

/** "···" on a post: delete your own, or report someone else's. */
export function PostActionsSheet({ post, onClose, onDelete, onReport }: PostActionsSheetProps) {
  const mine = post?.mine ?? false;
  return (
    <BottomSheet
      open={post !== null}
      onClose={onClose}
      title={mine ? "Your post" : "Report this post"}
    >
      {post && mine ? (
        <>
          <p className="text-sm text-muted-foreground">
            Deleting takes it off the feed for everyone, now instead of when the day is up.
          </p>
          <button
            type="button"
            onClick={() => onDelete(post)}
            className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-destructive text-sm font-semibold text-white tap"
          >
            <Trash2 className="h-4 w-4" aria-hidden /> Delete post
          </button>
        </>
      ) : post ? (
        <>
          <p className="text-sm text-muted-foreground">
            What's wrong with it? You won't see {firstName(post.author.name)}'s posts again, and
            our moderators take it from here.
          </p>
          <ul className="mt-3 space-y-2">
            {REPORT_REASONS.map(({ reason, label }) => (
              <li key={reason}>
                <button
                  type="button"
                  onClick={() => onReport(post, reason)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-card px-4 text-left text-sm font-medium ring-1 ring-border transition-colors hover:bg-muted"
                >
                  <Flag className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </BottomSheet>
  );
}
