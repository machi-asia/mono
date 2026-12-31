import { describe, expect, it } from "vitest";
import {
  debtCreationWalletDelta,
  debtPaymentWalletDelta,
  isValidIsoDate,
  signedDelta,
  validateDebtInput,
  validateDebtPaymentInput,
  validateLabelInput,
  validateRecurringInput,
  validateTransactionInput,
  validateWalletInput,
} from "./validation";

describe("budgeter validation helpers", () => {
  it("validates ISO calendar dates strictly", () => {
    expect(isValidIsoDate("2026-06-02")).toBe(true);
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2028-02-29")).toBe(true);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("06/02/2026")).toBe(false);
  });

  it("computes signed wallet deltas", () => {
    expect(signedDelta("income", 1500.255)).toBe(1500.26);
    expect(signedDelta("expense", 300)).toBe(-300);
  });

  it("validates wallet updates", () => {
    expect(validateWalletInput({ current_balance: 5000, currency: "PHP" })).toEqual({
      current_balance: 5000,
      currency: "PHP",
    });
    expect("error" in validateWalletInput({ currency: "BTC" })).toBe(true);
    expect("error" in validateWalletInput({})).toBe(true);
  });

  it("validates labels", () => {
    expect(
      validateLabelInput({ name: "Streaming", icon: "Tv", color: "violet", kind: "expense" })
    ).toEqual({
      name: "Streaming",
      icon: "Tv",
      color: "violet",
      kind: "expense",
    });
    expect("error" in validateLabelInput({ name: "   " })).toBe(true);
    expect("error" in validateLabelInput({ name: "Food", color: "neon" })).toBe(true);
  });

  it("validates recurring items and date ordering", () => {
    const valid = validateRecurringInput({
      title: "YouTube Premium",
      amount: 300,
      type: "expense",
      cadence: "monthly",
      day_of_month: 2,
      start_date: "2026-01-02",
    });
    expect("error" in valid).toBe(false);

    const badRange = validateRecurringInput({
      title: "Gym",
      amount: 1200,
      type: "expense",
      start_date: "2026-06-01",
      end_date: "2026-05-01",
    });
    expect("error" in badRange).toBe(true);

    const badAmount = validateRecurringInput({
      title: "Bad",
      amount: -50,
      type: "expense",
    });
    expect("error" in badAmount).toBe(true);
  });

  it("validates transactions", () => {
    const tx = validateTransactionInput({
      title: "Coffee",
      amount: 185.5,
      type: "expense",
      date: "2026-12-31",
    });
    expect("error" in tx).toBe(false);
    expect("error" in validateTransactionInput({ title: "Coffee", amount: 0, type: "expense" })).toBe(true);
  });

  it("validates debts, partial payments, and wallet delta directions", () => {
    expect(debtCreationWalletDelta("they_owe_me", 500)).toBe(-500);
    expect(debtCreationWalletDelta("i_owe_them", 500)).toBe(500);
    expect(debtPaymentWalletDelta("they_owe_me", 200)).toBe(200);
    expect(debtPaymentWalletDelta("i_owe_them", 200)).toBe(-200);

    const validDebt = validateDebtInput({
      person: "Juan",
      amount: 2000,
      direction: "they_owe_me",
      note: "Concert ticket",
      date: "2026-12-31",
      due_date: "2027-01-15",
    });
    expect("error" in validDebt).toBe(false);
    expect("error" in validateDebtInput({ person: "", amount: 100 })).toBe(true);
    expect("error" in validateDebtInput({ person: "Juan", amount: -10 })).toBe(true);
    expect("error" in validateDebtInput({ person: "Juan", amount: 100, direction: "other" })).toBe(true);

    const payment = validateDebtPaymentInput({ amount: 300, note: "Installment 1", date: "2026-12-31" });
    expect(payment).toEqual({
      amount: 300,
      date: "2026-12-31",
      note: "Installment 1",
      adjustWallet: true,
    });
    expect("error" in validateDebtPaymentInput({ amount: 0 })).toBe(true);
    expect("error" in validateDebtPaymentInput({ amount: 100, date: "invalid" })).toBe(true);
  });
});
