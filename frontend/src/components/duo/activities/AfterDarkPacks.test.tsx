import { render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { Duo, NeverHaveIEverRun, ProfileId, WhoMoreLikelyRun } from "@/types";
import { LikelyAfterDarkGame } from "./LikelyGame";
import { NeverAfterDarkGame } from "./NeverGame";
import type { ActivityScreenProps } from "./types";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

const handle: { run: WhoMoreLikelyRun | NeverHaveIEverRun | undefined } = { run: undefined };
const asked: string[] = [];
vi.mock("./useRun", () => ({
  useRun: (_duo: Duo, kind: string) => {
    asked.push(kind);
    return { ...handle, error: null, limit: null, busy: false, answer: vi.fn(), end: vi.fn(), restart: vi.fn() };
  },
}));
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter: vi.fn() }) }));

const base = {
  id: "run-1",
  status: "inProgress" as const,
  startedBy: "me" as const,
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
  ended: false,
  version: 1,
  moment: null,
  partnerAnswered: [] as string[],
  rounds: [],
  sealed: [],
};

const duo: Duo = newDuo("duo-1", "p" as ProfileId, 1);

function props(): ActivityScreenProps {
  return {
    duo,
    profile: {} as ActivityScreenProps["profile"],
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    live: false,
    onClose: vi.fn(),
    onTalk: vi.fn(),
  };
}

describe("the After Dark packs", () => {
  it("ask Who's More Likely with the card the run carries", () => {
    asked.length = 0;
    handle.run = {
      ...base,
      kind: "who_more_likely_after_dark",
      questionIds: ["wmlad-03"],
      prompts: { "wmlad-03": "plan a surprise and give it away by accident" },
    };
    render(<LikelyAfterDarkGame {...props()} />);
    expect(screen.getByText("Who's more likely to plan a surprise and give it away by accident?")).toBeInTheDocument();
    expect(asked).toContain("who_more_likely_after_dark");
  });

  it("ask Never Have I Ever with the card the run carries", () => {
    asked.length = 0;
    handle.run = {
      ...base,
      kind: "never_have_i_ever_after_dark",
      questionIds: ["nhiad-01"],
      prompts: { "nhiad-01": "had a crush on someone in my own class" },
    };
    render(<NeverAfterDarkGame {...props()} />);
    expect(screen.getByText("Never have I ever had a crush on someone in my own class")).toBeInTheDocument();
    expect(asked).toContain("never_have_i_ever_after_dark");
  });
});
