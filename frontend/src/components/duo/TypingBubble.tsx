import { AnimatePresence, motion } from "framer-motion";

/**
 * Three dots in the shape of the other person's next message, where that message
 * is about to land. It shares their bubble's fill and corner, so when the words
 * arrive they read as the same thing arriving.
 *
 * The dots run on CSS, off the main thread: a keyboard is open and a list may be
 * scrolling while this plays. The entrance is short because it can happen many
 * times in one conversation.
 */
export function TypingBubble({ name, show }: { name: string; show: boolean }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key="typing"
          initial={{ opacity: 0, transform: "translateY(0.375rem) scale(0.96)" }}
          animate={{ opacity: 1, transform: "translateY(0rem) scale(1)" }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          className="mt-2 flex origin-bottom-left justify-start"
          role="status"
          aria-label={`${name} is typing`}
        >
          <span className="flex h-10 items-center gap-[0.3rem] rounded-2xl rounded-bl-md bg-card px-[0.95rem] ring-1 ring-border">
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
