"use client";

import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Button, Card, SkeletonCard } from "@mono/components";
import { formatCurrency } from "@/lib/currency";
import { BudgetIcon, LABEL_COLOR_TOKENS } from "@/lib/icons";
import { buildMonthlyCsv, MONTH_NAMES } from "@/lib/projection";
import type {
  BudgeterCurrency,
  BudgeterLabelRecord,
  MonthlyPnLReport,
  MultiMonthTrendPoint,
} from "@/lib/types";
import { PnlTrendChart, WalletTrajectoryChart } from "./PnlCharts";

export interface ReportsViewProps {
  loading: boolean;
  year: number;
  month: number;
  currency: BudgeterCurrency;
  report: MonthlyPnLReport;
  trend: MultiMonthTrendPoint[];
  labels: BudgeterLabelRecord[];
  onMonthChange: (year: number, month: number) => void;
}

export function ReportsView({
  loading,
  year,
  month,
  currency,
  report,
  trend,
  labels,
  onMonthChange,
}: ReportsViewProps) {
  const stepMonth = (delta: number) => {
    const total = year * 12 + (month - 1) + delta;
    onMonthChange(Math.floor(total / 12), (total % 12) + 1);
  };

  const handleExportCsv = () => {
    const csv = buildMonthlyCsv(report, labels);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `budgeter-${year}-${String(month).padStart(2, "0")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="bdg-reports-top">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
      <div className="bdg-section-head">
        <div>
          <h1 className="bdg-section-title">Reports & Monthly PnL</h1>
          <p className="bdg-section-sub">
            Quick profit-and-loss snapshot, label spending breakdown, and 6-month forecast.
          </p>
        </div>

        <div className="bdg-cal-nav">
          <Button size="sm" variant="secondary" onClick={() => stepMonth(-1)} aria-label="Previous month">
            <ChevronLeft size={16} />
          </Button>
          <span style={{ fontWeight: 700, minWidth: "130px", textAlign: "center" }}>
            {MONTH_NAMES[month - 1]} {year}
          </span>
          <Button size="sm" variant="secondary" onClick={() => stepMonth(1)} aria-label="Next month">
            <ChevronRight size={16} />
          </Button>
          <Button size="sm" variant="primary" onClick={handleExportCsv}>
            <Download size={14} /> Export CSV
          </Button>
        </div>
      </div>

      <div className="bdg-reports-top">
        <Card>
          <h2 className="bdg-section-title" style={{ marginBottom: "var(--space-3)" }}>
            Monthly PnL Statement
          </h2>
          <div className="bdg-pnl-row">
            <span>Recurring Income</span>
            <span className="bdg-positive">{formatCurrency(report.recurringIncome, currency)}</span>
          </div>
          <div className="bdg-pnl-row">
            <span>One-Time Income</span>
            <span className="bdg-positive">{formatCurrency(report.oneTimeIncome, currency)}</span>
          </div>
          <div className="bdg-pnl-row">
            <strong>Total Income</strong>
            <strong className="bdg-positive">{formatCurrency(report.totalIncome, currency)}</strong>
          </div>
          <div className="bdg-pnl-row">
            <span>Recurring Subscriptions</span>
            <span className="bdg-negative">-{formatCurrency(report.recurringExpense, currency)}</span>
          </div>
          <div className="bdg-pnl-row">
            <span>One-Time Purchases</span>
            <span className="bdg-negative">-{formatCurrency(report.oneTimeExpense, currency)}</span>
          </div>
          <div className="bdg-pnl-row">
            <strong>Total Expenses</strong>
            <strong className="bdg-negative">-{formatCurrency(report.totalExpense, currency)}</strong>
          </div>
          <div className="bdg-pnl-row total">
            <span>Net Profit / Loss</span>
            <span className={report.netPnL >= 0 ? "bdg-positive" : "bdg-negative"}>
              {formatCurrency(report.netPnL, currency, { signed: true })}
            </span>
          </div>
          <div className="bdg-pnl-row" style={{ borderBottom: "none", color: "var(--color-text-muted)" }}>
            <span>Projected End-of-Month Balance (recurring only)</span>
            <strong>{formatCurrency(report.projectedEndBalance, currency)}</strong>
          </div>
        </Card>

        <section className="bdg-section bdg-reports-col-divider">
          <h2 className="bdg-section-title">
            Spending by Label
          </h2>
          {report.expenseByLabel.length === 0 ? (
            <div className="bdg-empty">
              <span>No expenses scheduled or logged for {report.label}.</span>
            </div>
          ) : (
            <div className="bdg-bar-list">
              {report.expenseByLabel.map((item) => {
                const tok = LABEL_COLOR_TOKENS[item.color];
                return (
                  <div key={item.labelId ?? "uncat"} className="bdg-bar-item">
                    <div className="bdg-bar-head">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem", fontWeight: 600 }}>
                        <span
                          className="bdg-icon-badge-sm"
                          style={{ background: tok.softBg, color: tok.cssVar }}
                        >
                          <BudgetIcon name={item.icon} size={12} />
                        </span>
                        {item.name}
                      </span>
                      <span style={{ fontVariantNumeric: "tabular-nums" }}>
                        <strong>{formatCurrency(item.total, currency)}</strong>{" "}
                        <span className="bdg-muted">({item.sharePercent}%)</span>
                      </span>
                    </div>
                    <div className="bdg-bar-track">
                      <div
                        className="bdg-bar-fill"
                        style={{ width: `${Math.min(100, item.sharePercent)}%`, background: tok.cssVar }}
                      />
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "var(--color-text-muted)" }}>
                      Recurring: {formatCurrency(item.recurringTotal, currency)} • One-time:{" "}
                      {formatCurrency(item.oneTimeTotal, currency)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <hr className="bdg-divider" />

      <section className="bdg-section">
        <h2 className="bdg-section-title">
          6-Month Income vs. Subscriptions & One-Time Spend
        </h2>
        <PnlTrendChart trend={trend} currency={currency} />
      </section>

      <hr className="bdg-divider" />

      <section className="bdg-section">
        <h2 className="bdg-section-title">
          Projected End-of-Month Wallet Trajectory
        </h2>
        <WalletTrajectoryChart trend={trend} currency={currency} />
      </section>
    </div>
  );
}
