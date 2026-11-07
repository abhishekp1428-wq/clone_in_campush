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
