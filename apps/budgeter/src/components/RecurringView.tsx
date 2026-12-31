"use client";

import { useMemo } from "react";
import { Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { Button, SkeletonCard } from "@mono/components";
import { formatCurrency } from "@/lib/currency";
import { BudgetIcon, LABEL_COLOR_TOKENS } from "@/lib/icons";
import {
  cadenceLabel,
  formatDisplayDate,
  getNextOccurrenceDate,
  monthlyEquivalent,
} from "@/lib/projection";
import type {
  BudgeterCurrency,
  BudgeterLabelRecord,
  BudgeterRecurringItemRecord,
  BudgeterRecurringSkipRecord,
} from "@/lib/types";

export interface RecurringViewProps {
  loading: boolean;
  todayStr: string;
  currency: BudgeterCurrency;
  labels: BudgeterLabelRecord[];
  recurringItems: BudgeterRecurringItemRecord[];
  skips: BudgeterRecurringSkipRecord[];
  onAdd: () => void;
  onEdit: (item: BudgeterRecurringItemRecord) => void;
  onToggleActive: (item: BudgeterRecurringItemRecord) => void;
  onDelete: (id: string) => void;
}

export function RecurringView({
  loading,
  todayStr,
  currency,
  labels,
  recurringItems,
  skips,
  onAdd,
  onEdit,
  onToggleActive,
  onDelete,
}: RecurringViewProps) {
  const labelMap = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);

  const expenses = useMemo(
    () => recurringItems.filter((r) => r.type === "expense"),
    [recurringItems]
  );
  const incomes = useMemo(
    () => recurringItems.filter((r) => r.type === "income"),
    [recurringItems]
  );

  const monthlyExpenses = useMemo(
    () => expenses.reduce((sum, r) => sum + monthlyEquivalent(r), 0),
    [expenses]
  );
  const monthlyIncome = useMemo(
    () => incomes.reduce((sum, r) => sum + monthlyEquivalent(r), 0),
    [incomes]
  );

  if (loading) {
    return (
      <div className="bdg-reports-top">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  const renderTable = (items: BudgeterRecurringItemRecord[], emptyLabel: string) => {
    if (items.length === 0) {
      return (
        <div className="bdg-empty">
          <span>{emptyLabel}</span>
          <Button size="sm" variant="secondary" onClick={onAdd}>
            <Plus size={14} /> Add one now
          </Button>
        </div>
      );
    }

    return (
      <div className="bdg-table-wrap">
        <table className="bdg-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Schedule</th>
              <th>Next Date</th>
              <th>Amount</th>
              <th>Status</th>
              <th style={{ textAlign: "right" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const lbl = item.label_id ? labelMap.get(item.label_id) : undefined;
              const tok = LABEL_COLOR_TOKENS[lbl?.color ?? (item.type === "income" ? "emerald" : "violet")];
              const iconKey = item.icon_override || lbl?.icon || "Repeat";
              const nextDate = getNextOccurrenceDate(item, skips, todayStr);

              return (
                <tr key={item.id} style={{ opacity: item.active ? 1 : 0.55 }}>
                  <td>
                    <div className="bdg-item-meta">
                      <span className="bdg-icon-badge" style={{ background: tok.softBg, color: tok.cssVar }}>
                        <BudgetIcon name={iconKey} size={15} />
                      </span>
                      <div className="bdg-item-text">
                        <span className="bdg-item-title">{item.title}</span>
                        <span className="bdg-item-sub">
                          {lbl?.name ?? "Uncategorized"}
                          {item.note ? ` • ${item.note}` : ""}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="bdg-badge">{cadenceLabel(item.cadence)}</span>
                  </td>
                  <td className="bdg-muted">
                    {nextDate ? formatDisplayDate(nextDate) : item.active ? "Ended" : "Paused"}
                  </td>
                  <td>
                    <span className={`bdg-item-amount ${item.type === "income" ? "bdg-positive" : "bdg-negative"}`}>
                      {formatCurrency(item.type === "income" ? item.amount : -item.amount, currency, { signed: true })}
                    </span>
                  </td>
                  <td>
                    <span className="bdg-badge">{item.active ? "Active" : "Paused"}</span>
                  </td>
                  <td>
                    <div style={{ display: "inline-flex", gap: "0.25rem", justifyContent: "flex-end", width: "100%" }}>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={item.active ? `Pause ${item.title}` : `Resume ${item.title}`}
                        onClick={() => onToggleActive(item)}
                      >
                        {item.active ? <Pause size={14} /> : <Play size={14} />}
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`Edit ${item.title}`} onClick={() => onEdit(item)}>
                        <Pencil size={14} />
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`Delete ${item.title}`} onClick={() => onDelete(item.id)}>
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div className="bdg-section-head">
        <div>
          <h1 className="bdg-section-title">Subscriptions & Recurring Cashflow</h1>
          <p className="bdg-section-sub">
            Monthly run rate: <strong className="bdg-negative">-{formatCurrency(monthlyExpenses, currency)}</strong>
            {" • "}
            Recurring income: <strong className="bdg-positive">+{formatCurrency(monthlyIncome, currency)}</strong>
            {" • "}
            Annualized subs: <strong>{formatCurrency(monthlyExpenses * 12, currency)}</strong>
          </p>
        </div>

        <Button variant="primary" onClick={onAdd}>
          <Plus size={15} /> Add Subscription / Income
        </Button>
      </div>

      <section className="bdg-section">
        <h2 className="bdg-section-title">
          Subscriptions & Fixed Bills ({expenses.length})
        </h2>
        {renderTable(expenses, "No subscriptions yet. Add YouTube Premium, Spotify, rent, or utilities.")}
      </section>

      <hr className="bdg-divider" />

      <section className="bdg-section">
        <h2 className="bdg-section-title">
          Recurring Income ({incomes.length})
        </h2>
        {renderTable(incomes, "No recurring income yet. Add salary or regular retainers to project positive days.")}
      </section>
    </div>
  );
}
