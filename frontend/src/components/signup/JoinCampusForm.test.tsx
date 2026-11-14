import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { JoinCampusForm } from "./JoinCampusForm";

function form(overrides: Partial<Parameters<typeof JoinCampusForm>[0]> = {}) {
  const props = {
    email: "",
    onEmailChange: vi.fn(),
    phone: "",
    onPhoneChange: vi.fn(),
    onVerify: vi.fn(),
    sending: false,
    problem: null,
    google: null,
    onLogin: vi.fn(),
    ...overrides,
  };
  render(
    <MemoryRouter>
      <JoinCampusForm {...props} />
    </MemoryRouter>,
  );
  return props;
}

describe("the join screen", () => {
  it("asks for a college email without making it the only way in", () => {
    // A first-year whose college hasn't issued an address yet is exactly who
    // this screen used to turn away.
    form();
    expect(screen.getByLabelText("College email")).toBeInTheDocument();
    expect(screen.getByText(/gets you in straight away/)).toBeInTheDocument();
    expect(screen.getByText(/No college email yet\?/)).toBeInTheDocument();
  });

  it("offers a phone number, and says it is optional", () => {
    const props = form();
    const phone = screen.getByLabelText("Phone number (optional)");
    fireEvent.change(phone, { target: { value: "+919876543210" } });
    expect(props.onPhoneChange).toHaveBeenCalledWith("+919876543210");
  });

  it("does not require the number to continue", () => {
    const props = form({ email: "someone@gmail.com" });
    fireEvent.click(screen.getByRole("button", { name: /Verify/ }));
    expect(props.onVerify).toHaveBeenCalled();
  });
});
