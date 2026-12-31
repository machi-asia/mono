import { describe, expect, it } from "vitest";
import {
  computeDebtProgress,
  computeDebtTotals,
  computeFractionPayment,
  summarizeDebtsByContact,
} from "./debts";
import type { DebtPaymentRecord, DebtRecord } from "./types";

const DEBTS: DebtRecord[] = [
  {
    id: "d1",
    user_id: "u1",
    person: "Juan",
    amount: 1000,
    direction: "they_owe_me",
    note: "Concert ticket",
    date: "2026-12-01",
    due_date: "2027-01-15",
    settled: false,
    applied_to_wallet: false,
    created_at: "2026-12-01T00:00:00Z",
  },
  {
    id: "d2",
    user_id: "u1",
    person: "juan",
    amount: 200,
    direction: "i_owe_them",
    note: "Coffee",
    date: "2026-12-05",
    due_date: null,
    settled: false,
    applied_to_wallet: false,
    created_at: "2026-12-05T00:00:00Z",
  },
];

const PAYMENTS: DebtPaymentRecord[] = [
  {
    id: "p1",
    debt_id: "d1",
    user_id: "u1",
    amount: 250,
    date: "2026-12-10",
    note: "1/4 installment",
    applied_to_wallet: true,
    created_at: "2026-12-10T00:00:00Z",
  },
];

describe("debts calculation helpers", () => {
  it("computes remaining balance and percentage after partial payments", () => {
    const progress = computeDebtProgress(DEBTS[0], PAYMENTS);
    expect(progress.paidAmount).toBe(250);
    expect(progress.remainingAmount).toBe(750);
    expect(progress.percentPaid).toBe(25);
    expect(progress.isEffectivelySettled).toBe(false);
  });

  it("computes fraction buttons accurately (1/8, 1/4, 1/2, full)", () => {
    expect(computeFractionPayment(800, 1, 8)).toBe(100);
    expect(computeFractionPayment(800, 1, 4)).toBe(200);
    expect(computeFractionPayment(800, 1, 2)).toBe(400);
    expect(computeFractionPayment(800, 1, 1)).toBe(800);
    expect(computeFractionPayment(0, 1, 2)).toBe(0);
  });

  it("groups debts case-insensitively by contact and calculates net remaining balances", () => {
    const summaries = summarizeDebtsByContact(DEBTS, PAYMENTS);
    expect(summaries).toHaveLength(1);
    expect(summaries[0].person).toBe("Juan");
    expect(summaries[0].owedToMe).toBe(750);
    expect(summaries[0].iOwe).toBe(200);
    expect(summaries[0].netBalance).toBe(550);
    expect(summaries[0].totalOriginal).toBe(1200);
    expect(summaries[0].totalPaid).toBe(250);
    expect(summaries[0].unsettledCount).toBe(2);

    const totals = computeDebtTotals(DEBTS, PAYMENTS);
    expect(totals).toEqual({
      totalOwedToMe: 750,
      totalIOwe: 200,
      netPosition: 550,
      unsettledCount: 2,
    });
  });
});
