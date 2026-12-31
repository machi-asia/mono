import { beforeEach, describe, expect, it } from "vitest";
import { setMemoryToolContext } from "./memory-store";
import {
  budgeterStoreResetForTests,
  setBudgeterClientDate,
} from "./budgeter-store";
import {
  addBudgetSubscriptionTool,
  addBudgetTransactionTool,
  getBudgetSummaryTool,
  manageBudgetEntryTool,
  updateBudgetWalletTool,
} from "./budgeterTools";

describe("Rose Budgeter Tools", () => {
  beforeEach(() => {
    budgeterStoreResetForTests();
    setMemoryToolContext("test-budget-user", null);
    setBudgeterClientDate("2026-05-01");
  });

  it("auto-labels and defaults date to today when only title and amount are provided", async () => {
    await updateBudgetWalletTool.execute({ balance: 5000, currency: "PHP" });

    const res = JSON.parse(
      await addBudgetTransactionTool.execute({
        title: "Starbucks Iced Coffee",
        amount: 185,
      })
    );

    expect(res.success).toBe(true);
    expect(res.labelName).toBe("Food & Dining");
    expect(res.iconKey).toBe("Coffee");
    expect(res.defaultedDate).toBe(true);
    expect(res.transaction.date).toBe("2026-05-01");
    expect(res.wallet.current_balance).toBe(4815);
  });

  it("defaults subscription cadence to monthly and billing day to today", async () => {
    const res = JSON.parse(
      await addBudgetSubscriptionTool.execute({
        title: "YouTube Premium",
        amount: 300,
      })
    );

    expect(res.success).toBe(true);
    expect(res.defaultedCadence).toBe(true);
    expect(res.defaultedDate).toBe(true);
    expect(res.labelName).toBe("Streaming");
    expect(res.iconKey).toBe("Tv");
    expect(res.recurringItem.cadence).toBe("monthly");
    expect(res.recurringItem.day_of_month).toBe(1);
    expect(res.recurringItem.start_date).toBe("2026-05-01");
  });

  it("forecasts future recurring-only wallet balance on June 2 and honors skips/pauses", async () => {
    await updateBudgetWalletTool.execute({ balance: 10000, currency: "PHP" });
    await addBudgetSubscriptionTool.execute({
      title: "YouTube",
      amount: 300,
      dayOfMonth: 2,
    });
    await addBudgetSubscriptionTool.execute({
      title: "Salary",
      amount: 15000,
      type: "income",
      cadence: "semimonthly",
      dayOfMonth: 15,
      secondDayOfMonth: 30,
    });
    // One-time future purchase must be excluded from recurring-only forecast
    await addBudgetTransactionTool.execute({
      title: "Concert Ticket",
      amount: 2000,
      date: "2026-05-20",
      adjustWallet: false,
    });

    const summary = JSON.parse(
      await getBudgetSummaryTool.execute({ targetDate: "2026-06-02" })
    );
    expect(summary.success).toBe(true);
    // 10000 - 300 (May 2) + 15000 (May 15) + 15000 (May 30) - 300 (Jun 2) = 39400
    expect(summary.forecast.expectedRecurringOnly).toBe(39400);

    await manageBudgetEntryTool.execute({
      action: "skip_date",
      title: "YouTube",
      date: "2026-06-02",
    });

    const afterSkip = JSON.parse(
      await getBudgetSummaryTool.execute({ targetDate: "2026-06-02" })
    );
    expect(afterSkip.forecast.expectedRecurringOnly).toBe(39700);

    const paused = JSON.parse(
      await manageBudgetEntryTool.execute({
        action: "pause_subscription",
        title: "YouTube",
      })
    );
    expect(paused.active).toBe(false);
  });

  it("declares category instead of ambiguous label on transaction and subscription tools", () => {
    const txProps = addBudgetTransactionTool.declaration.parameters.properties;
    expect(txProps.title).toBeDefined();
    expect(txProps.amount).toBeDefined();
    expect(txProps.category).toBeDefined();
    expect(txProps.label).toBeUndefined();

    const subProps = addBudgetSubscriptionTool.declaration.parameters.properties;
    expect(subProps.title).toBeDefined();
    expect(subProps.amount).toBeDefined();
    expect(subProps.category).toBeDefined();
    expect(subProps.label).toBeUndefined();
  });

  it("auto-infers Food & Dining for burrito and handles misnamed label/category payloads cleanly", async () => {
    await updateBudgetWalletTool.execute({ balance: 1000, currency: "PHP" });

    const inferred = JSON.parse(
      await addBudgetTransactionTool.execute({
        title: "Burrito",
        amount: 200,
      })
    );
    expect(inferred.success).toBe(true);
    expect(inferred.transaction.title).toBe("Burrito");
    expect(inferred.transaction.amount).toBe(200);
    expect(inferred.labelName).toBe("Food & Dining");
    expect(inferred.category).toBe("Food & Dining");
    expect(inferred.iconKey).toBe("Utensils");

    const misnamed = JSON.parse(
      await addBudgetTransactionTool.execute({
        label: "Burrito",
        amount: 200,
        category: "Food",
      })
    );
    expect(misnamed.success).toBe(true);
    expect(misnamed.transaction.title).toBe("Burrito");
    expect(misnamed.transaction.amount).toBe(200);
    expect(misnamed.labelName).toBe("Food & Dining");
    expect(misnamed.transaction.label_id).toBe(inferred.transaction.label_id);
  });

  it("normalizes misnamed subscription payloads, string amounts, category aliases, and manageBudgetEntry aliases", async () => {
    const sub = JSON.parse(
      await addBudgetSubscriptionTool.execute({
        label: "YouTube Premium",
        amount: "300",
        category: "Entertainment",
      })
    );
    expect(sub.success).toBe(true);
    expect(sub.recurringItem.title).toBe("YouTube Premium");
    expect(sub.recurringItem.amount).toBe(300);
    expect(sub.labelName).toBe("Streaming");
    expect(sub.category).toBe("Streaming");

    const pausedByName = JSON.parse(
      await manageBudgetEntryTool.execute({
        action: "pause_subscription",
        name: "YouTube Premium",
      })
    );
    expect(pausedByName.success).toBe(true);
    expect(pausedByName.active).toBe(false);

    const resumedByLabel = JSON.parse(
      await manageBudgetEntryTool.execute({
        action: "resume_subscription",
        label: "YouTube Premium",
      })
    );
    expect(resumedByLabel.success).toBe(true);
    expect(resumedByLabel.active).toBe(true);
  });

  it("reconstructs past date balances without applying today's purchase retroactively", async () => {
    setBudgeterClientDate("2026-12-31");
    await updateBudgetWalletTool.execute({ balance: 0, currency: "PHP" });
    await addBudgetTransactionTool.execute({ title: "Burrito", amount: 200 });

    const dec30 = JSON.parse(await getBudgetSummaryTool.execute({ targetDate: "2026-12-30" }));
    const dec31 = JSON.parse(await getBudgetSummaryTool.execute({ targetDate: "2026-12-31" }));
    const jan01 = JSON.parse(await getBudgetSummaryTool.execute({ targetDate: "2027-01-01" }));

    expect(dec30.forecast.expectedRecurringOnly).toBe(0);
    expect(dec31.forecast.expectedRecurringOnly).toBe(-200);
    expect(jan01.forecast.expectedRecurringOnly).toBe(-200);
  });
});
