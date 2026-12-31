import { beforeEach, describe, expect, it } from "vitest";
import { setMemoryToolContext } from "./memory-store";
import { budgeterStoreResetForTests, setBudgeterClientDate } from "./budgeter-store";
import { updateBudgetWalletTool } from "./budgeterTools";
import {
  addBudgetDebtTool,
  manageBudgetDebtTool,
  recordDebtPaymentTool,
} from "./budgeterDebtTools";

describe("Rose Budgeter Debt & Partial Payment Tools", () => {
  beforeEach(() => {
    budgeterStoreResetForTests();
    setMemoryToolContext("test-debt-user", null);
    setBudgeterClientDate("2026-12-31");
  });

  it("logs debts with opt-in wallet sync off by default and handles partial payments until auto-settled", async () => {
    await updateBudgetWalletTool.execute({ balance: 1000, currency: "PHP" });

    const created = JSON.parse(
      await addBudgetDebtTool.execute({
        person: "Juan",
        amount: "2000",
        note: "Concert tickets",
      })
    );
    expect(created.success).toBe(true);
    expect(created.debt.direction).toBe("they_owe_me");
    expect(created.debt.applied_to_wallet).toBe(false);
    expect(created.wallet.current_balance).toBe(1000);

    // Partial payment 1: 300 -> remaining 1700, wallet 1300
    const pay1 = JSON.parse(
      await recordDebtPaymentTool.execute({
        name: "Juan",
        amount: "₱300",
      })
    );
    expect(pay1.success).toBe(true);
    expect(pay1.debts[0].remaining).toBe(1700);
    expect(pay1.debts[0].settled).toBe(false);
    expect(pay1.wallet.current_balance).toBe(1300);

    // Remaining payment: 1700 -> auto-settles, wallet 3000
    const pay2 = JSON.parse(
      await recordDebtPaymentTool.execute({
        person: "Juan",
        amount: 1700,
      })
    );
    expect(pay2.success).toBe(true);
    expect(pay2.debts[0].remaining).toBe(0);
    expect(pay2.debts[0].settled).toBe(true);
    expect(pay2.wallet.current_balance).toBe(3000);
  });

  it("rolls excess FIFO payments across multiple open debts and supports summaries/settlements", async () => {
    await updateBudgetWalletTool.execute({ balance: 5000, currency: "PHP" });
    setBudgeterClientDate("2026-12-01");
    await addBudgetDebtTool.execute({ person: "Alyssa", amount: 400, note: "Lunch" });
    setBudgeterClientDate("2026-12-10");
    await addBudgetDebtTool.execute({ person: "Alyssa", amount: 600, note: "Tickets" });

    // Pay 600 -> closes 400 Lunch + pays 200 on 600 Tickets (400 left)
    const fifo = JSON.parse(
      await recordDebtPaymentTool.execute({
        person: "Alyssa",
        amount: 600,
      })
    );
    expect(fifo.debts).toHaveLength(2);
    expect(fifo.debts[0].settled).toBe(true);
    expect(fifo.debts[1].remaining).toBe(400);
    expect(fifo.wallet.current_balance).toBe(5600);

    const summary = JSON.parse(await manageBudgetDebtTool.execute({ action: "summary" }));
    expect(summary.totalOwedToMe).toBe(400);
    expect(summary.contacts[0].person).toBe("Alyssa");

    const settled = JSON.parse(
      await manageBudgetDebtTool.execute({ action: "settle_contact", person: "Alyssa" })
    );
    expect(settled.settledCount).toBe(1);
    expect(settled.wallet.current_balance).toBe(6000);
  });
});
