import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChatRequests } from "./ChatRequests";

const waiting = vi.fn();
const answer = vi.fn();
const navigate = vi.fn();

vi.mock("@/services", () => ({
  chatRequestService: {
    waiting: (...args: unknown[]) => waiting(...args),
    answer: (...args: unknown[]) => answer(...args),
  },
}));
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...(actual as Record<string, unknown>), useNavigate: () => navigate };
});

const REQUEST = {
  id: "r1",
  from: { publicId: "p1", name: "Meera Joshi", photoUrl: null },
  text: "that was fun, chai sometime?",
  createdAt: 1,
};

function open() {
  render(
    <MemoryRouter>
      <ChatRequests onAccepted={vi.fn()} />
    </MemoryRouter>,
  );
}

describe("people asking to chat", () => {
  beforeEach(() => {
    waiting.mockReset();
    answer.mockReset();
    navigate.mockReset();
  });

  it("shows who asked and what they wrote", async () => {
    waiting.mockResolvedValue([REQUEST]);
    open();
    expect(await screen.findByText("Meera Joshi")).toBeInTheDocument();
    expect(screen.getByText("that was fun, chai sometime?")).toBeInTheDocument();
  });

  it("opens the Duo on a yes", async () => {
    waiting.mockResolvedValue([REQUEST]);
    answer.mockResolvedValue("duo-7");
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Chat with Meera/ }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith("r1", true));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/duo/duo-7/chat"));
  });

  it("says nothing to anybody on a no", async () => {
    // Being turned down is not news the other person is owed: the row simply
    // disappears, and nothing is navigated to.
    waiting.mockResolvedValue([REQUEST]);
    answer.mockResolvedValue(null);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "No thanks" }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith("r1", false));
    await waitFor(() => expect(screen.queryByText("Meera Joshi")).not.toBeInTheDocument());
    expect(navigate).not.toHaveBeenCalled();
  });

  it("takes up no room when nobody has asked", async () => {
    waiting.mockResolvedValue([]);
    const { container } = render(
      <MemoryRouter>
        <ChatRequests onAccepted={vi.fn()} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(waiting).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("stays quiet when the list cannot load", async () => {
    // The conversations below are what the student came for; a failed request
    // list is not worth a screenful of error.
    waiting.mockRejectedValue(new Error("offline"));
    const { container } = render(
      <MemoryRouter>
        <ChatRequests onAccepted={vi.fn()} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(waiting).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
