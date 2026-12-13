import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Music,
  Pencil,
  RotateCw,
  Send,
  Smile,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { useToast } from "@/components/ui/use-toast";
import { describeError } from "@/services/api";
import { chatLock, useChatLock } from "@/state/chatLock";
import { duoPath, duoRoomPath } from "@/app/routes";
import { DuoAvatars } from "@/components/duo/DuoAvatars";
import { MessageActionsSheet } from "@/components/duo/MessageActionsSheet";
import { TypingBubble } from "@/components/duo/TypingBubble";
import { useDuoContext } from "@/components/duo/duoContext";
import { Photo } from "@/components/ui/Photo";
import { CAN_GO_BACK, useBackNavigation } from "@/hooks/useBackNavigation";
import { useMusicPlayer } from "@/hooks/useMediaPlayers";
import { formatMessageTime } from "@/lib/date";
import { editOpen, seenLabel, ticksFor } from "@/lib/messageReceipt";
import { presenceLine } from "@/lib/duo";
import { SPRING } from "@/lib/motion";
import type { SharedSignal } from "@/lib/sharedContext";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import type { ConversationSummary, Message, MessageReactionEmoji } from "@/types";

const EMOJIS = [
  "😊", "😂", "🥹", "😍", "😎", "🤔", "😅", "🙌",
  "✨", "🔥", "❤️", "👍", "☕", "🍜", "🎵", "📸",
] as const;

/** Reactions you can leave on a message. */
const REACTIONS: readonly MessageReactionEmoji[] = ["❤️", "😂", "✨", "👍"];

/** Longest message, in characters. */
/** The app's own ceiling. A plan may be shorter (Free is), and the server is
 *  where that number comes from — never a copy kept here. */
const MESSAGE_LIMIT = 500;
/** No key for this long and the student has paused: the dots go, as on WhatsApp. */
const TYPING_IDLE_MS = 2_500;
/** Closer to the end than this counts as at the end, so new messages follow. */
const NEAR_END_PX = 96;

/** Openers built from shared context, for an empty conversation. Never sent automatically. */
function openersFor(signals: readonly SharedSignal[]): string[] {
  const lines: string[] = [];
  for (const signal of signals) {
    const [value = ""] = signal.values;
    if (signal.kind === "hangout") lines.push(`${value} — where would we go first?`);
    if (signal.kind === "interests") lines.push(`How did you get into ${value.toLowerCase()}?`);
    if (signal.kind === "rhythm") lines.push("What's your favourite spot on campus right now?");
  }
  lines.push("What's been the best part of your week?");
  return [...new Set(lines)].slice(0, 3);
}

/** The conversation inside a Duo. There is no Messages tab: this lives here. */
export default function DuoChat() {
  const { duo, signals, partner, me, presence } = useDuoContext();
  const {
    sendMessage,
    retryMessage,
    setStarter,
    reactToMessage,
    openConversation,
    readConversation,
    sendTyping,
    stopTyping,
    isPartnerTyping,
    editMessage,
    deleteMessage,
    hideMessage,
    likeQuota,
  } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();
  const locked = useChatLock(duo.id);
  const reduce = useReducedMotion();
  const back = useBackNavigation(duoPath(duo.id));
  const player = useMusicPlayer();
  // The plan's ceiling when it has one (Free's is short on purpose), otherwise
  // the app's. The number is the server's; nothing here decides it.
  const charLimit = Math.min(likeQuota?.messageCharLimit ?? MESSAGE_LIMIT, MESSAGE_LIMIT);
  const [draft, setDraft] = useState("");
  const [showEmoji, setShowEmoji] = useState(false);
  const [picker, setPicker] = useState<string | null>(null);
  const [acting, setActing] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  // An edit on its way: nothing more is sent until the server has answered.
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const typing = isPartnerTyping(duo.id);
  const typingIdle = useRef<number | undefined>(undefined);
  const atEnd = useRef(true);
  const shownCount = useRef(0);

  const typed = (text: string) => {
    window.clearTimeout(typingIdle.current);
    if (!text.trim() || editing) {
      stopTyping(duo.id);
      return;
    }
    sendTyping(duo.id);
    typingIdle.current = window.setTimeout(() => stopTyping(duo.id), TYPING_IDLE_MS);
  };

  // Leaving with words in the box isn't still typing.
  useEffect(
    () => () => {
      window.clearTimeout(typingIdle.current);
      stopTyping(duo.id);
    },
    [duo.id, stopTyping],
  );

  // "Seen 4m ago" goes stale on its own, so the clock has to move.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // The conversation is the server's: load it when the chat opens.
  useEffect(() => {
    openConversation(duo.id).catch(() => undefined); // offline: what's here stays; a reconnect re-reads
  }, [duo.id, openConversation]);

  // Whatever arrives while the chat is in front of the student has been read.
  useEffect(() => {
    const read = () => {
      if (document.visibilityState === "visible") readConversation(duo.id);
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [duo.id, duo.messages.length, readConversation]);
  const openers = useMemo(() => openersFor(signals), [signals]);
  const lastMine = [...duo.messages].reverse().find((m) => m.from === "me");

  // New messages and the dots follow the conversation, unless the student has
  // scrolled back to read: that stays put, except for what they sent themselves.
  const lastFrom = duo.messages.at(-1)?.from;
  useEffect(() => {
    const list = listRef.current;
    const count = duo.messages.length;
    const added = count - shownCount.current;
    shownCount.current = count;
    if (!list || !(atEnd.current || (added > 0 && lastFrom === "me"))) return;
    // A page arriving at once lands at the end; it isn't something happening.
    list.scrollTo({ top: list.scrollHeight, behavior: reduce || added > 1 ? "auto" : "smooth" });
  }, [duo.messages.length, lastFrom, typing, reduce]);

  // The refusal was about the plan, and the plan has changed: the words they
  // wrote are still here and should go now, without being retyped. This is the
  // whole point of keeping them — see `chatLock`.
  useEffect(() => {
    if (!locked || !likeQuota || likeQuota.planId === locked.planId) return;
    const waiting = locked.draft;
    chatLock.clear(duo.id);
    if (waiting.trim()) sendMessage(duo.id, waiting);
  }, [locked, likeQuota, duo.id, sendMessage]);

  const send = () => {
    const text = draft.trim();
    if (!text || saving) return;
    window.clearTimeout(typingIdle.current);
    stopTyping(duo.id);
    setShowEmoji(false);
    if (editing) {
      // The edit stays open with its words until the server takes them: a refusal
      // (on Free, a phone number, or a message already read) mustn't cost the words.
      setSaving(true);
      editMessage(duo.id, editing.id, text).then(
        () => {
          setEditing(null);
          setDraft("");
        },
        (error: unknown) => toast({ title: "Couldn't change it", description: describeError(error) }),
      ).finally(() => setSaving(false));
      return;
    }
    sendMessage(duo.id, text);
    setDraft("");
  };

  const cancelEdit = () => {
    setEditing(null);
    setDraft("");
  };

  /** Runs one of the message actions, saying so plainly if it doesn't work. */
  const attempt = (work: Promise<void>, whenItFails: string) => {
    void work.catch((error: unknown) => {
      toast({ title: whenItFails, description: describeError(error) });
    });
  };

  const fillDraft = (text: string) => {
    setDraft(text);
    inputRef.current?.focus();
  };

  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter while an IME is composing confirms the composition; don't send then.
    if (event.key === "Enter" && !event.nativeEvent.isComposing) send();
  };

  return (
    <div className="flex h-app flex-col">
      <header className="flex shrink-0 items-center gap-2.5 border-b border-border/70 bg-background/80 px-3 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={back}
          aria-label="Back to your Duo"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-card"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        {/* Who you are talking to, and one tap to see who that is — the thing
            everyone reaches for mid-conversation, and until now the only way
            back to it was leaving the chat and hunting for it. */}
        <button
          type="button"
          onClick={() => navigate(`${duoPath(duo.id)}?view=profile`, { state: CAN_GO_BACK })}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full py-0.5 pr-2 text-left transition hover:bg-card"
        >
          <Photo src={partner.photo} alt="" frameClassName="h-10 w-10 shrink-0 rounded-full" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.95rem] font-semibold">{partner.name}</span>
            <span className="block truncate text-xs text-muted-foreground" aria-live="polite">
              {typing ? (
                <span className="font-medium text-success">typing…</span>
              ) : (
                presenceLine(presence, partner.name)
              )}
            </span>
          </span>
        </button>
        {player.playing && (
          <button
            type="button"
            onClick={() => navigate(duoRoomPath(duo.id, "music"), { state: CAN_GO_BACK })}
            className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary/10 px-2.5 text-[0.77rem] font-semibold text-primary-ink"
          >
            <Music className="h-3.5 w-3.5" aria-hidden /> Playing
          </button>
        )}
      </header>

      <div
        ref={listRef}
        className="no-scrollbar flex-1 overflow-y-auto overscroll-contain px-4 py-5"
        role="log"
        aria-label={`Conversation with ${partner.name}`}
        onClick={() => setPicker(null)}
        onScroll={(event) => {
          const list = event.currentTarget;
          atEnd.current = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_END_PX;
        }}
      >
        <div className="flex min-h-full flex-col">
          {duo.messages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center pb-6 text-center">
              <DuoAvatars
                partnerPhoto={partner.photo}
                partnerName={partner.name}
                viewerPhoto={me.photo}
                size={64}
                overlap={16}
              />
              <p className="mt-5 max-w-[16rem] font-display text-[1.3rem] leading-snug">
                Start with something more interesting than 'hey'.
              </p>
              <ul className="mt-5 flex w-full max-w-xs flex-col gap-2">
                {openers.map((line) => (
                  <li key={line}>
                    <button
                      type="button"
                      onClick={() => fillDraft(line)}
                      className="min-h-11 w-full rounded-2xl bg-card px-4 py-2.5 text-left text-sm ring-1 ring-border transition hover:ring-primary/40"
                    >
                      {line}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ol className="space-y-2">
              <AnimatePresence initial={false}>
                {duo.messages.map((message) => (
                  <MessageBubble
                    key={message.id}
                    message={message}
                    showReceipt={message.id === lastMine?.id}
                    conversation={duo.conversation}
                    now={now}
                    pickerOpen={picker === message.id}
                    onOpenPicker={(id) => setPicker((current) => (current === id ? null : id))}
                    onReact={(emoji) => {
                      reactToMessage(duo.id, message.id, emoji);
                      setPicker(null);
                    }}
                    onRetry={() => retryMessage(duo.id, message.id)}
                    onHold={() => {
                      setPicker(null);
                      setActing(message);
                    }}
                  />
                ))}
              </AnimatePresence>
            </ol>
          )}
          {/* Outside the list, so the very first conversation shows it too. */}
          <TypingBubble name={partner.name} show={typing} />
        </div>
      </div>

      <AnimatePresence>
        {duo.starter && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="mx-3 mb-2 flex items-center gap-2.5 rounded-2xl bg-accent py-2 pl-3.5 pr-1.5"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-gold" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.85rem] text-plum">{duo.starter.context}</span>
              <button
                type="button"
                onClick={() => duo.starter && fillDraft(duo.starter.text)}
                className="min-h-7 text-[0.8rem] font-semibold text-foreground"
              >
                Ask about it →
              </button>
            </span>
            <button
              type="button"
              onClick={() => setStarter(duo.id, null)}
              aria-label="Dismiss suggestion"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-background/60"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showEmoji && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="shrink-0 overflow-hidden border-t border-border bg-card"
          >
            <div className="grid grid-cols-8 gap-1 p-2.5">
              {EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setDraft((text) => (text + emoji).slice(0, charLimit))}
                  aria-label={`Add ${emoji}`}
                  className="flex h-11 items-center justify-center rounded-xl text-2xl transition hover:bg-muted"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {locked ? (
        /* The plan closed this conversation. No box to type into: a composer
           that cannot send is worse than saying so plainly. */
        <div
          role="status"
          className="shrink-0 border-t border-border bg-background px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center"
        >
          <p className="font-title text-[1.05rem] leading-tight">{locked.message}</p>
          {locked.detail && (
            <p className="mt-1 text-sm text-muted-foreground">{locked.detail}</p>
          )}
          {locked.draft.trim() && (
            /* Their words are not lost. Saying so is what turns the refusal
               from a wall into a toll gate: it sends itself once the plan
               allows it, and they do not have to type it twice. */
            <p className="mx-auto mt-3 max-w-xs rounded-2xl bg-card px-3.5 py-2.5 text-left text-sm italic leading-snug text-muted-foreground ring-1 ring-border">
              “{locked.draft}”
              <span className="mt-1 block text-[0.72rem] not-italic">
                Waiting to send.
              </span>
            </p>
          )}
          <button
            type="button"
            onClick={() => navigate(ROUTES.plan)}
            className="mt-3.5 min-h-11 w-full max-w-xs rounded-full bg-foreground px-6 text-sm font-semibold text-background tap"
          >
            See plans
          </button>
        </div>
      ) : (
      <>
      {editing && (
        <div className="flex shrink-0 items-center gap-2 border-t border-border bg-card px-4 py-2">
          <Pencil className="h-3.5 w-3.5 shrink-0 text-primary-ink" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-xs">
            <span className="font-semibold">Editing</span>{" "}
            <span className="text-muted-foreground">{editing.text}</span>
          </span>
          <button
            type="button"
            onClick={cancelEdit}
            aria-label="Stop editing"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {charLimit < MESSAGE_LIMIT && (
        /* Silently cutting someone off mid-word reads as a broken keyboard.
           Shown only where the limit is short enough to reach by accident. */
        <p className="shrink-0 px-5 pt-1.5 text-right text-[0.7rem] tabular-nums text-muted-foreground">
          {draft.length}/{charLimit}
        </p>
      )}
      <div className="flex shrink-0 items-center gap-2 border-t border-border bg-background px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => setShowEmoji((shown) => !shown)}
          aria-label={showEmoji ? "Hide emoji" : "Add emoji"}
          aria-expanded={showEmoji}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-card"
        >
          <Smile className="h-5 w-5" />
        </button>
        <input
          ref={inputRef}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value.slice(0, charLimit));
            typed(event.target.value);
          }}
          onKeyDown={handleKey}
          placeholder={editing ? "Edit your message…" : "Message…"}
          aria-label={`Message ${partner.name}`}
          maxLength={charLimit}
          enterKeyHint="send"
          className="field-paper min-h-11 min-w-0 flex-1 rounded-full px-4 text-base font-medium outline-hidden ring-0 ring-border transition focus:ring-foreground/30"
        />
        <button
          type="button"
          onClick={send}
          disabled={!draft.trim() || saving}
          aria-label="Send message"
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition tap",
            draft.trim() ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
          )}
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
      </>
      )}

      <MessageActionsSheet
        message={acting}
        editable={
          acting === null || editOpen(acting, duo.conversation, likeQuota?.messageCharLimit != null)
        }
        onClose={() => setActing(null)}
        onEdit={(message) => {
          setEditing(message);
          setDraft(message.text);
          inputRef.current?.focus();
        }}
        onDeleteForEveryone={(message) =>
          attempt(deleteMessage(duo.id, message.id), "Couldn't delete it")
        }
        onDeleteForMe={(message) => attempt(hideMessage(duo.id, message.id), "Couldn't hide it")}
      />
    </div>
  );
}

/** A press this long opens the actions instead of the reaction picker. */
const HOLD_MS = 450;

function MessageBubble({
  message,
  showReceipt,
  conversation,
  now,
  pickerOpen,
  onOpenPicker,
  onReact,
  onRetry,
  onHold,
}: {
  message: Message;
  showReceipt: boolean;
  conversation: ConversationSummary;
  now: number;
  pickerOpen: boolean;
  onOpenPicker: (id: string) => void;
  onReact: (emoji: MessageReactionEmoji) => void;
  onRetry: () => void;
  onHold: () => void;
}) {
  const mine = message.from === "me";
  const failed = message.status === "failed";
  const held = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  const startHold = () => {
    held.current = false;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      held.current = true;
      onHold();
    }, HOLD_MS);
  };
  const endHold = () => window.clearTimeout(timer.current);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const ticks = ticksFor(message, conversation.partnerDeliveredUpTo);
  const seen = seenLabel(message, conversation.partnerReadUpTo, conversation.partnerReadAt, now);
  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={cn("relative flex flex-col", mine ? "items-end" : "items-start")}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          // A long press already opened the actions; don't also react.
          if (held.current) return;
          if (!message.deleted) onOpenPicker(message.id);
        }}
        onPointerDown={message.deleted ? undefined : startHold}
        onPointerUp={endHold}
        onPointerLeave={endHold}
        onPointerCancel={endHold}
        onContextMenu={(event) => event.preventDefault()}
        // Tapping reacts; a long press opens the rest. What "the rest" is
        // depends on whose message it is — only your own can be edited or taken
        // back — so the name must not offer someone else's message for changing.
        aria-label={
          message.deleted
            ? "Deleted message"
            : mine
              ? `React to or change “${message.text}”`
              : `React to “${message.text}”`
        }
        className={cn(
          "max-w-[78%] whitespace-pre-wrap wrap-break-word rounded-2xl px-3.5 py-2.5 text-left text-[0.93rem] leading-relaxed transition-shadow",
          mine ? "rounded-br-md bg-foreground text-background" : "rounded-bl-md bg-card ring-1 ring-border",
          failed && "opacity-60",
          pickerOpen && "ring-2 ring-primary/40",
        )}
      >
        {message.deleted ? (
          <span className="italic opacity-70">This message was deleted</span>
        ) : (
          message.text
        )}
        <span
          className={cn(
            "mt-0.5 block text-right text-[0.75rem]",
            mine ? "text-background/55" : "text-muted-foreground",
          )}
        >
          {message.editedAt !== null && !message.deleted && "edited · "}
          {formatMessageTime(message.time)}
          {mine && ticks !== "none" && (
            <span className="ml-1 inline-flex align-middle" aria-hidden>
              {ticks === "delivered" ? (
                <CheckCheck className="h-3 w-3" />
              ) : (
                <Check className="h-3 w-3" />
              )}
            </span>
          )}
        </span>
      </button>

      {message.reactions.length > 0 && (
        <span className={cn("-mt-1.5 flex gap-0.5", mine ? "mr-1" : "ml-1")}>
          {message.reactions.map((reaction) => (
            <motion.span
              key={`${reaction.from}-${reaction.emoji}`}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING.snap}
              className="rounded-full bg-card px-1.5 py-0.5 text-[0.77rem] shadow-xs ring-1 ring-border"
            >
              {reaction.emoji}
            </motion.span>
          ))}
        </span>
      )}

      <AnimatePresence>
        {pickerOpen && (
          <motion.span
            initial={{ opacity: 0, y: 6, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={SPRING.snap}
            className={cn(
              "z-10 mt-1 flex gap-1 rounded-full bg-card p-1 shadow-lg ring-1 ring-border",
              mine ? "self-end" : "self-start",
            )}
          >
            {REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onReact(emoji);
                }}
                aria-label={`React ${emoji}`}
                className="flex h-9 w-9 items-center justify-center rounded-full text-lg transition hover:bg-muted"
              >
                {emoji}
              </button>
            ))}
          </motion.span>
        )}
      </AnimatePresence>

      {mine && failed ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 inline-flex min-h-8 items-center gap-1 text-[0.79rem] font-medium text-destructive"
        >
          <RotateCw className="h-3 w-3" aria-hidden /> Couldn't send. Tap to retry
        </button>
      ) : (
        showReceipt && (
          <span className="mt-1 text-[0.75rem] text-muted-foreground">
            {message.status === "sending"
              ? "Sending…"
              : /* "Seen" only once they really have; otherwise the ticks say it. */
                (seen ?? (ticks === "delivered" ? "Delivered" : "Sent"))}
          </span>
        )
      )}
    </motion.li>
  );
}
