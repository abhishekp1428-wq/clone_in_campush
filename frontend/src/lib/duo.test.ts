import { describe, expect, it } from "vitest";
import type {
  BookCricketRun,
  Duo,
  DuoActivityRun,
  DuoInvitation,
  OurQuestionsRun,
  StonePaperScissorsRun,
} from "@/types";
import { yourMoves } from "./duo";

const NOW = 10 * 60_000;
const base = { startedBy: "me", startedAt: 1, updatedAt: 1, completedAt: null, version: 1, moment: null } as const;
const spsRun = (id: string, over: Partial<StonePaperScissorsRun> = {}): StonePaperScissorsRun => ({
  ...base, id, kind: "stone_paper_scissors", status: "inProgress", rounds: [], score: { mine: 0, theirs: 0 },
  sealed: null, partnerThrew: false, winner: null, ...over,
});
const cricket = (id: string, over: Partial<BookCricketRun> = {}): BookCricketRun => ({
  ...base, id, kind: "book_cricket", status: "inProgress", batting: "them", innings: [], target: null, winner: null, ...over,
});
const sealed = (id: string, over: Partial<OurQuestionsRun> = {}): OurQuestionsRun => ({
  ...base, id, kind: "our_questions", status: "inProgress", questionId: "q", mine: null, theirs: null,
  partnerAnswered: false, ...over,
});
const invite = (over: Partial<DuoInvitation> = {}): DuoInvitation => ({
  id: "inv1", from: "them", room: "games", activity: "book_cricket", createdAt: NOW - 4 * 60_000,
  status: "pending", respondedAt: null, expiresAt: NOW + 1e6, ...over,
});
const duo = (runs: DuoActivityRun[] = [], invitations: DuoInvitation[] = []): Duo =>
  ({ runs, invitations, games: {} }) as unknown as Duo;

describe("yourMoves", () => {
  it("is empty when nothing is waiting", () => {
    expect(yourMoves(duo(), "Kavya", NOW)).toEqual([]);
  });
  it("leads with an incoming invitation", () => {
    const [first] = yourMoves(duo([spsRun("a", { partnerThrew: true })], [invite()]), "Kavya", NOW);
    expect(first).toEqual({
      kind: "invitation",
      title: "Kavya invited you to Book Cricket.",
      detail: "4m ago · waiting in the game",
      room: "games",
      activity: "book_cricket",
      invitationId: "inv1",
    });
  });
  it("names the room when the invitation has no game", () => {
    const [first] = yourMoves(duo([], [invite({ room: "music", activity: null })]), "Kavya", NOW);
    expect(first?.title).toBe("Kavya invited you to Music Room.");
    expect(first?.activity).toBeNull();
  });
  it("ignores invitations the viewer sent", () => {
    expect(yourMoves(duo([], [invite({ from: "me" })]), "Kavya", NOW)).toEqual([]);
  });
  it("lists a turn game where the other person has moved", () => {
    expect(yourMoves(duo([spsRun("a", { partnerThrew: true })]), "Kavya", NOW)).toEqual([
      { kind: "turn", title: "Your turn in Stone Paper Scissors", detail: "", room: "games", activity: "stone_paper_scissors" },
    ]);
  });
  it("lists a sealed game the other person answered as owed", () => {
    expect(yourMoves(duo([sealed("a", { partnerAnswered: true })]), "Kavya", NOW)).toEqual([
      { kind: "owed", title: "Kavya answered tonight's question", detail: "Answer to see theirs", room: "questions", activity: "our_questions" },
    ]);
  });
  it("lists the viewer's own in-progress runs as resume", () => {
    expect(yourMoves(duo([cricket("c")]), "Kavya", NOW)).toEqual([
      { kind: "resume", title: "Book Cricket · in progress", detail: "", room: "games", activity: "book_cricket" },
    ]);
  });
  it("orders invitation, then partner-moved, then resume, and caps at 3", () => {
    const runs = [cricket("c"), spsRun("a", { partnerThrew: true }), sealed("b", { partnerAnswered: true })];
    expect(yourMoves(duo(runs, [invite()]), "Kavya", NOW).map((m) => m.kind)).toEqual(["invitation", "turn", "owed"]);
    expect(yourMoves(duo(runs), "Kavya", NOW).map((m) => m.kind)).toEqual(["turn", "owed", "resume"]);
  });
  it("skips runs that are not in progress", () => {
    const d = duo([spsRun("a", { status: "waitingForPartner", partnerThrew: true }), spsRun("b", { status: "completed" })]);
    expect(yourMoves(d, "Kavya", NOW)).toEqual([]);
  });
});
