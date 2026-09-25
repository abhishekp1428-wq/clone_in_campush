import { AnimatePresence, motion } from "framer-motion";
import { BadgeCheck, ChevronDown, GraduationCap } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Rise } from "@/components/motion/Rise";
import { COLLEGES } from "@/config/campus";
import {
  CUSTOM_ANSWER_COPY,
  graduationYearOptions,
  PROGRAMS,
  semestersForYear,
  suggestedGraduationYear,
  YEARS,
} from "@/config/onboarding";
import { cn } from "@/lib/utils";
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
  const [collegeOpen, setCollegeOpen] = useState(false);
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

  // "Verified" only for the college the server verified for this student.
  const verified = data.college === college.name;

  return (
    <div className="mt-6 space-y-6">
      <Section
        label="College"
        index={0}
        hint={
          verified ? (
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> Verified
            </span>
          ) : undefined
        }
      >
        <button
          type="button"
          onClick={() => setCollegeOpen((open) => !open)}
          aria-expanded={collegeOpen}
          className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-colors duration-200 hover:border-foreground/30"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary-ink">
            <GraduationCap className="h-[1.1rem] w-[1.1rem]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.95rem] font-semibold">
              {data.college || "Choose your college"}
            </span>
            <span className="block text-xs text-muted-foreground">
              {verified ? "From your college email" : "Tap to change"}
            </span>
          </span>
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300",
              collegeOpen && "rotate-180",
            )}
            aria-hidden
          />
        </button>
        <AnimatePresence initial={false}>
          {collegeOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.28 }}
              className="overflow-hidden"
            >
              <div className="pt-2.5">
                <ChipGrid
                  options={COLLEGES}
                  value={data.college}
                  onChange={(college) => {
                    onPatch({ college });
                    if (college !== "") setCollegeOpen(false);
                  }}
                  copy={CUSTOM_ANSWER_COPY.college}
                  clearable={false}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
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
