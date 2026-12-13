import { Eye, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { InlineError } from "@/components/ui/Feedback";
import { Photo } from "@/components/ui/Photo";
import { campusService, type PostViewers } from "@/services";
import { describeError } from "@/services/api";

/**
 * Who watched the author's story.
 *
 * Only ever shown to the author, which is the rule the like count already
 * follows. The count is the honest answer on every plan; the names are the
 * paid line, and when they are held back the sheet says so rather than
 * looking empty or broken.
 */
export function WhoWatched({ postId, onClose }: { postId: string | null; onClose: () => void }) {
  const navigate = useNavigate();
  const [seen, setSeen] = useState<PostViewers | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!postId) return;
    setSeen(null);
    setProblem(null);
    let alive = true;
    campusService
      .viewers(postId)
      .then((found) => alive && setSeen(found))
      .catch((error: unknown) => alive && setProblem(describeError(error)));
    return () => {
      alive = false;
    };
  }, [postId]);

  // The names are the paid line. The offer belongs in the sheet's footer,
  // where every other offer in the app is made, not in a panel inside the
  // body: a box around a sentence reads as heavy as the content itself.
  const named = seen !== null && seen.total > 0 && !seen.namesShown;

  return (
    <BottomSheet
      open={postId !== null}
      onClose={onClose}
      title="Who watched"
      footer={
        named ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate(ROUTES.plan);
            }}
            className="min-h-12 w-full rounded-full bg-primary text-sm font-semibold text-ink tap"
          >
            See plans
          </button>
        ) : undefined
      }
    >
      {problem ? (
        <InlineError title="Couldn't load that." detail={problem} />
      ) : seen === null ? (
        <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Counting…
        </p>
      ) : seen.total === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Nobody has watched this yet.
        </p>
      ) : (
        <>
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Eye className="h-4 w-4 text-primary-ink" aria-hidden />
            {seen.total} {seen.total === 1 ? "person" : "people"} watched
          </p>
          {seen.namesShown ? (
            <ul className="mt-3 space-y-2.5">
              {seen.people.map((person) => (
                <li key={person.publicId} className="flex items-center gap-3">
                  <Photo
                    src={person.photoUrl ?? undefined}
                    alt=""
                    loading="lazy"
                    frameClassName="h-10 w-10 shrink-0 rounded-full"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{person.name}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Crush shows you <span className="font-semibold text-foreground">who</span> they
              were.
            </p>
          )}
        </>
      )}
    </BottomSheet>
  );
}
