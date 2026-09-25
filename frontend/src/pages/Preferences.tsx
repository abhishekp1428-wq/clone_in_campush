import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { ROUTES } from "@/app/routes";
import { FilterFields } from "@/components/discovery/FilterFields";
import { useToast } from "@/components/ui/use-toast";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { describeError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { DiscoveryPreferences } from "@/types";

/** Who Discover shows. The same settings as Discover's filter sheet, plus "Show me". */
export default function Preferences() {
  const { toast } = useToast();
  const { preferences, updatePreferences } = useApp();
  const [draft, setDraft] = useState<DiscoveryPreferences>(preferences);
  const back = useBackNavigation(ROUTES.profile);

  const [saving, setSaving] = useState(false);
  const save = () => {
    if (saving) return;
    setSaving(true);
    updatePreferences(draft).then(
      () => {
        toast({ title: "Preferences saved" });
        back();
      },
      (error: unknown) => {
        setSaving(false);
        toast({ title: "Couldn't save your preferences", description: describeError(error) });
      },
    );
  };

  return (
    <div className="min-h-app bg-background">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/[0.97] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          onClick={back}
          aria-label="Back to profile"
          className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-card"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display text-lg">Discovery preferences</h1>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          aria-busy={saving}
          className="min-h-10 rounded-full bg-foreground px-4 text-sm font-semibold text-background tap disabled:opacity-60"
        >
          Save
        </button>
      </div>

      <div className="mx-auto max-w-md px-4 py-5">
        <p className="mb-6 text-sm text-muted-foreground">
          Discover only shows people from your campus. Leave a group empty to include
          anyone.
        </p>
        <FilterFields value={draft} onChange={setDraft} includeGender />
        <button
          type="button"
          onClick={save}
          className="mt-8 mb-10 min-h-14 w-full rounded-full bg-foreground text-sm font-semibold text-background tap"
        >
          Save preferences
        </button>
      </div>
    </div>
  );
}
