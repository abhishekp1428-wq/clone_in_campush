import { render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DiscoveryProfile, ProfileId } from "@/types";
import { ProfileDetail } from "./ProfileDetail";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

/** jsdom has no ResizeObserver; the photo gallery only needs one to exist. */
class StillFrame {
  observe(): void {
    return undefined;
  }
  unobserve(): void {
    return undefined;
  }
  disconnect(): void {
    return undefined;
  }
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", StillFrame);
});

const kavya: DiscoveryProfile = {
  id: "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d" as ProfileId,
  name: "Kavya",
  username: "kavya",
  age: 20,
  college: "MITS Gwalior",
  city: "Gwalior",
  campusLocation: "",
  bio: "",
  prompts: [],
  photos: [],
  thumbnails: [],
  interests: [],
  vibes: [],
  campusRhythm: [],
  intention: "slow_burn",
  customIntention: "",
  firstHangout: [],
  verified: true,
};

/** The longest name the app takes, as one word. */
const LONGEST = "Venkatasubramanianarasimharajuvarupetala";

describe("the profile's name", () => {
  it("wraps inside its row when it's one long word, so the age and badge stay on screen", () => {
    expect(LONGEST).toHaveLength(40);
    render(<ProfileDetail open profile={{ ...kavya, name: LONGEST }} signals={[]} actions={false} onClose={vi.fn()} />);
    const name = screen.getByText(`${LONGEST},`);
    // A flex child can shrink below its word only with min-w-0, and only `anywhere` lets that word break to fit.
    expect(name).toHaveClass("min-w-0", "[overflow-wrap:anywhere]");
    // At large text (the row under 16rem) the age and badge may drop a line, so the name has the whole row.
    expect(name.parentElement).toHaveClass("flex", "group-data-[narrow]/name:flex-wrap");
    expect(name.parentElement?.parentElement).toHaveClass("group/name");
  });
});
