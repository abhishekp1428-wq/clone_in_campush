import { AnimatePresence, motion } from "framer-motion";
import { BadgeCheck, GraduationCap } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Rise } from "@/components/motion/Rise";
import {
  CUSTOM_ANSWER_COPY,
  graduationYearOptions,
  PROGRAMS,
  semestersForYear,
  suggestedGraduationYear,
  YEARS,
} from "@/config/onboarding";
import { useSignedInUser } from "@/state/useApp";
import type { OnboardingData } from "@/types";
import { ChipGrid, ChipRow, FieldLabel } from "./controls";

interface StudyStepProps {
  data: OnboardingData;
  onPatch: (patch: Partial<OnboardingData>) => void;
}

function Section({
  label,
  hint,
  index,
  children,
}: {
  label: string;
  hint?: ReactNode;
  index: number;
  children: ReactNode;
}) {
  return (
    <Rise index={index}>
      <FieldLabel hint={hint}>{label}</FieldLabel>
      <div className="mt-2.5">{children}</div>
    </Rise>
  );
}

/**
 * Everything about where someone studies, on one screen: campus, course, year,
 * semester and when they finish. The lists narrow as answers come in — picking a
 * year leaves two semesters to choose from, and suggests the graduation year —
 * so five questions still feel like one.
 */
export function StudyStep({ data, onPatch }: StudyStepProps) {
  const { college } = useSignedInUser();
  // Once they've picked a graduation year themselves, stop suggesting one.
  const graduationChosen = useRef(false);
  const semesters = semestersForYear(data.year);
  const suggestion = suggestedGraduationYear(data.year);

  const pickYear = (year: string) => {
    const patch: Partial<OnboardingData> = { year };
    // The old semester may not exist in this year any more.
    if (!semestersForYear(year).includes(data.semester)) patch.semester = "";
    if (!graduationChosen.current) patch.graduationYear = suggestedGraduationYear(year);
    onPatch(patch);
  };

  return (
    <div className="mt-6 space-y-6">
      <Section
        label="College"
        index={0}
        hint={
          // The college the server verified for this student; it isn't an answer.
          <span className="inline-flex items-center gap-1 text-success">
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> Verified
          </span>
        }
      >
        <div className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary-ink">
            <GraduationCap className="h-[1.1rem] w-[1.1rem]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.95rem] font-semibold">{college.name}</span>
            <span className="block text-xs text-muted-foreground">From the address you joined with</span>
          </span>
        </div>
      </Section>

      <Section label="Program" index={1}>
        <ChipGrid
          options={PROGRAMS}
          value={data.program}
          onChange={(program) => onPatch({ program })}
          copy={CUSTOM_ANSWER_COPY.program}
        />
      </Section>

      <Section label="Year" index={2}>
        <ChipRow
          options={YEARS}
          value={data.year}
          onChange={pickYear}
          copy={CUSTOM_ANSWER_COPY.year}
          size="sm"
        />
      </Section>

      <AnimatePresence initial={false}>
        {data.year !== "" && (
          <motion.div
            key="semester"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3 }}
            className="overflow-hidden"
          >
            <div className="space-y-6 pt-6">
              <Section
                label="Semester"
                index={0}
                hint={semesters.length === 2 ? "Which half?" : undefined}
              >
                <ChipRow
                  options={semesters}
                  value={data.semester}
                  onChange={(semester) => onPatch({ semester })}
                  size="sm"
                />
              </Section>

              <Section
                label="Graduating in"
                index={1}
                hint={
                  data.graduationYear !== "" && data.graduationYear === suggestion
                    ? "From your year"
                    : undefined
                }
              >
                <ChipRow
                  options={graduationYearOptions()}
                  value={data.graduationYear}
                  onChange={(graduationYear) => {
                    graduationChosen.current = graduationYear !== "";
                    onPatch({ graduationYear });
                  }}
                  size="sm"
                />
              </Section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {data.program !== "" && data.year !== "" && (
          <motion.p
            key="summary"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="rounded-2xl bg-muted/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground"
          >
            Your profile will say{" "}
            <span className="font-semibold text-foreground">
              {[data.program, data.year, data.semester].filter(Boolean).join(" · ")}
            </span>
            {data.graduationYear && (
              <>
                , class of{" "}
                <span className="font-semibold text-foreground">{data.graduationYear}</span>
              </>
            )}
            .
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
