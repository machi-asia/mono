import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KpiStrip } from "./KpiStrip";
import { computeMonthlyPnL } from "@/lib/projection";

describe("KpiStrip", () => {
  it("renders skeleton cards while loading", () => {
    render(
      <KpiStrip
        loading={true}
        currentBalance={0}
        currency="PHP"
        monthlyReport={computeMonthlyPnL({
          year: 2026,
          month: 6,
          recurringItems: [],
          transactions: [],
          skips: [],
          labels: [],
          currentBalance: 0,
          todayStr: "2026-06-01",
        })}
        activeSubCount={0}
        onEditWallet={vi.fn()}
      />
    );
    expect(screen.getByLabelText("Loading summary metrics")).toBeInTheDocument();
  });

  it("renders formatted wallet and PnL figures", () => {
    render(
      <KpiStrip
        loading={false}
        currentBalance={12500}
        currency="PHP"
        monthlyReport={computeMonthlyPnL({
          year: 2026,
          month: 6,
          recurringItems: [],
          transactions: [],
          skips: [],
          labels: [],
          currentBalance: 12500,
          todayStr: "2026-06-01",
        })}
        activeSubCount={3}
        onEditWallet={vi.fn()}
      />
    );
    expect(screen.getByText("₱12,500.00")).toBeInTheDocument();
    expect(screen.getByText("3 active plans")).toBeInTheDocument();
  });
});
