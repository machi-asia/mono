import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CalendarView } from "./CalendarView";
import type { BudgeterLabelRecord, BudgeterRecurringItemRecord } from "@/lib/types";

const LABELS: BudgeterLabelRecord[] = [
  { id: "l1", user_id: "u1", name: "Streaming", icon: "Tv", color: "violet", kind: "expense", created_at: "" },
];

const ITEMS: BudgeterRecurringItemRecord[] = [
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

describe("CalendarView", () => {
  it("shows expected June 2 balance and triggers skip toggle from Day Inspector", () => {
    const onSelectDate = vi.fn();
    const onToggleSkip = vi.fn();

    render(
      <CalendarView
        loading={false}
        year={2026}
        month={6}
        todayStr="2026-06-01"
        selectedDate="2026-06-02"
        currentBalance={5000}
        currency="PHP"
        labels={LABELS}
        recurringItems={ITEMS}
        transactions={[]}
        skips={[]}
        onMonthChange={vi.fn()}
        onSelectDate={onSelectDate}
        onPlaceRecurring={vi.fn()}
        onLogTransaction={vi.fn()}
        onToggleSkip={onToggleSkip}
        onDeleteTransaction={vi.fn()}
      />
    );

    expect(screen.getByText("June 2, 2026")).toBeInTheDocument();
    expect(screen.getByText("₱4,700.00")).toBeInTheDocument();
    expect(screen.getByText("YouTube Premium")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Skip YouTube Premium" }));
    expect(onToggleSkip).toHaveBeenCalledWith("r1", "2026-06-02", true);
  });
});
