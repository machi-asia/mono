import { describe, expect, it } from "vitest";
import { formatCurrency } from "./currency";

describe("formatCurrency", () => {
  it("formats PHP by default with peso sign", () => {
    expect(formatCurrency(300, "PHP")).toBe("₱300.00");
    expect(formatCurrency(12345.5, "PHP")).toBe("₱12,345.50");
  });

  it("supports signed and negative formatting", () => {
    expect(formatCurrency(500, "USD", { signed: true })).toBe("+$500.00");
    expect(formatCurrency(-300, "PHP")).toBe("-₱300.00");
    expect(formatCurrency(0, "PHP", { signed: true })).toBe("₱0.00");
  });

  it("supports compact calendar cell display", () => {
    expect(formatCurrency(12500, "PHP", { compact: true })).toBe("₱12.5k");
    expect(formatCurrency(1500000, "PHP", { compact: true })).toBe("₱1.5M");
    expect(formatCurrency(450, "PHP", { compact: true })).toBe("₱450.00");
  });

  it("uses zero decimals for JPY", () => {
    expect(formatCurrency(1500, "JPY")).toBe("¥1,500");
  });
});
