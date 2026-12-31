"use client";

import { Pencil, Repeat, ShoppingBag, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { Button, Card, SkeletonCard, Tooltip } from "@mono/components";
import { formatCurrency } from "@/lib/currency";
import type { BudgeterCurrency, MonthlyPnLReport } from "@/lib/types";

export interface KpiStripProps {
  loading: boolean;
  currentBalance: number;
  currency: BudgeterCurrency;
  monthlyReport: MonthlyPnLReport;
  activeSubCount: number;
  onEditWallet: () => void;
}

export function KpiStrip({
  loading,
  currentBalance,
  currency,
  monthlyReport,
  activeSubCount,
  onEditWallet,
}: KpiStripProps) {
  if (loading) {
    return (
      <section className="bdg-kpi-grid" aria-label="Loading summary metrics">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </section>
    );
  }

  const pnlPositive = monthlyReport.netPnL >= 0;

  return (
    <section className="bdg-kpi-grid" aria-label="Budget summary metrics">
      <Card>
        <div className="bdg-kpi-card">
          <div className="bdg-kpi-head">
            <span className="bdg-kpi-label">
              Current Wallet
              <Tooltip
                variant="help"
                content="Anchor balance as of today. Future calendar days project forward from this amount using recurring items only."
              />
            </span>
            <Wallet size={16} style={{ color: "var(--sp-emerald)" }} />
          </div>
          <div className="bdg-kpi-value">{formatCurrency(currentBalance, currency)}</div>
          <div className="bdg-kpi-sub">
            <span>{currency} anchor</span>
            <Button size="sm" variant="ghost" onClick={onEditWallet}>
              <Pencil size={13} /> Edit
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <div className="bdg-kpi-card">
          <div className="bdg-kpi-head">
            <span className="bdg-kpi-label">
              Monthly Net PnL
              <Tooltip
                variant="help"
                content="Total income minus recurring subscriptions and one-time expenses for the selected month."
              />
            </span>
            {pnlPositive ? (
              <TrendingUp size={16} className="bdg-positive" />
            ) : (
              <TrendingDown size={16} className="bdg-negative" />
            )}
          </div>
          <div className={`bdg-kpi-value ${pnlPositive ? "bdg-positive" : "bdg-negative"}`}>
            {formatCurrency(monthlyReport.netPnL, currency, { signed: true })}
          </div>
          <div className="bdg-kpi-sub">
            <span>{monthlyReport.label}</span>
            <span>{monthlyReport.savingsRate}% saved</span>
          </div>
        </div>
      </Card>

      <Card>
        <div className="bdg-kpi-card">
          <div className="bdg-kpi-head">
            <span className="bdg-kpi-label">
              Subscriptions
              <Tooltip
                variant="help"
                content="Sum of active, non-skipped recurring expenses occurring in the selected month."
              />
            </span>
            <Repeat size={16} style={{ color: "var(--sp-violet)" }} />
          </div>
          <div className="bdg-kpi-value">
            {formatCurrency(monthlyReport.recurringExpense, currency)}
          </div>
          <div className="bdg-kpi-sub">
            <span>{activeSubCount} active plan{activeSubCount === 1 ? "" : "s"}</span>
            <span>Forecasted</span>
          </div>
        </div>
      </Card>

      <Card>
        <div className="bdg-kpi-card">
          <div className="bdg-kpi-head">
            <span className="bdg-kpi-label">
              One-Time Spend
              <Tooltip
                variant="help"
                content="Logged non-recurring purchases for this month. Excluded from future recurring-only projections by default."
              />
            </span>
            <ShoppingBag size={16} style={{ color: "var(--sp-orange)" }} />
          </div>
          <div className="bdg-kpi-value">
            {formatCurrency(monthlyReport.oneTimeExpense, currency)}
          </div>
          <div className="bdg-kpi-sub">
            <span>{monthlyReport.transactions.filter((t) => t.type === "expense").length} logged</span>
            <span>Non-recurring</span>
          </div>
        </div>
      </Card>
    </section>
  );
}
