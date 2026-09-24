import { AnimatePresence, motion } from "framer-motion";
import { UserPlus, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { GoogleIcon } from "@/components/brand/GoogleIcon";
import { GOOGLE_DEMO_ACCOUNTS } from "@/data/googleDemoAccounts";

const AVATAR_COLORS = ["#1a73e8", "#188038", "#e37400"] as const;
const LOOKS_LIKE_EMAIL = /.+@.+\..+/;

const initials = (name: string) =>
  name
    .split(" ")
    .map((word) => word[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();

interface GoogleOAuthPopupProps {
  open: boolean;
  onSelect: (email: string) => void;
  onUseAnother: (email: string) => void;
  onClose: () => void;
}

// Simulated Google account window — styled like Google's own OAuth popup.
// When a real Google OAuth client is wired up later, this component is the
// single place to replace with the provider's account flow.
export function GoogleOAuthPopup({
  open,
  onSelect,
  onUseAnother,
  onClose,
}: GoogleOAuthPopupProps) {
  const [anotherOpen, setAnotherOpen] = useState(false);
  const [customEmail, setCustomEmail] = useState("");

  useEffect(() => {
    if (open) {
      setAnotherOpen(false);
      setCustomEmail("");
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const valid = LOOKS_LIKE_EMAIL.test(customEmail.trim());

  const submitAnother = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (valid) onUseAnother(customEmail.trim().toLowerCase());
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-end justify-center"
        >
          <div className="absolute inset-0 bg-black/40" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label="Choose an account to continue to Campus Crush"
            className="relative m-4 mb-[max(1.5rem,env(safe-area-inset-bottom))] w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full text-[#5f6368] transition hover:bg-black/5"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="pt-1">
              <GoogleIcon className="h-6 w-6" />
              <h2 className="mt-3 text-[1.35rem] font-normal text-[#202124]">
                Choose an account
              </h2>
              <p className="mt-1 text-sm text-[#5f6368]">
                to continue to{" "}
                <span className="font-medium text-[#202124]">Campus Crush</span>
              </p>
            </div>

            <div className="mt-3">
              {GOOGLE_DEMO_ACCOUNTS.map((account, i) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => onSelect(account.email)}
                  className="flex w-full items-center gap-3 rounded-xl px-2.5 py-3 text-left transition hover:bg-black/5 focus-visible:outline-none focus-visible:bg-black/5"
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                    style={{ background: AVATAR_COLORS[i % AVATAR_COLORS.length] }}
                  >
                    {initials(account.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-[#202124]">
                      {account.name}
                    </span>
                    <span className="block truncate text-xs text-[#5f6368]">
                      {account.email}
                    </span>
                  </span>
                </button>
              ))}

              {anotherOpen ? (
                <div className="mt-1 rounded-xl px-2.5 py-2">
                  <p className="text-xs text-[#5f6368]">
                    Sign in with another Google account
                  </p>
                  <form
                    noValidate
                    onSubmit={submitAnother}
                    className="mt-1.5 flex gap-2"
                  >
                    <input
                      value={customEmail}
                      onChange={(e) => setCustomEmail(e.target.value)}
                      type="email"
                      placeholder="you@gmail.com"
                      aria-label="Google account email"
                      className="min-w-0 flex-1 rounded-lg border border-black/15 px-3 py-2 text-base text-[#202124] outline-none focus:border-[#1a73e8]"
                    />
                    <button
                      type="submit"
                      disabled={!valid}
                      className={`rounded-lg px-4 text-sm font-medium transition ${
                        valid
                          ? "bg-[#1a73e8] text-white hover:brightness-110"
                          : "bg-black/10 text-[#5f6368]"
                      }`}
                    >
                      Next
                    </button>
                  </form>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAnotherOpen(true)}
                  className="flex w-full items-center gap-3 rounded-xl px-2.5 py-3 text-left text-sm text-[#5f6368] transition hover:bg-black/5"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/5 text-[#5f6368]">
                    <UserPlus className="h-4 w-4" />
                  </span>
                  Use another account
                </button>
              )}
            </div>

            <p className="mt-3 border-t border-black/10 pt-3 text-center text-[0.66rem] leading-relaxed text-[#5f6368]">
              Prototype — a simulated Google window with fictional demo
              accounts.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
