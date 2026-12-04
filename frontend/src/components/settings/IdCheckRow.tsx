import { BadgeCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Row } from "@/components/settings/Row";
import { idCheckService } from "@/services";
import type { IdCheck } from "@/services/idcheck/IdCheckService";

/**
 * Which card proved the student, and that it was checked.
 *
 * Cards are checked the moment they're sent, and nobody reaches Settings
 * without one approved, so this only confirms it. A card whose validity
 * ends sends the student back to the card check on its own.
 */
export function IdCheckRow() {
  const [check, setCheck] = useState<IdCheck | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    idCheckService
      .status(controller.signal)
      .then(setCheck)
      .catch(() => undefined); // nothing to act on here: the row simply isn't shown
    return () => controller.abort();
  }, []);

  if (check === null || check.status !== "approved") return null;
  return (
    <Row
      icon={BadgeCheck}
      label={check.kind === "library_card" ? "Library card" : "College ID"}
      sub="Checked and confirmed"
    />
  );
}
