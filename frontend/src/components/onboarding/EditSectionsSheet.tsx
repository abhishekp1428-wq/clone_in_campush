import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, X } from "lucide-react";
import { EDIT_SECTIONS } from "@/config/onboarding";
import type { OnboardingStepKey } from "@/types";

interface EditSectionsSheetProps {
  open: boolean;
  onClose: () => void;
  /** Jump to a question; answers stay intact. */
  onPick: (step: OnboardingStepKey) => void;
}

/** "Edit your profile" sheet on the preview step. */
export function EditSectionsSheet({ open, onClose, onPick }: EditSectionsSheetProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center"
        >
          <div className="absolute inset-0 bg-black/40" onClick={onClose} />
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-sections-title"
            className="relative z-10 w-full max-w-md rounded-t-[1.8rem] bg-background px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border" />
            <div className="flex items-center justify-between">
              <h2 id="edit-sections-title" className="font-display text-xl">
                Edit your profile
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-card ring-1 ring-border"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-app-52 overflow-y-auto">
              {EDIT_SECTIONS.map((section) => (
                <button
                  key={section.step}
                  type="button"
                  onClick={() => onPick(section.step)}
                  className="flex w-full items-center justify-between border-b border-border px-1 py-3.5 text-left transition last:border-0 hover:bg-muted/40"
                >
                  <span className="text-sm font-medium">{section.label}</span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
