import { describe, expect, it } from "vitest";
import { rupees } from "./money";

describe("rupees", () => {
  it("shows whole rupees without paise", () => {
    expect(rupees(4900)).toBe("₹49");
    expect(rupees(0)).toBe("₹0");
  });

  it("shows paise as two digits when there are any", () => {
    expect(rupees(1950)).toBe("₹19.50");
    expect(rupees(5)).toBe("₹0.05");
  });
});
