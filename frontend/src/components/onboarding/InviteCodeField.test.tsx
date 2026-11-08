import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { engagementService } from "@/services";
import { ApiError } from "@/services/api";
import { InviteCodeField } from "./InviteCodeField";

afterEach(() => vi.restoreAllMocks());

describe("the friend's code at the end of sign-up", () => {
  it("stays folded away until asked for", () => {
    render(<InviteCodeField />);
    expect(screen.getByRole("button", { name: "Got a code from a friend?" })).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("applies a code and says what it gave", async () => {
    const redeem = vi.spyOn(engagementService, "redeem").mockResolvedValue(3);
    render(<InviteCodeField />);
    fireEvent.click(screen.getByRole("button", { name: "Got a code from a friend?" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "k7q2mx" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText(/\+3 swaps added/)).toBeTruthy();
    expect(redeem).toHaveBeenCalledWith("K7Q2MX");
  });

  it("shows the server's reason when a code is refused", async () => {
    vi.spyOn(engagementService, "redeem").mockRejectedValue(
      new ApiError({
        kind: "http",
        status: 404,
        code: "invite_code_not_found",
        title: "That code doesn't match anyone. Check it and try again.",
      }),
    );
    render(<InviteCodeField />);
    fireEvent.click(screen.getByRole("button", { name: "Got a code from a friend?" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "ZZZZZZ" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/doesn't match anyone/);
  });
});
