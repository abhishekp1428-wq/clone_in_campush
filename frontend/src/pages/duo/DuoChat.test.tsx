import { act, fireEvent, render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DuoContext } from "@/components/duo/duoContext";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { ApiError } from "@/services/api";
import { newDuo } from "@/state/duo/model";
import type { ConversationSummary, DiscoveryProfile, Duo, Message, ProfileId } from "@/types";
import DuoChat from "./DuoChat";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast }) }));

const app = {
  sendMessage: vi.fn(),
  retryMessage: vi.fn(),
  setStarter: vi.fn(),
  reactToMessage: vi.fn(),
  openConversation: vi.fn(async () => undefined),
  readConversation: vi.fn(),
  sendTyping: vi.fn(),
  stopTyping: vi.fn(),
  isPartnerTyping: () => false,
  editMessage: vi.fn(),
  deleteMessage: vi.fn(),
  hideMessage: vi.fn(),
  likeQuota: null as { messageCharLimit: number | null } | null,
};
vi.mock("@/state/useApp", () => ({ useApp: () => app }));

const NOW = Date.parse("2026-12-12T18:00:00Z");
const hi: Message = {
  id: "m1",
  clientId: "c1",
  seq: 1,
  from: "me",
  text: "hi",
  time: NOW,
  status: "sent",
  reactions: [],
  editedAt: null,
  deleted: false,
};

function context(conversation: Partial<ConversationSummary> = {}): DuoContext {
  const fresh = newDuo("duo-1", "p" as ProfileId, NOW);
  const duo: Duo = { ...fresh, messages: [hi], conversation: { ...fresh.conversation, ...conversation } };
  return {
    duo,
    profile: { id: "p", name: "Kavya" } as unknown as DiscoveryProfile,
    signals: [],
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    playback: {} as DuoContext["playback"],
    contentLoading: false,
    openRoom: vi.fn(),
  };
}

function open(conversation: Partial<ConversationSummary> = {}) {
  render(
    <MemoryRouter initialEntries={["/duo/duo-1/chat"]}>
      <Routes>
        <Route element={<Outlet context={context(conversation)} />}>
          <Route path="/duo/:duoId/chat" element={<DuoChat />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

/** Holds "hi" open, picks Edit, and writes `words` in its place. */
function editTo(words: string) {
  fireEvent.pointerDown(screen.getByRole("button", { name: /React to or change “hi/ }));
  act(() => void vi.advanceTimersByTime(500));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Message Kavya" }), { target: { value: words } });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  // jsdom lays nothing out, so it has no scrolling to do.
  Element.prototype.scrollTo = () => undefined;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.clearAllMocks();
  app.likeQuota = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("editing a message", () => {
  it("keeps the new words and the edit open when the server refuses them", async () => {
    app.editMessage.mockRejectedValue(
      new ApiError({
        kind: "http",
        status: 409,
        code: "message_edit_closed",
        title: "It's been seen, so it can't be changed now.",
      }),
    );
    open();
    editTo("hi, call me at 9876543210");
    await settle();
    expect(app.editMessage).toHaveBeenCalledWith("duo-1", "m1", "hi, call me at 9876543210");
    expect(toast).toHaveBeenCalledWith({
      title: "Couldn't change it",
      description: "It's been seen, so it can't be changed now.",
    });
    expect(screen.getByText("Editing")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message Kavya" })).toHaveValue("hi, call me at 9876543210");
  });

  it("closes the edit and clears the box once the server takes it", async () => {
    app.editMessage.mockResolvedValue(undefined);
    open();
    editTo("hi there");
    // Nothing to send twice while it's on its way.
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
    await settle();
    expect(screen.queryByText("Editing")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message Kavya" })).toHaveValue("");
    expect(toast).not.toHaveBeenCalled();
  });
});

describe("the actions on a message of yours", () => {
  /** Holds "hi" open and says whether Edit is on the sheet. */
  function editOffered(): boolean {
    fireEvent.pointerDown(screen.getByRole("button", { name: /React to or change “hi/ }));
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    return screen.queryByRole("button", { name: "Edit" }) !== null;
  }

  it("offers Edit on Free until the message is delivered, as the server does", () => {
    app.likeQuota = { messageCharLimit: 80 };
    open({ partnerDeliveredUpTo: 0 });
    expect(editOffered()).toBe(true);
  });

  it("leaves Edit out on Free once the second tick shows", () => {
    app.likeQuota = { messageCharLimit: 80 };
    open({ partnerDeliveredUpTo: 1 });
    expect(editOffered()).toBe(false);
  });

  it("leaves Edit out on Free once they have read it, where receipts show it", () => {
    app.likeQuota = { messageCharLimit: 80 };
    open({ partnerDeliveredUpTo: 1, partnerReadUpTo: 1 });
    expect(editOffered()).toBe(false);
  });

  it("keeps Edit on a paid plan whatever the ticks say", () => {
    app.likeQuota = { messageCharLimit: null };
    open({ partnerDeliveredUpTo: 1, partnerReadUpTo: 1 });
    expect(editOffered()).toBe(true);
  });
});
