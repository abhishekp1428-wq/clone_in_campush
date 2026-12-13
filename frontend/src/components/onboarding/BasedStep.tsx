import { AnimatePresence, motion } from "framer-motion";
import { MapPin, X } from "lucide-react";
import { Rise } from "@/components/motion/Rise";
import { FieldProblem } from "@/components/ui/FieldProblem";
import { CAMPUS_CITY, NEARBY_CITIES } from "@/config/campus";
import { CAMPUS_LOCATIONS, CUSTOM_ANSWER_COPY } from "@/config/onboarding";
import { type FieldProblems, sanitizeCity } from "@/lib/onboarding";
import { placeLine } from "@/lib/place";
import type { OnboardingData } from "@/types";
import { ChipRow, FieldLabel, MultiChip } from "./controls";

interface BasedStepProps {
  data: OnboardingData;
  problems: FieldProblems;
  onPatch: (patch: Partial<OnboardingData>) => void;
}

/**
 * "Where are you based?" — the city, already filled in with the campus's (most
 * students live there), and optionally where they stay around campus. The line
 * at the bottom shows exactly what their card will say.
 */
export function BasedStep({ data, problems, onPatch }: BasedStepProps) {
  const city = data.city.trim();
  const preview = placeLine(data.college, data.city, data.campusLocation);

  return (
    <div className="mt-6 space-y-6">
      <Rise index={0}>
        <FieldLabel
          hint={city.toLowerCase() === CAMPUS_CITY.toLowerCase() ? "Where your campus is" : undefined}
        >
          City
        </FieldLabel>
        <label className="mt-2.5 field-paper flex items-center gap-3 rounded-[0.9rem] border border-transparent px-4 py-3.5 transition-colors duration-200 focus-within:border-foreground">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary-ink">
            <MapPin className="h-[1.1rem] w-[1.1rem]" aria-hidden />
          </span>
          <input
            value={data.city}
            onChange={(event) => onPatch({ city: sanitizeCity(event.target.value) })}
            placeholder="Your city"
            aria-label="City"
            autoComplete="address-level2"
            enterKeyHint="done"
            className="min-w-0 flex-1 bg-transparent text-[1.05rem] outline-hidden placeholder:text-muted-foreground/60"
          />
          {data.city !== "" && (
            <button
              type="button"
              onClick={() => onPatch({ city: "" })}
              aria-label="Clear city"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </label>
        <FieldProblem problem={problems.city} />
        <div className="mt-2.5 flex flex-wrap gap-2" aria-label="Nearby cities">
          {NEARBY_CITIES.map((option) => (
            <MultiChip
              key={option}
              label={option}
              selected={city.toLowerCase() === option.toLowerCase()}
              onClick={() => onPatch({ city: option })}
              className="px-3.5 py-2 text-[0.82rem]"
            />
          ))}
        </div>
      </Rise>

      <Rise index={1}>
        <FieldLabel hint="Optional">Campus location</FieldLabel>
        <div className="mt-2.5">
          <ChipRow
            options={CAMPUS_LOCATIONS}
            value={data.campusLocation}
            onChange={(campusLocation) => onPatch({ campusLocation })}
            copy={CUSTOM_ANSWER_COPY.campusLocation}
            size="sm"
          />
        </div>
        <FieldProblem problem={problems.campusLocation} />
      </Rise>

      <AnimatePresence initial={false}>
        {city.length >= 2 && (
          <motion.p
            key="preview"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="rounded-2xl bg-muted/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground"
          >
            Your card will say <span className="font-semibold text-foreground">{preview}</span>.
            {data.campusLocation === "" && " Add where you stay if you'd like — or skip it."}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
