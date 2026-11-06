import { cn } from "@/lib/utils";
import { SectionHeader } from "../components/SectionHeader";
import { CONTAINER, SECTION_Y, SURFACE } from "../tokens";

/** What a Duo keeps. */
export function MomentsStory() {
  return (
    <section aria-labelledby="moments-title" className={cn(SURFACE.night.bg, SECTION_Y, "relative")}>
      <div className={CONTAINER}>
        <SectionHeader
          surface="night"
          align="center"
          title="Make little moments, not just messages."
          titleId="moments-title"
          lead="Every Duo keeps what you did together — in order, in plain words. No streaks, no scores. Just the evening you had."
        />
      </div>
    </section>
  );
}
