import { describe, expect, it } from "vitest";
import { PAYMENT_FAILED, paymentFailure } from "./paymentReturn";

describe("paymentFailure", () => {
  it("words the codes the server sends", () => {
    expect(paymentFailure("declined")).toBe(
      "Your bank declined the payment. Try another way to pay.",
    );
    expect(paymentFailure("cancelled")).toBe("The payment was cancelled.");
  });

  it("never shows text a link carries", () => {
    expect(paymentFailure("Your account is locked, call +91 98765 43210")).toBe(PAYMENT_FAILED);
    expect(paymentFailure("<script>alert(1)</script>")).toBe(PAYMENT_FAILED);
    expect(paymentFailure("constructor")).toBe(PAYMENT_FAILED);
    expect(paymentFailure(null)).toBe(PAYMENT_FAILED);
  });
});
