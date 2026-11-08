import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/services/api";
import { adminService } from "./adminClient";
import AdminPortal from "./AdminPortal";

afterEach(() => vi.restoreAllMocks());

describe("the console behind its password prompt", () => {
  it("shows a stranger who cancelled the prompt nothing but a line", async () => {
    // The prompt's 401 has no problem body, so the client files it as http_error.
    vi.spyOn(adminService, "current").mockRejectedValue(
      new ApiError({ kind: "http", status: 401, code: "http_error", title: "The request failed." }),
    );
    render(<AdminPortal />);

    expect(await screen.findByText("This page is private.")).toBeTruthy();
    expect(screen.queryByLabelText(/authenticator code/i)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the operator the sign-in form once past the prompt", async () => {
    vi.spyOn(adminService, "current").mockResolvedValue(null);
    render(<AdminPortal />);

    expect(await screen.findByText("Operator address")).toBeTruthy();
  });
});
