import type { ReactNode } from "react";

/** Plain centred words on the board, with at most one action. */
export function Notice({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
      <p className="text-balance font-title text-xl text-paper" role="status">
        {title}
      </p>
      {body && <p className="mt-2 max-w-[30ch] text-pretty text-sm text-paper/80">{body}</p>}
      {children}
    </div>
  );
}

const WORDS = {
  busy: {
    title: "Your camera is busy.",
    body: "Close any other app that's using the camera, then try again.",
  },
  missing: {
    title: "We couldn't find a camera.",
    body: "The check needs a front camera. Try again, or finish signing up on your phone.",
  },
} as const;

/** A camera that couldn't be opened for a reason other than a refusal (that's CameraDenied). */
export function CameraTrouble({ status, onRetry }: { status: "busy" | "missing"; onRetry: () => void }) {
  const { title, body } = WORDS[status];
  return (
    <Notice title={title} body={body}>
      <button
        type="button"
        onClick={onRetry}
        className="mt-6 min-h-11 rounded-full bg-paper px-7 text-sm font-semibold text-ink transition hover:bg-white tap"
      >
        Try again
      </button>
    </Notice>
  );
}
