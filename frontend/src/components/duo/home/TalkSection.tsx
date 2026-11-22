import { ArrowRight, Send } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { ourQuestion } from "@/lib/activities";
import { formatListTime } from "@/lib/date";
import { lastMessageOf } from "@/lib/duo";
import { cn } from "@/lib/utils";
import type { Duo, DuoParticipant, OurQuestionsRun } from "@/types";
import { SectionHead, TEXT_ACTION } from "./SectionHead";

interface TalkSectionProps {
  duo: Duo;
  partner: DuoParticipant;
  typing: boolean;
  now: number;
  /** Campus Memories wait, like the Campus room did, until you've done something together. */
  memories: boolean;
  onOpenChat: () => void;
  onQuestion: (from: HTMLElement | null) => void;
  onMemory: (from: HTMLElement | null) => void;
}

/**
 * Talk: the last thing said, somewhere to write, and tonight's question. Its
 * links are sentences, and wrap like them at large text (TEXT_ACTION doesn't).
 */
export function TalkSection({ duo, partner, typing, now, memories, onOpenChat, onQuestion, onMemory }: TalkSectionProps) {
  const last = lastMessageOf(duo);
  const unread = duo.conversation.unread;
  const mine = last?.from === "me";
  const meta = typing
    ? `${partner.name} is typing…`
    : last
      ? [mine ? "You" : partner.name, formatListTime(last.time, now), unread > 0 ? `${unread} new` : null]
          .filter(Boolean)
          .join(" · ")
      : null;

  return (
    <section>
      <SectionHead
        title="Talk"
        action={
          last ? (
            <button type="button" onClick={onOpenChat} className={cn(TEXT_ACTION, "text-[0.906rem]")}>
              Open chat
            </button>
          ) : undefined
        }
      />
      <div className="mx-5">
        {last ? (
          <div className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
            <p
              className={cn(
                "line-clamp-3 max-w-[84%] px-3.5 py-2.5 text-[0.969rem] leading-[1.35]",
                // Your own words look as they do in the chat.
                mine
                  ? "rounded-[18px_18px_6px_18px] bg-foreground text-background"
                  : "rounded-[18px_18px_18px_6px] bg-muted text-foreground",
              )}
            >
              {last.text || <span className="italic">This message was deleted</span>}
            </p>
            {/* Not a live region: it carries a clock time and would be read out again and again. */}
            <p className="mt-1.5 text-[0.8125rem] text-muted-foreground">{meta}</p>
          </div>
        ) : (
          <p className="px-2 pt-1 text-center text-[0.9375rem] leading-[1.45] text-muted-foreground">
            <span className="mb-0.5 block font-title text-[1.03rem] text-foreground">Nothing said yet.</span>
            <span className="block">Start with something better than "hey".</span>
          </p>
        )}

        <button
          type="button"
          onClick={onOpenChat}
          className="field-paper mt-3 flex min-h-12 w-full items-center justify-between gap-3 rounded-full px-[18px] text-left text-base"
        >
          <span className="min-w-0 truncate text-muted-foreground">Write to {partner.name}…</span>
          <Send className="h-[18px] w-[18px] shrink-0 text-primary-ink" aria-hidden />
        </button>

        <TonightsQuestion duo={duo} partnerName={partner.name} onQuestion={onQuestion} />
        {memories && <MemoryLine onMemory={onMemory} />}
      </div>
    </section>
  );
}

/** The open Questions run, if there is one: the question on the table tonight. */
function openQuestion(duo: Duo): OurQuestionsRun | undefined {
  return duo.runs.find((run): run is OurQuestionsRun => run.kind === "our_questions" && run.status !== "completed");
}

function TonightsQuestion({
  duo,
  partnerName,
  onQuestion,
}: {
  duo: Duo;
  partnerName: string;
  onQuestion: (from: HTMLElement | null) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const run = openQuestion(duo);
  const question = run ? ourQuestion(run.questionId) : undefined;
  const link = (label: ReactNode) => (
    <button ref={ref} type="button" onClick={() => onQuestion(ref.current)} className={cn(TEXT_ACTION, "whitespace-normal")}>
      {label}
    </button>
  );

  if (!run || !question) {
    return (
      <div className="mt-[22px] border-t border-border pt-4">
        <p className="font-title text-[1.125rem] leading-[1.3]">One real question, answered by both of you</p>
        <p className="mt-1.5 text-[0.875rem] text-muted-foreground">
          {link(
            <>
              Answer tonight's question <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden />
            </>,
          )}
        </p>
      </div>
    );
  }

  const status =
    run.status === "readyToReveal" ? (
      <>You both answered. {link("See both answers")}</>
    ) : run.status === "waitingForPartner" ? (
      `You answered. Waiting for ${partnerName}.`
    ) : run.partnerAnswered ? (
      <>
        {partnerName} answered. {link("Answer to see theirs")}
      </>
    ) : (
      link("Answer it")
    );

  return (
    <div className="mt-[22px] border-t border-border pt-4">
      <p className="font-title text-[1.125rem] leading-[1.3]">{question.text}</p>
      <p className="mt-1.5 text-[0.875rem] text-muted-foreground">Tonight's question · {status}</p>
    </div>
  );
}

function MemoryLine({ onMemory }: { onMemory: (from: HTMLElement | null) => void }) {
  return (
    <p className="mt-3 text-[0.875rem]">
      <button type="button" onClick={(event) => onMemory(event.currentTarget)} className={cn(TEXT_ACTION, "whitespace-normal")}>
        Share a campus memory <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden />
      </button>
    </p>
  );
}
