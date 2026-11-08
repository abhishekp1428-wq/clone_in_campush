import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import WebReading from "./WebReading";

// The website runs without the app's state: a browser never loads AppProvider
// (App.tsx). These pages went blank on the live site once when one of their
// parts asked for it, and a status code of 200 hid that.
describe("the public reading pages, on the website", () => {
  it.each([
    ["/help", "Help & FAQs"],
    ["/privacy", "Privacy"],
    ["/guidelines", "Community guidelines"],
    ["/terms", "Terms of use"],
    ["/refunds", "Cancellation and refunds"],
    ["/contact", "Contact us"],
  ])("%s renders without the app's state", (path, title) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <WebReading />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
  });
});

describe("what the legal pages state", () => {
  it("names who runs Campus Crush and how to reach them", () => {
    render(
      <MemoryRouter initialEntries={["/contact"]}>
        <WebReading />
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/SixSevnSocials/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "officialsixsevnsocials@gmail.com" })[0]).toHaveAttribute(
      "href",
      "mailto:officialsixsevnsocials@gmail.com",
    );
    expect(screen.getByText(/Grievance Officer/, { selector: "h2" })).toBeInTheDocument();
  });

  it("quotes the same prices as checkout", () => {
    render(
      <MemoryRouter initialEntries={["/refunds"]}>
        <WebReading />
      </MemoryRouter>,
    );
    expect(screen.getByText(/₹49 \/ week/)).toBeInTheDocument();
    expect(screen.getByText(/₹99 \/ month/)).toBeInTheDocument();
  });
});
