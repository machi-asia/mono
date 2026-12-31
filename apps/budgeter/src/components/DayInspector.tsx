"use client";

import { Ban, HandCoins, Plus, RotateCcw, ShoppingBag, Trash2 } from "lucide-react";
import { Button, Card, Tooltip } from "@mono/components";
import { formatCurrency } from "@/lib/currency";
import { BudgetIcon, LABEL_COLOR_TOKENS } from "@/lib/icons";
import { cadenceLabel, formatDisplayDate } from "@/lib/projection";
import type {
  BudgeterCurrency,
  BudgeterLabelRecord,
  DateProjectionResult,
  DebtWithProgress,
} from "@/lib/types";

export interface DayInspectorProps {
  projection: DateProjectionResult;
  currency: BudgeterCurrency;
  labels: BudgeterLabelRecord[];
  includeOneTime: boolean;
  debtsDue?: DebtWithProgress[];
  onPlaceRecurring: (date: string) => void;
  onLogTransaction: (date: string) => void;
  onToggleSkip: (recurringItemId: string, skipDate: string, skipped: boolean) => void;
  onDeleteTransaction: (id: string) => void;
}

export function DayInspector({
  projection,
  currency,
  labels,
  includeOneTime,
  debtsDue = [],
  onPlaceRecurring,
  onLogTransaction,
  onToggleSkip,
  onDeleteTransaction,
}: DayInspectorProps) {
  const labelMap = new Map(labels.map((l) => [l.id, l]));
  const headlineBalance = includeOneTime
    ? projection.expectedWithOneTime
    : projection.expectedRecurringOnly;
  const headlineDelta = includeOneTime
    ? projection.deltaWithOneTime
    : projection.deltaFromToday;

  const timingLabel =
    projection.daysFromToday === 0
      ? "Today's anchor wallet"
      : projection.daysFromToday > 0
        ? `In ${projection.daysFromToday} day${projection.daysFromToday === 1 ? "" : "s"}`
        : `${Math.abs(projection.daysFromToday)} day${Math.abs(projection.daysFromToday) === 1 ? "" : "s"} ago`;

  return (
    <aside className="bdg-inspector" aria-label="Selected day inspector">
      <div>
        <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          {timingLabel}
        </div>
        <h2 className="bdg-section-title" style={{ marginTop: "0.2rem" }}>
          {formatDisplayDate(projection.date)}
        </h2>
      </div>

      <Card>
        <div className="bdg-inspector-hero">
          <span className="bdg-kpi-label" style={{ fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
            {projection.daysFromToday < 0
              ? "Historical Balance"
              : includeOneTime
                ? "Expected Balance (incl. one-time)"
                : "Expected Balance (recurring only)"}
            <Tooltip
              variant="help"
              content={
                projection.daysFromToday < 0
                  ? "Reconstructed from today's wallet balance by reversing recurring events and wallet-applied transactions that occurred after this date."
                  : "Calculated from today's wallet balance plus only active, non-skipped recurring subscriptions and income between tomorrow and this date."
              }
            />
          </span>
          <div className={`bdg-inspector-amount ${headlineBalance < 0 ? "bdg-negative" : ""}`}>
            {formatCurrency(headlineBalance, currency)}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }}>
            <span className={headlineDelta >= 0 ? "bdg-positive" : "bdg-negative"}>
              {formatCurrency(headlineDelta, currency, { signed: true })} vs today
            </span>
            {projection.daysFromToday > 0 ? (
              <span className="bdg-muted">
                {projection.upcomingRecurringCount} event{projection.upcomingRecurringCount === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>
          {!includeOneTime && projection.expectedWithOneTime !== projection.expectedRecurringOnly ? (
            <div style={{ fontSize: "0.74rem", color: "var(--color-text-muted)", marginTop: "0.2rem" }}>
              With logged future one-time entries:{" "}
              <strong>{formatCurrency(projection.expectedWithOneTime, currency)}</strong>
            </div>
          ) : null}
        </div>
      </Card>

      <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
        <Button size="sm" variant="primary" onClick={() => onPlaceRecurring(projection.date)}>
          <Plus size={14} /> Place Subscription
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onLogTransaction(projection.date)}>
          <ShoppingBag size={14} /> Log One-Time
        </Button>
      </div>

      <hr className="bdg-divider" />

      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-text-secondary)" }}>
              Scheduled Recurring ({projection.occurrencesOnDate.length})
            </div>
            {projection.occurrencesOnDate.length === 0 ? (
              <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                No subscriptions or recurring income on this date.
              </div>
            ) : (
              <div className="bdg-inspector-list">
                {projection.occurrencesOnDate.map(({ recurringItem, skipped }) => {
                  const lbl = recurringItem.label_id ? labelMap.get(recurringItem.label_id) : undefined;
                  const colorToken = LABEL_COLOR_TOKENS[lbl?.color ?? "violet"];
                  const iconKey = recurringItem.icon_override || lbl?.icon || "Repeat";
                  return (
                    <div
                      key={recurringItem.id}
                      className={`bdg-item-row ${skipped ? "skipped" : ""}`}
                    >
                      <div className="bdg-item-meta">
                        <span
                          className="bdg-icon-badge"
                          style={{ background: colorToken.softBg, color: colorToken.cssVar }}
                        >
                          <BudgetIcon name={iconKey} size={15} />
                        </span>
                        <div className="bdg-item-text">
                          <span className="bdg-item-title">{recurringItem.title}</span>
                          <span className="bdg-item-sub">
                            {cadenceLabel(recurringItem.cadence)}
                            {lbl ? ` • ${lbl.name}` : ""}
                            {skipped ? " • Skipped" : ""}
                          </span>
                        </div>
                      </div>
                      <div className="bdg-item-right">
                        <span
                          className={`bdg-item-amount ${
                            recurringItem.type === "income" ? "bdg-positive" : "bdg-negative"
                          }`}
                        >
                          {formatCurrency(
                            recurringItem.type === "income"
                              ? recurringItem.amount
                              : -recurringItem.amount,
                            currency,
                            { signed: true }
                          )}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          title={skipped ? "Restore occurrence" : "Skip this date"}
                          aria-label={skipped ? `Restore ${recurringItem.title}` : `Skip ${recurringItem.title}`}
                          onClick={() => onToggleSkip(recurringItem.id, projection.date, !skipped)}
                        >
                          {skipped ? <RotateCcw size={13} /> : <Ban size={13} />}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <hr className="bdg-divider" />

          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-text-secondary)" }}>
              One-Time Entries ({projection.transactionsOnDate.length})
            </div>
            {projection.transactionsOnDate.length === 0 ? (
              <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                No one-time purchases or income logged on this date.
              </div>
            ) : (
              <div className="bdg-inspector-list">
                {projection.transactionsOnDate.map((tx) => {
                  const lbl = tx.label_id ? labelMap.get(tx.label_id) : undefined;
                  const colorToken = LABEL_COLOR_TOKENS[lbl?.color ?? "orange"];
                  const iconKey = tx.icon_override || lbl?.icon || "ShoppingBag";
                  return (
                    <div key={tx.id} className="bdg-item-row">
                      <div className="bdg-item-meta">
                        <span
                          className="bdg-icon-badge"
                          style={{ background: colorToken.softBg, color: colorToken.cssVar }}
                        >
                          <BudgetIcon name={iconKey} size={15} />
                        </span>
                        <div className="bdg-item-text">
                          <span className="bdg-item-title">{tx.title}</span>
                          <span className="bdg-item-sub">
                            One-time{lbl ? ` • ${lbl.name}` : ""}
                          </span>
                        </div>
                      </div>
                      <div className="bdg-item-right">
                        <span
                          className={`bdg-item-amount ${
                            tx.type === "income" ? "bdg-positive" : "bdg-negative"
                          }`}
                        >
                          {formatCurrency(
                            tx.type === "income" ? tx.amount : -tx.amount,
                            currency,
                            { signed: true }
                          )}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete ${tx.title}`}
                          onClick={() => onDeleteTransaction(tx.id)}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {debtsDue.length > 0 ? (
            <>
              <hr className="bdg-divider" />
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-text-secondary)" }}>
                  Debts Due ({debtsDue.length})
                </div>
                <div className="bdg-inspector-list">
                  {debtsDue.map(({ debt, remainingAmount }) => {
                    const isInbound = debt.direction === "they_owe_me";
                    const tok = LABEL_COLOR_TOKENS[isInbound ? "emerald" : "rose"];
                    return (
                      <div key={debt.id} className="bdg-item-row">
                        <div className="bdg-item-meta">
                          <span
                            className="bdg-icon-badge"
                            style={{ background: tok.softBg, color: tok.cssVar }}
                          >
                            <HandCoins size={15} />
                          </span>
                          <div className="bdg-item-text">
                            <span className="bdg-item-title">{debt.person}</span>
                            <span className="bdg-item-sub">
                              {isInbound ? "Owes you" : "You owe"}
                              {debt.note ? ` • ${debt.note}` : ""}
                            </span>
                          </div>
                        </div>
                        <span className={`bdg-item-amount ${isInbound ? "bdg-positive" : "bdg-negative"}`}>
                          {formatCurrency(isInbound ? remainingAmount : -remainingAmount, currency, { signed: true })}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : null}
    </aside>
  );
}
