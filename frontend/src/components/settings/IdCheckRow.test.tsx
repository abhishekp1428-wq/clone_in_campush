import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IdCheckRow } from "./IdCheckRow";

const status = vi.fn();

vi.mock("@/services", () => ({
  idCheckService: { status: (signal?: AbortSignal) => status(signal) },
}));

const check = (overrides: Record<string, unknown> = {}) => ({
  status: "approved",
  kind: "college_id",
  reason: null,
  message: null,
  submittedAt: 1,
  decidedAt: 2,
  ...overrides,
});

describe("which card proved the student", () => {
  it("confirms the college ID was checked", async () => {
    status.mockResolvedValue(check());
    render(<IdCheckRow />);
    expect(await screen.findByText("College ID")).toBeInTheDocument();
    expect(screen.getByText("Checked and confirmed")).toBeInTheDocument();
  });

  it("names a library card as one", async () => {
    status.mockResolvedValue(check({ kind: "library_card" }));
    render(<IdCheckRow />);
    expect(await screen.findByText("Library card")).toBeInTheDocument();
  });

  it("says nothing when there's no approved card to confirm", async () => {
    status.mockResolvedValue(check({ status: "none", kind: null }));
    const { container } = render(<IdCheckRow />);
    await waitFor(() => expect(status).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
