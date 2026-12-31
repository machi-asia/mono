import { describe, expect, it } from "vitest";
import {
  buildMonthCalendarGrid,
  buildMonthlyCsv,
  computeMonthlyPnL,
  daysInMonth,
  getNextOccurrenceDate,
  monthlyEquivalent,
  occursOnDate,
  projectWalletToDate,
} from "./projection";
import type {
  BudgeterLabelRecord,
  BudgeterRecurringItemRecord,
  BudgeterRecurringSkipRecord,
  BudgeterTransactionRecord,
} from "./types";

const BASE_REC: BudgeterRecurringItemRecord = {
  id: "rec-yt",
  user_id: "u1",
  title: "YouTube Premium",
  amount: 300,
  type: "expense",
  cadence: "monthly",
  day_of_month: 2,
  second_day_of_month: null,
  day_of_week: null,
  month_of_year: null,
  start_date: "2026-01-02",
  end_date: null,
  active: true,
  label_id: "lbl-stream",
  icon_override: null,
  note: "",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const SALARY: BudgeterRecurringItemRecord = {
  ...BASE_REC,
  id: "rec-salary",
  title: "Payday",
  amount: 15000,
  type: "income",
  cadence: "semimonthly",
  day_of_month: 15,
  second_day_of_month: 30,
  start_date: "2026-01-01",
  label_id: "lbl-salary",
};

const LABELS: BudgeterLabelRecord[] = [
  { id: "lbl-stream", user_id: "u1", name: "Streaming", icon: "Tv", color: "violet", kind: "expense", created_at: "" },
  { id: "lbl-salary", user_id: "u1", name: "Salary", icon: "Briefcase", color: "emerald", kind: "income", created_at: "" },
];

describe("projection engine", () => {
  it("handles month lengths and clamps 29-31 on short months", () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);

    const endOfMonth: BudgeterRecurringItemRecord = {
      ...BASE_REC,
      id: "rec-31",
      day_of_month: 31,
      start_date: "2026-01-31",
    };
    expect(occursOnDate(endOfMonth, "2026-02-28")).toBe(true);
    expect(occursOnDate(endOfMonth, "2026-04-30")).toBe(true);
    expect(occursOnDate(endOfMonth, "2026-05-30")).toBe(false);
    expect(occursOnDate(endOfMonth, "2026-05-31")).toBe(true);
  });

  it("supports weekly, biweekly, semimonthly, and yearly cadences", () => {
    const weekly: BudgeterRecurringItemRecord = {
      ...BASE_REC,
      cadence: "weekly",
      day_of_week: 1, // Monday
      start_date: "2026-05-04",
    };
    expect(occursOnDate(weekly, "2026-05-11")).toBe(true);
    expect(occursOnDate(weekly, "2026-05-12")).toBe(false);

    const biweekly: BudgeterRecurringItemRecord = {
      ...BASE_REC,
      cadence: "biweekly",
      start_date: "2026-05-01",
    };
    expect(occursOnDate(biweekly, "2026-05-15")).toBe(true);
    expect(occursOnDate(biweekly, "2026-05-08")).toBe(false);

    expect(occursOnDate(SALARY, "2026-02-15")).toBe(true);
    expect(occursOnDate(SALARY, "2026-02-28")).toBe(true);

    const yearly: BudgeterRecurringItemRecord = {
      ...BASE_REC,
      cadence: "yearly",
      month_of_year: 6,
      day_of_month: 2,
      start_date: "2026-01-01",
    };
    expect(occursOnDate(yearly, "2026-06-02")).toBe(true);
    expect(occursOnDate(yearly, "2026-07-02")).toBe(false);
  });

  it("projects June 2 wallet total using recurring items only, excluding one-time purchases", () => {
    const todayStr = "2026-05-01";
    const oneTimeFuture: BudgeterTransactionRecord = {
      id: "tx-1",
      user_id: "u1",
      title: "Concert Ticket",
      amount: 2000,
      type: "expense",
      date: "2026-05-20",
      label_id: null,
      icon_override: null,
      note: "",
      applied_to_wallet: false,
      created_at: "",
      updated_at: "",
    };

    const proj = projectWalletToDate({
      currentBalance: 10000,
      todayStr,
      targetDateStr: "2026-06-02",
      recurringItems: [BASE_REC, SALARY],
      transactions: [oneTimeFuture],
      skips: [],
    });

    // Between 2026-05-02 and 2026-06-02:
    // - YouTube -300 on May 2 and June 2 = -600
    // - Payday +15000 on May 15 and May 30 = +30000
    expect(proj.expectedRecurringOnly).toBe(39400);
    expect(proj.expectedWithOneTime).toBe(37400);
    expect(proj.deltaFromToday).toBe(29400);
    expect(proj.daysFromToday).toBe(32);
    expect(proj.occurrencesOnDate).toHaveLength(1);
    expect(proj.occurrencesOnDate[0].recurringItem.title).toBe("YouTube Premium");
  });

  it("respects per-date skip overrides in projections and PnL", () => {
    const skips: BudgeterRecurringSkipRecord[] = [
      { id: "sk-1", user_id: "u1", recurring_item_id: "rec-yt", skip_date: "2026-06-02", created_at: "" },
    ];
    const proj = projectWalletToDate({
      currentBalance: 1000,
      todayStr: "2026-05-31",
      targetDateStr: "2026-06-02",
      recurringItems: [BASE_REC],
      transactions: [],
      skips,
    });
    expect(proj.expectedRecurringOnly).toBe(1000);
    expect(proj.occurrencesOnDate[0].skipped).toBe(true);

    const pnl = computeMonthlyPnL({
      year: 2026,
      month: 6,
      recurringItems: [BASE_REC, SALARY],
      transactions: [],
      skips,
      labels: LABELS,
      currentBalance: 1000,
      todayStr: "2026-05-31",
    });
    expect(pnl.recurringExpense).toBe(0);
    expect(pnl.recurringIncome).toBe(30000);
    expect(pnl.netPnL).toBe(30000);

    expect(getNextOccurrenceDate(BASE_REC, skips, "2026-06-02")).toBe("2026-07-02");
  });

  it("builds calendar grid, monthly equivalents, and CSV export", () => {
    const grid = buildMonthCalendarGrid({
      year: 2026,
      month: 6,
      currentBalance: 5000,
      todayStr: "2026-06-01",
      recurringItems: [BASE_REC],
      transactions: [],
      skips: [],
    });
    expect([35, 42]).toContain(grid.length);
    const june2 = grid.find((c) => c.date === "2026-06-02");
    expect(june2?.expectedBalance).toBe(4700);

    expect(monthlyEquivalent(SALARY)).toBe(30000);
    const pnl = computeMonthlyPnL({
      year: 2026,
      month: 6,
      recurringItems: [BASE_REC, SALARY],
      transactions: [],
      skips: [],
      labels: LABELS,
      currentBalance: 5000,
      todayStr: "2026-06-01",
    });
    const csv = buildMonthlyCsv(pnl, LABELS);
    expect(csv).toContain("YouTube Premium");
    expect(csv).toContain("-300.00");
    expect(csv).toContain("Streaming");
  });

  it("does not apply today's purchase to past calendar days in either mode", () => {
    const todayStr = "2026-12-31";
    const burrito: BudgeterTransactionRecord = {
      id: "tx-burrito",
      user_id: "u1",
      title: "Burrito",
      amount: 200,
      type: "expense",
      date: "2026-12-31",
      label_id: null,
      icon_override: null,
      note: "",
      applied_to_wallet: true,
      created_at: "",
      updated_at: "",
    };

    const gridDec = buildMonthCalendarGrid({
      year: 2026,
      month: 12,
      currentBalance: -200,
      todayStr,
      recurringItems: [],
      transactions: [burrito],
      skips: [],
    });

    const dec01 = gridDec.find((c) => c.date === "2026-12-01");
    const dec30 = gridDec.find((c) => c.date === "2026-12-30");
    const dec31 = gridDec.find((c) => c.date === "2026-12-31");
    const jan01 = gridDec.find((c) => c.date === "2027-01-01");

    expect(dec01?.expectedBalance).toBe(0);
    expect(dec01?.expectedBalanceWithOneTime).toBe(0);
    expect(dec30?.expectedBalance).toBe(0);
    expect(dec30?.expectedBalanceWithOneTime).toBe(0);
    expect(dec31?.expectedBalance).toBe(-200);
    expect(dec31?.expectedBalanceWithOneTime).toBe(-200);
    expect(jan01?.expectedBalance).toBe(-200);
    expect(jan01?.expectedBalanceWithOneTime).toBe(-200);

    // Multi-day history: Dec 28 coffee (-100) + Dec 31 burrito (-200) -> currentBalance -300
    const coffee: BudgeterTransactionRecord = {
      ...burrito,
      id: "tx-coffee",
      title: "Coffee",
      amount: 100,
      date: "2026-12-28",
    };

    const multi = buildMonthCalendarGrid({
      year: 2026,
      month: 12,
      currentBalance: -300,
      todayStr,
      recurringItems: [],
      transactions: [coffee, burrito],
      skips: [],
    });

    expect(multi.find((c) => c.date === "2026-12-27")?.expectedBalance).toBe(0);
    expect(multi.find((c) => c.date === "2026-12-28")?.expectedBalance).toBe(-100);
    expect(multi.find((c) => c.date === "2026-12-30")?.expectedBalance).toBe(-100);
    expect(multi.find((c) => c.date === "2026-12-31")?.expectedBalance).toBe(-300);
    expect(multi.find((c) => c.date === "2027-01-01")?.expectedBalance).toBe(-300);
  });
});
