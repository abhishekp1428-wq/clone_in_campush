import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { COLLEGE_EMAIL_DOMAIN } from "@/config/campus";
import { JoinCampusForm } from "./JoinCampusForm";

function form(overrides: Partial<Parameters<typeof JoinCampusForm>[0]> = {}) {
  const props = {
    email: "",
    onEmailChange: vi.fn(),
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
  it("asks for an email and says which one works", () => {
    // Not "college email": the field takes one address, and the only way a
    // student can know whether theirs is it, is to be shown the domain.
    form();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.queryByLabelText(/college email/i)).not.toBeInTheDocument();
    expect(screen.getByText(`@${COLLEGE_EMAIL_DOMAIN}`)).toBeInTheDocument();
  });

  it("asks for nothing else at all", () => {
    form();
    expect(screen.queryByLabelText(/phone/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
  });

  it("shows the server's reason for a refused address in place of the hint", () => {
    form({
      problem: {
        title: `Use your @${COLLEGE_EMAIL_DOMAIN} address.`,
        detail: "Campus Crush is open to MITS Gwalior right now.",
      },
    });
    expect(screen.getByText("Campus Crush is open to MITS Gwalior right now.")).toBeInTheDocument();
  });

  it("sends the code when the form is submitted", () => {
    const props = form({ email: `someone@${COLLEGE_EMAIL_DOMAIN}` });
    fireEvent.click(screen.getByRole("button", { name: /Verify/ }));
    expect(props.onVerify).toHaveBeenCalled();
  });
});
