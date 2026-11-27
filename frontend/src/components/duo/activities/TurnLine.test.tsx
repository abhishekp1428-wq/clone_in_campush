import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TurnLine } from "./gameParts";

describe("TurnLine", () => {
  it("puts your turn in rani and theirs in plain ink", () => {
    const view = render(<TurnLine heading="Your move." detail="" mine live={false} />);
    expect(screen.getByText("Your move.")).toHaveClass("text-primary-ink");
    view.unmount();

    render(<TurnLine heading="Kavya's move." detail="Kavya is choosing…" mine={false} live />);
    expect(screen.getByText("Kavya's move.")).not.toHaveClass("text-primary-ink");
  });

  it("keeps the presence dot inside the sentence, so it starts the line it belongs to", () => {
    render(<TurnLine heading="Your move is in." detail="Kavya plays theirs whenever they're next here." mine={false} live />);
    const detail = screen.getByText("Kavya plays theirs whenever they're next here.");
    // A flex row would make the wrapped sentence one box and leave the dot stranded at the edge.
    expect(detail).not.toHaveClass("flex");
    const dot = detail.querySelector("i[aria-hidden]");
    expect(dot).toHaveClass("inline-block", "bg-success");
  });

  it("shows a grey dot while they're away", () => {
    render(<TurnLine heading="Kavya's move." detail="Kavya hasn't played yet." mine={false} live={false} />);
    expect(screen.getByText("Kavya hasn't played yet.").querySelector("i[aria-hidden]")).toHaveClass("bg-muted-foreground");
  });
});
