import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/services/api";
import { DeleteAccountSheet } from "./DeleteAccountSheet";

describe("deleting the account", () => {
  it("does nothing until the word is typed", () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(<DeleteAccountSheet open onClose={vi.fn()} onDelete={onDelete} />);
    const button = screen.getByRole("button", { name: "Delete my account" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "dele" } });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("says what goes and what the law keeps, before anything happens", () => {
    render(<DeleteAccountSheet open onClose={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText(/can't be undone/)).toBeInTheDocument();
    expect(screen.getByText(/payment records, without your name/)).toBeInTheDocument();
    expect(screen.getByText(/saved for 30 days/)).toBeInTheDocument();
    expect(screen.getByText(/Log in again before then/)).toBeInTheDocument();
  });

  it("deletes once confirmed, in any case", () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(<DeleteAccountSheet open onClose={vi.fn()} onDelete={onDelete} />);
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "delete" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    expect(onDelete).toHaveBeenCalledWith("delete");
  });

  it("shows why it couldn't, and keeps the account", async () => {
    const onDelete = vi.fn().mockRejectedValue(
      new ApiError({
        kind: "http",
        status: 503,
        code: "deletion_unavailable",
        title: "We couldn't delete your photos just now.",
      }),
    );
    render(<DeleteAccountSheet open onClose={vi.fn()} onDelete={onDelete} />);
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
