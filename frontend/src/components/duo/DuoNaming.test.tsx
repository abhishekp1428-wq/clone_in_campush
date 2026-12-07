import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NO_NAMING } from "@/state/duo/model";
import type { DuoNaming } from "@/types";
import { NameEditor, NameProposalCard } from "./DuoNaming";

const theirs: DuoNaming = { ...NO_NAMING, proposal: { name: "Night Owls", by: "them", at: 1 } };
const mine: DuoNaming = { ...NO_NAMING, proposal: { name: "Night Owls", by: "me", at: 1 } };

describe("naming a Duo", () => {
  it("sends a name for the other person to accept", () => {
    const onPropose = vi.fn(async () => undefined);
    render(<NameEditor naming={NO_NAMING} partnerName="Kavya" onPropose={onPropose} onAnswer={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Suggest a name"), { target: { value: "  Chai Club " } });
    fireEvent.click(screen.getByRole("button", { name: "Send to Kavya" }));
    expect(onPropose).toHaveBeenCalledWith("Chai Club");
  });

  it("lets you accept or decline their name, and take back your own", async () => {
    const onAnswer = vi.fn(async () => undefined);
    const { rerender } = render(<NameEditor naming={theirs} partnerName="Kavya" onPropose={vi.fn()} onAnswer={onAnswer} />);
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onAnswer).toHaveBeenLastCalledWith(true);
    await act(async () => {});
    rerender(<NameEditor naming={mine} partnerName="Kavya" onPropose={vi.fn()} onAnswer={onAnswer} />);
    expect(screen.queryByRole("button", { name: "Accept" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Take it back" }));
    expect(onAnswer).toHaveBeenLastCalledWith(false);
  });

  it("shows the waiting card on the Duo home only for the other person's name", () => {
    const { rerender, container } = render(<NameProposalCard naming={mine} partnerName="Kavya" onAnswer={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<NameProposalCard naming={theirs} partnerName="Kavya" onAnswer={vi.fn()} />);
    expect(screen.getByRole("region", { name: "A name for your Duo" })).toHaveTextContent("Kavya wants to call your Duo Night Owls");
  });
});
