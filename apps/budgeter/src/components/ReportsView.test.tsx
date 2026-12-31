import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReportsView } from "./ReportsView";
import { computeMonthlyPnL, computeMultiMonthTrend } from "@/lib/projection";

describe("ReportsView", () => {
  it("renders Monthly PnL statement and charts", () => {
    const report = computeMonthlyPnL({
      year: 2026,
      month: 6,
      recurringItems: [],
      transactions: [
        {
          id: "t1",
          user_id: "u1",
          title: "Bonus",
          amount: 5000,
          type: "income",
          date: "2026-06-10",
          label_id: null,
          icon_override: null,
          note: "",
          applied_to_wallet: true,
          created_at: "",
          updated_at: "",
        },
      ],
      skips: [],
      labels: [],
      currentBalance: 5000,
      todayStr: "2026-06-01",
    });

    const trend = computeMultiMonthTrend({
      centerYear: 2026,
      centerMonth: 6,
      recurringItems: [],
      transactions: [],
      skips: [],
      labels: [],
      currentBalance: 5000,
      todayStr: "2026-06-01",
    });

    render(
      <ReportsView
        loading={false}
        year={2026}
        month={6}
        currency="PHP"
        report={report}
        trend={trend}
        labels={[]}
        onMonthChange={vi.fn()}
      />
    );

    expect(screen.getByText("Monthly PnL Statement")).toBeInTheDocument();
    expect(screen.getByText("+₱5,000.00")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /6-month cashflow/i })).toBeInTheDocument();
  });
});
