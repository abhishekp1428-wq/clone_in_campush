import { BadgeCheck, EyeOff, ScanFace, ShieldCheck, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Reveal } from "../components/Reveal";
import { SectionHeader } from "../components/SectionHeader";
import { ANCHOR, CONTAINER, SECTION_Y, SURFACE } from "../tokens";

// Only what the app actually does. No "100% safe", no "zero fake profiles".
const PILLARS: readonly { icon: LucideIcon; title: string; line: string }[] = [
  {
    icon: BadgeCheck,
    title: "College verified",
    line: "Sign-up checks your college email, so this is your campus community.",
  },
  {
    icon: ScanFace,
    title: "Human verified",
    line: "A quick live check when you join helps keep profiles real.",
  },
  {
    icon: EyeOff,
    title: "Private preferences",
    line: "Some answers — like your red flags — are never shown on your profile.",
  },
  {
    icon: ShieldCheck,
    title: "You're in control",
    line: "Report or block anyone in a couple of taps, and Campus posts are gone after a day. Your Duo stays between the two of you.",
  },
];

export function Safety() {
  return (
    <section id="safety" aria-labelledby="safety-title" className={cn(SURFACE.day.bg, SECTION_Y, ANCHOR, "relative")}>
      <div className={cn(CONTAINER, "grid gap-12 sm:gap-14 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20")}>
        <SectionHeader
          surface="day"
          title="Real people. Your campus."
          titleId="safety-title"
          lead="Campus Crush is built around a community you're already part of — and you decide what you share."
        />
        <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          {PILLARS.map(({ icon: Icon, title, line }, i) => (
            <li key={title}>
              {/* Phones: icon beside the words; wider: icon above. */}
              <Reveal
                delay={(i % 2) * 0.08 + Math.floor(i / 2) * 0.12}
                className="flex h-full items-start gap-4 rounded-[1.4rem] bg-card p-5 ring-1 ring-border sm:block sm:rounded-[1.6rem] sm:p-6"
              >
                <Icon className="mt-0.5 h-6 w-6 shrink-0 text-primary-ink" aria-hidden />
                <span className="block sm:mt-5">
                  <span className="block text-lg font-semibold">{title}</span>
                  <span className="mt-1 block leading-relaxed text-muted-foreground sm:mt-1.5">{line}</span>
                </span>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
