import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RecurringView } from "./RecurringView";
import { TransactionsView } from "./TransactionsView";
import type { BudgeterLabelRecord, BudgeterRecurringItemRecord, BudgeterTransactionRecord } from "@/lib/types";

const LABELS: BudgeterLabelRecord[] = [
  { id: "l1", user_id: "u1", name: "Streaming", icon: "Tv", color: "violet", kind: "expense", created_at: "" },
];

const RECS: BudgeterRecurringItemRecord[] = [
  {
    id: "r1",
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
    label_id: "l1",
    icon_override: null,
    note: "",
    created_at: "",
    updated_at: "",
  },
];

const TXS: BudgeterTransactionRecord[] = [
  {
    id: "t1",
    user_id: "u1",
    title: "Coffee",
    amount: 180,
    type: "expense",
    date: "2026-06-05",
    label_id: null,
    icon_override: "Coffee",
    note: "Iced latte",
    applied_to_wallet: true,
    created_at: "",
    updated_at: "",
  },
];

describe("RecurringView & TransactionsView", () => {
  it("lists subscriptions and toggles pause", () => {
    const onToggleActive = vi.fn();
    render(
      <RecurringView
        loading={false}
        todayStr="2026-06-01"
        currency="PHP"
        labels={LABELS}
        recurringItems={RECS}
        skips={[]}
        onAdd={vi.fn()}
        onEdit={vi.fn()}
        onToggleActive={onToggleActive}
        onDelete={vi.fn()}
      />
    );
    expect(screen.getByText("YouTube Premium")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pause YouTube Premium" }));
    expect(onToggleActive).toHaveBeenCalledWith(RECS[0]);
  });

  it("filters one-time transactions and renders custom labels", () => {
    render(
      <TransactionsView
        loading={false}
        currency="PHP"
        labels={LABELS}
        transactions={TXS}
        onAddTransaction={vi.fn()}
        onEditTransaction={vi.fn()}
        onDeleteTransaction={vi.fn()}
        onCreateLabel={vi.fn()}
        onUpdateLabel={vi.fn()}
        onDeleteLabel={vi.fn()}
      />
    );
    expect(screen.getByText("Coffee")).toBeInTheDocument();
    expect(screen.getByText("Custom Labels & Lucide Icons (1)")).toBeInTheDocument();
  });
});
