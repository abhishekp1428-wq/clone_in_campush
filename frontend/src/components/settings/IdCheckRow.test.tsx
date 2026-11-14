import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IdCheckRow } from "./IdCheckRow";

const status = vi.fn();

vi.mock("@/services", () => ({
  idCheckService: { status: (signal?: AbortSignal) => status(signal) },
}));

vi.mock("@/components/signup/IdCardStep", () => ({
  IdCardStep: () => <p>send a card</p>,
}));

const check = (overrides: Record<string, unknown> = {}) => ({
  status: "pending",
  kind: "college_id",
  reason: null,
  submittedAt: 1,
  decidedAt: null,
  ...overrides,
});

describe("where the college ID stands", () => {
  it("says it is being looked at", async () => {
    status.mockResolvedValue(check());
    render(<IdCheckRow />);
    expect(await screen.findByText(/someone is looking at it/)).toBeInTheDocument();
  });

  it("gives the operator's reason and a way to send another", async () => {
    // A person reads the card hours later, so this is the only place the
    // answer can land. A refusal with no way back is a dead end.
    status.mockResolvedValue(check({ status: "rejected", reason: "The name is cut off." }));
    render(<IdCheckRow />);

    const row = await screen.findByRole("button", { name: /College ID/ });
    expect(screen.getByText("The name is cut off.")).toBeInTheDocument();
    fireEvent.click(row);
    await waitFor(() => expect(screen.getByText("send a card")).toBeInTheDocument());
  });

  it("shows nothing for an account that never sent one", async () => {
    status.mockResolvedValue(check({ status: "none", kind: null, submittedAt: null }));
    const { container } = render(<IdCheckRow />);
    await waitFor(() => expect(status).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("does not offer to resend one that was accepted", async () => {
    status.mockResolvedValue(check({ status: "approved", decidedAt: 2 }));
    render(<IdCheckRow />);
    expect(await screen.findByText("Checked and confirmed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /College ID/ })).not.toBeInTheDocument();
  });
});
