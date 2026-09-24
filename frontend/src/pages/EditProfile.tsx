import { ArrowLeft, Plus } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { PhotoGrid } from "@/components/onboarding/PhotoGrid";
import { UsernameField } from "@/components/onboarding/UsernameField";
import { AddOwn } from "@/components/ui/AddOwn";
import { Pill } from "@/components/ui/Bits";
import { useToast } from "@/components/ui/use-toast";
import { COLLEGES, NEARBY_CITIES } from "@/config/campus";
import {
  CAMPUS_LOCATIONS,
  CAMPUS_RHYTHMS,
  CUSTOM_ANSWER_COPY,
  CUSTOM_INTENT_COPY,
  graduationYearOptions,
  HANGOUTS,
  INTENTS,
  LIMITS,
  MULTI_SELECT_STEPS,
  ONBOARDING_INTERESTS,
  ONBOARDING_VIBES,
  PROGRAMS,
  PROMPT_SET_1,
  PROMPT_SET_2,
  semestersForYear,
  YEARS,
  type CustomAnswerCopy,
} from "@/config/onboarding";
import { PROFILE_PHOTO_CHOICES } from "@/data/demoPhotos";
import { useCustomOptions } from "@/hooks/useCustomOptions";
import { cleanCustomAnswer, toPromptQuestion } from "@/lib/customAnswers";
import { sanitizeCity, sanitizeDisplayName } from "@/lib/onboarding";
import { useApp } from "@/state/useApp";
import type { Prompt, UserProfile } from "@/types";

// Edit profile uses the same answer lists as onboarding, so Discover, Duo and
// shared context always compare like with like.
const BIO_LIMIT = LIMITS.bio;
const MAX_PROMPTS = 3;
const PROMPT_BANK: readonly string[] = [...PROMPT_SET_1, ...PROMPT_SET_2];
/** The prompt menu's "Write your own…" entry. */
const WRITE_OWN = "__write_own__";

type ListField = "interests" | "vibes" | "campusRhythm" | "firstHangout";

const LIST_SECTIONS: readonly {
  field: ListField;
  title: string;
  options: readonly string[];
  max: number;
  copy: CustomAnswerCopy;
}[] = [
  { field: "interests", title: "Interests", options: ONBOARDING_INTERESTS, max: MULTI_SELECT_STEPS.interests.max, copy: CUSTOM_ANSWER_COPY.interests },
  { field: "vibes", title: "Vibe", options: ONBOARDING_VIBES, max: MULTI_SELECT_STEPS.vibes.max, copy: CUSTOM_ANSWER_COPY.vibes },
  { field: "campusRhythm", title: "Campus rhythm", options: CAMPUS_RHYTHMS, max: MULTI_SELECT_STEPS.rhythm.max, copy: CUSTOM_ANSWER_COPY.rhythm },
  { field: "firstHangout", title: "Ideal first hangout", options: HANGOUTS, max: MULTI_SELECT_STEPS.hangout.max, copy: CUSTOM_ANSWER_COPY.hangout },
];

/** Score recomputed on save: a base, plus credit for each well-filled section (capped). */
function scoreCompleteness(profile: UserProfile): number {
  return Math.min(
    98,
    60 +
      (profile.photos.length >= 2 ? 12 : 0) +
      (profile.bio.length > 40 ? 12 : 0) +
      (profile.interests.length >= 4 ? 8 : 0) +
      (profile.prompts.length ? 6 : 0),
  );
}

/** Prompts as saved: written questions tidied, ones left without a question dropped. */
function tidyPrompts(prompts: readonly Prompt[]): Prompt[] {
  return prompts.flatMap((prompt) => {
    const q = cleanCustomAnswer(prompt.q);
    return q ? [{ q: toPromptQuestion(q), a: prompt.a }] : [];
  });
}

const SECTION_HEADING =
  "text-xs font-semibold uppercase tracking-wider text-muted-foreground";

interface PillChoicesProps {
  options: readonly string[];
  chosen: readonly string[];
  /** Picks (or, for lists, toggles) an option. */
  onPick: (value: string) => void;
  /** Given, the row ends with an "Add your own" field. */
  copy?: CustomAnswerCopy;
  maxLength?: number;
}

/** A row of pills, including the student's own answers, ending with "Add your own". */
function PillChoices({
  options,
  chosen,
  onPick,
  copy,
  maxLength = LIMITS.customOption,
}: PillChoicesProps) {
  const list = useCustomOptions(options, chosen);
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {list.options.map((option) => (
        <Pill
          key={option}
          size="sm"
          active={chosen.includes(option)}
          onClick={() => onPick(option)}
        >
          {option}
        </Pill>
      ))}
      {copy && (
        <AddOwn
          size="sm"
          label="Add your own"
          fieldLabel={copy.fieldLabel}
          placeholder={copy.placeholder}
          maxLength={maxLength}
          onAdd={(value) => {
            const option = list.resolve(value);
            if (!chosen.includes(option)) onPick(option);
            return null;
          }}
        />
      )}
    </div>
  );
}

export default function EditProfile() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { currentUser, updateCurrentUser } = useApp();
  const [form, setForm] = useState<UserProfile | null>(currentUser);
  /** True while the username is being checked, or is taken. */
  const [usernameBlocked, setUsernameBlocked] = useState(false);
  if (!form) return null;

  const set = (changes: Partial<UserProfile>) =>
    setForm((f) => (f ? { ...f, ...changes } : f));

  const toggle = (key: ListField, value: string, max: number) =>
    setForm((f) => {
      if (!f) return f;
      const list = f[key];
      if (list.includes(value)) {
        return { ...f, [key]: list.filter((x) => x !== value) };
      }
      if (list.length >= max) return f;
      return { ...f, [key]: [...list, value] };
    });

  const updatePrompt = (index: number, changes: Partial<Prompt>) =>
    set({
      prompts: form.prompts.map((prompt, i) =>
        i === index ? { ...prompt, ...changes } : prompt,
      ),
    });

  const save = () => {
    const profile = {
      ...form,
      prompts: tidyPrompts(form.prompts),
      city: form.city.trim(),
      // Words left over from before they picked one of ours aren't their answer.
      customIntention: form.intention === "custom" ? cleanCustomAnswer(form.customIntention) : "",
    };
    updateCurrentUser({ ...profile, completeness: scoreCompleteness(profile) });
    toast({ title: "Profile updated", description: "Your changes are saved." });
    navigate(ROUTES.profile);
  };

  const nextPrompt: string = PROMPT_BANK[form.prompts.length % PROMPT_BANK.length] ?? "";

  return (
    <div className="min-h-app bg-background">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/[0.97] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          onClick={() => navigate(ROUTES.profile)}
          aria-label="Back to profile"
          className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-card"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display text-lg">Edit profile</h1>
        <button
          type="button"
          onClick={save}
          disabled={
            usernameBlocked || form.name.trim().length < 2 || form.city.trim().length < 2
          }
          className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background transition-opacity tap disabled:opacity-40"
        >
          Save
        </button>
      </div>

      <div className="mx-auto max-w-md px-4 py-5">
        {/* Photos */}
        <h2 className={SECTION_HEADING}>Photos</h2>
        <PhotoGrid
          photos={form.photos}
          onChange={(photos) => set({ photos })}
          pool={PROFILE_PHOTO_CHOICES}
          className="mt-3"
        />

        {/* Bio */}
        <h2 className={`mt-6 ${SECTION_HEADING}`}>Bio</h2>
        <textarea
          value={form.bio}
          onChange={(e) => set({ bio: e.target.value.slice(0, BIO_LIMIT) })}
          rows={4}
          aria-label="Bio"
          className="mt-2 w-full resize-none rounded-2xl border border-border bg-card px-4 py-3 text-base outline-none focus:border-foreground"
        />
        <div className="mt-1 text-right text-xs text-muted-foreground">
          {form.bio.length}/{BIO_LIMIT}
        </div>

        {/* You */}
        <h2 className={`mt-6 ${SECTION_HEADING}`}>You</h2>
        <div className="mt-2 space-y-4">
          <div>
            <span className="text-sm font-medium">Name</span>
            <input
              value={form.name}
              onChange={(e) => set({ name: sanitizeDisplayName(e.target.value) })}
              aria-label="Your name"
              className="mt-2 w-full rounded-2xl border border-border bg-card px-4 py-3 text-base outline-none focus:border-foreground"
            />
          </div>
          <div>
            <span className="text-sm font-medium">Username</span>
            <UsernameField
              value={form.username}
              name={form.name}
              onChange={(username) => set({ username })}
              onBlockedChange={setUsernameBlocked}
            />
          </div>
        </div>

        {/* Basics */}
        <h2 className={`mt-6 ${SECTION_HEADING}`}>College & course</h2>
        <div className="mt-2 space-y-4">
          <div>
            <span className="text-sm font-medium">College</span>
            <PillChoices
              options={COLLEGES}
              chosen={[form.college]}
              onPick={(college) => set({ college })}
              copy={CUSTOM_ANSWER_COPY.college}
            />
          </div>
          <div>
            <span className="text-sm font-medium">Program</span>
            <PillChoices
              options={PROGRAMS}
              chosen={[form.program]}
              onPick={(program) => set({ program })}
              copy={CUSTOM_ANSWER_COPY.program}
            />
          </div>
          <div>
            <span className="text-sm font-medium">Year</span>
            <PillChoices
              options={YEARS}
              chosen={[form.year]}
              onPick={(year) =>
                set({
                  year,
                  // Semesters belong to a year; drop one that no longer fits.
                  semester: semestersForYear(year).includes(form.semester)
                    ? form.semester
                    : "",
                })
              }
              copy={CUSTOM_ANSWER_COPY.year}
            />
          </div>
          <div>
            <span className="text-sm font-medium">Semester</span>
            <PillChoices
              options={semestersForYear(form.year)}
              chosen={[form.semester]}
              onPick={(semester) => set({ semester })}
            />
          </div>
          <div>
            <span className="text-sm font-medium">Graduating in</span>
            <PillChoices
              options={graduationYearOptions()}
              chosen={[form.graduationYear]}
              onPick={(graduationYear) => set({ graduationYear })}
            />
          </div>
        </div>

        <h2 className={`mt-6 ${SECTION_HEADING}`}>Where you're based</h2>
        <div className="mt-2 space-y-4">
          <div>
            <span className="text-sm font-medium">City</span>
            <input
              value={form.city}
              onChange={(e) => set({ city: sanitizeCity(e.target.value) })}
              aria-label="City"
              autoComplete="address-level2"
              className="mt-2 w-full rounded-2xl border border-border bg-card px-4 py-3 text-base outline-none focus:border-foreground"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {NEARBY_CITIES.map((city) => (
                <Pill
                  key={city}
                  size="sm"
                  active={form.city.trim().toLowerCase() === city.toLowerCase()}
                  onClick={() => set({ city })}
                >
                  {city}
                </Pill>
              ))}
            </div>
          </div>
          <div>
            <span className="text-sm font-medium">
              Campus location{" "}
              <span className="font-normal text-muted-foreground">· optional</span>
            </span>
            <PillChoices
              options={CAMPUS_LOCATIONS}
              chosen={[form.campusLocation]}
              // Tapping the chosen one again clears it: it's optional.
              onPick={(campusLocation) =>
                set({ campusLocation: campusLocation === form.campusLocation ? "" : campusLocation })
              }
              copy={CUSTOM_ANSWER_COPY.campusLocation}
            />
          </div>
        </div>

        <h2 className={`mt-6 ${SECTION_HEADING}`}>Looking for</h2>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Looking for">
          {INTENTS.map((intent) => (
            <Pill
              key={intent.id}
              size="sm"
              active={form.intention === intent.id}
              onClick={() => set({ intention: intent.id })}
            >
              {intent.label}
            </Pill>
          ))}
          {form.customIntention.trim() !== "" && (
            <Pill
              size="sm"
              active={form.intention === "custom"}
              onClick={() => set({ intention: "custom" })}
              className="max-w-full"
            >
              <span className="block truncate">“{form.customIntention.trim()}”</span>
            </Pill>
          )}
          <AddOwn
            size="sm"
            label={form.customIntention.trim() ? "Say it differently" : "Say it your way"}
            fieldLabel={`${CUSTOM_INTENT_COPY.title} — what brings you here`}
            placeholder={CUSTOM_INTENT_COPY.placeholder}
            maxLength={LIMITS.customIntent}
            onAdd={(value) => {
              set({ intention: "custom", customIntention: value });
              return null;
            }}
          />
        </div>

        {LIST_SECTIONS.map((section) => (
          <div key={section.field}>
            <h2 className={`mt-6 ${SECTION_HEADING}`}>
              {section.title}
              <span className="ml-1.5 font-normal normal-case tracking-normal">
                · up to {section.max}
              </span>
            </h2>
            <PillChoices
              options={section.options}
              chosen={form[section.field]}
              onPick={(value) => toggle(section.field, value, section.max)}
              copy={section.copy}
            />
          </div>
        ))}

        {/* Prompts */}
        <h2 className={`mt-6 ${SECTION_HEADING}`}>Prompts</h2>
        <div className="mt-2 space-y-3">
          {form.prompts.map((prompt, i) => (
            <div key={i} className="rounded-2xl bg-card p-4 ring-1 ring-border">
              {PROMPT_BANK.includes(prompt.q) ? (
                <select
                  value={prompt.q}
                  onChange={(e) =>
                    updatePrompt(i, { q: e.target.value === WRITE_OWN ? "" : e.target.value })
                  }
                  aria-label="Prompt question"
                  className="min-h-11 w-full bg-transparent font-display text-base outline-none"
                >
                  {PROMPT_BANK.map((question) => (
                    <option key={question} value={question}>
                      {question}
                    </option>
                  ))}
                  <option value={WRITE_OWN}>Write your own…</option>
                </select>
              ) : (
                <div className="flex items-center gap-3">
                  <input
                    autoFocus={prompt.q === ""}
                    value={prompt.q}
                    onChange={(e) =>
                      updatePrompt(i, { q: e.target.value.slice(0, LIMITS.customPrompt) })
                    }
                    placeholder={CUSTOM_ANSWER_COPY.prompt.placeholder}
                    aria-label={CUSTOM_ANSWER_COPY.prompt.fieldLabel}
                    className="min-w-0 flex-1 bg-transparent font-display text-base outline-none placeholder:text-muted-foreground/70"
                  />
                  <button
                    type="button"
                    onClick={() => updatePrompt(i, { q: PROMPT_BANK[0] ?? "" })}
                    className="min-h-11 shrink-0 px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    Pick one
                  </button>
                </div>
              )}
              <textarea
                value={prompt.a}
                onChange={(e) => updatePrompt(i, { a: e.target.value })}
                rows={2}
                aria-label="Prompt answer"
                className="mt-2 w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-base outline-none focus:border-foreground"
              />
              <button
                type="button"
                onClick={() =>
                  set({ prompts: form.prompts.filter((_, idx) => idx !== i) })
                }
                className="mt-1 inline-flex min-h-11 items-center text-xs font-medium text-destructive"
              >
                Remove prompt
              </button>
            </div>
          ))}
          {form.prompts.length < MAX_PROMPTS && (
            <button
              type="button"
              onClick={() =>
                set({ prompts: [...form.prompts, { q: nextPrompt, a: "" }] })
              }
              className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border py-3 text-sm font-medium text-muted-foreground hover:border-foreground/30"
            >
              <Plus className="h-4 w-4" /> Add prompt
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={save}
          className="mt-8 mb-10 w-full rounded-full bg-foreground py-4 text-sm font-semibold text-background tap"
        >
          Save changes
        </button>
      </div>
    </div>
  );
}
