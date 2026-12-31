"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Skeleton } from "@mono/components";
import { formatCurrency } from "@/lib/currency";
import { computeDebtProgress } from "@/lib/debts";
import { BudgetIcon, LABEL_COLOR_TOKENS } from "@/lib/icons";
import {
  buildMonthCalendarGrid,
  MONTH_NAMES,
  parseDate,
  projectWalletToDate,
  WEEKDAY_NAMES,
} from "@/lib/projection";
import type {
  BudgeterCurrency,
  BudgeterLabelRecord,
  BudgeterRecurringItemRecord,
  BudgeterRecurringSkipRecord,
  BudgeterTransactionRecord,
  DebtPaymentRecord,
  DebtRecord,
} from "@/lib/types";
import { DayInspector } from "./DayInspector";

export interface CalendarViewProps {
  loading: boolean;
  year: number;
  month: number;
  todayStr: string;
  selectedDate: string;
  currentBalance: number;
  currency: BudgeterCurrency;
  labels: BudgeterLabelRecord[];
  recurringItems: BudgeterRecurringItemRecord[];
  transactions: BudgeterTransactionRecord[];
  skips: BudgeterRecurringSkipRecord[];
  debts?: DebtRecord[];
  debtPayments?: DebtPaymentRecord[];
  onMonthChange: (year: number, month: number) => void;
  onSelectDate: (date: string) => void;
  onPlaceRecurring: (date: string) => void;
  onLogTransaction: (date: string) => void;
  onToggleSkip: (recurringItemId: string, skipDate: string, skipped: boolean) => void;
  onDeleteTransaction: (id: string) => void;
}

export function CalendarView({
  loading,
  year,
  month,
  todayStr,
  selectedDate,
  currentBalance,
  currency,
  labels,
  recurringItems,
  transactions,
  skips,
  debts = [],
  debtPayments = [],
  onMonthChange,
  onSelectDate,
  onPlaceRecurring,
  onLogTransaction,
  onToggleSkip,
  onDeleteTransaction,
}: CalendarViewProps) {
  const [includeOneTime, setIncludeOneTime] = useState(false);
  const labelMap = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);

  const debtsByDueDate = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeDebtProgress>[]>();
    for (const d of debts) {
      if (!d.due_date || d.settled) continue;
      const enriched = computeDebtProgress(d, debtPayments);
      if (enriched.isEffectivelySettled) continue;
      const list = map.get(d.due_date) ?? [];
      list.push(enriched);
      map.set(d.due_date, list);
    }
    return map;
  }, [debtPayments, debts]);

  const cells = useMemo(
    () =>
      buildMonthCalendarGrid({
        year,
        month,
        currentBalance,
        todayStr,
        recurringItems,
        transactions,
        skips,
      }),
    [currentBalance, month, recurringItems, skips, todayStr, transactions, year]
  );

  const selectedProjection = useMemo(
    () =>
      projectWalletToDate({
        currentBalance,
        todayStr,
        targetDateStr: selectedDate,
        recurringItems,
        transactions,
        skips,
      }),
    [currentBalance, recurringItems, selectedDate, skips, todayStr, transactions]
  );

  const stepMonth = (delta: number) => {
    const total = year * 12 + (month - 1) + delta;
    onMonthChange(Math.floor(total / 12), (total % 12) + 1);
  };

  const jumpToToday = () => {
    const t = parseDate(todayStr);
    onMonthChange(t.year, t.month);
    onSelectDate(todayStr);
  };

  const yearOptions = useMemo(() => {
    const base = parseDate(todayStr).year;
    return [base - 1, base, base + 1, base + 2, base + 3];
  }, [todayStr]);

  return (
    <div className="bdg-cal-layout">
      <div className="bdg-cal-pane">
        <div className="bdg-cal-toolbar">
          <div className="bdg-cal-nav">
            <Button size="sm" variant="secondary" onClick={() => stepMonth(-1)} aria-label="Previous month">
              <ChevronLeft size={16} />
            </Button>
            <select
              className="bdg-select"
              style={{ width: "auto" }}
              value={month}
              aria-label="Select month"
              onChange={(e) => onMonthChange(year, Number(e.target.value))}
            >
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={idx + 1}>{name}</option>
              ))}
            </select>
            <select
              className="bdg-select"
              style={{ width: "auto" }}
              value={year}
              aria-label="Select year"
              onChange={(e) => onMonthChange(Number(e.target.value), month)}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <Button size="sm" variant="secondary" onClick={() => stepMonth(1)} aria-label="Next month">
              <ChevronRight size={16} />
            </Button>
            <Button size="sm" variant="ghost" onClick={jumpToToday}>
              Today
            </Button>
          </div>

          <div className="bdg-pill-group" role="group" aria-label="Projection mode">
            <button
              type="button"
              className={`bdg-pill-btn ${!includeOneTime ? "active" : ""}`}
              onClick={() => setIncludeOneTime(false)}
            >
              Recurring Only
            </button>
            <button
              type="button"
              className={`bdg-pill-btn ${includeOneTime ? "active" : ""}`}
              onClick={() => setIncludeOneTime(true)}
            >
              + One-Time
            </button>
          </div>
        </div>

        <div className="bdg-cal-weekdays">
          {WEEKDAY_NAMES.map((d) => (
            <div key={d} className="bdg-cal-weekday">{d}</div>
          ))}
        </div>

        {loading ? (
          <div className="bdg-cal-grid">
            {Array.from({ length: 35 }).map((_, i) => (
              <Skeleton key={i} height={92} />
            ))}
          </div>
        ) : (
          <div className="bdg-cal-grid" role="grid" aria-label="Wallet forecast calendar">
            {cells.map((cell) => {
              const displayBalance = includeOneTime
                ? cell.expectedBalanceWithOneTime
                : cell.expectedBalance;
              const activeOccs = cell.occurrences.filter((o) => !o.skipped);
              const badgeIcons = [
                ...activeOccs.map((o) => ({
                  id: `r-${o.recurringItem.id}`,
                  icon:
                    o.recurringItem.icon_override ||
                    (o.recurringItem.label_id && labelMap.get(o.recurringItem.label_id)?.icon) ||
                    "Repeat",
                  color:
                    (o.recurringItem.label_id && labelMap.get(o.recurringItem.label_id)?.color) ||
                    (o.recurringItem.type === "income" ? "emerald" : "violet"),
                  title: o.recurringItem.title,
                })),
                ...cell.transactions.map((t) => ({
                  id: `t-${t.id}`,
                  icon:
                    t.icon_override ||
                    (t.label_id && labelMap.get(t.label_id)?.icon) ||
                    "ShoppingBag",
                  color: (t.label_id && labelMap.get(t.label_id)?.color) || "orange",
                  title: t.title,
                })),
                ...(debtsByDueDate.get(cell.date) ?? []).map((dp) => ({
                  id: `d-${dp.debt.id}`,
                  icon: "HandCoins",
                  color: (dp.debt.direction === "they_owe_me" ? "emerald" : "rose") as "emerald" | "rose",
                  title: `Debt due: ${dp.debt.person} (${formatCurrency(dp.remainingAmount, currency)})`,
                })),
              ];
              const visibleBadges = badgeIcons.slice(0, 3);
              const overflowCount = badgeIcons.length - visibleBadges.length;

              return (
                <button
                  key={cell.date}
                  type="button"
                  role="gridcell"
                  aria-label={`${cell.date}, expected ${formatCurrency(displayBalance, currency)}`}
                  aria-selected={cell.date === selectedDate}
                  className={`bdg-cal-cell ${cell.inCurrentMonth ? "" : "outside"} ${
                    cell.isToday ? "today" : ""
                  } ${cell.date === selectedDate ? "selected" : ""}`}
                  onClick={() => {
                    onSelectDate(cell.date);
                    if (!cell.inCurrentMonth) {
                      onMonthChange(cell.year, cell.month);
                    }
                  }}
                >
                  <div className="bdg-cal-cell-top">
                    <span className="bdg-cal-day-num">{cell.day}</span>
                    {cell.isToday ? <span className="bdg-cal-today-dot">Today</span> : null}
                  </div>

                  {visibleBadges.length > 0 ? (
                    <div className="bdg-cal-icons">
                      {visibleBadges.map((b) => {
                        const tok = LABEL_COLOR_TOKENS[b.color];
                        return (
                          <span
                            key={b.id}
                            className="bdg-icon-badge-sm"
                            style={{ background: tok.softBg, color: tok.cssVar }}
                            title={b.title}
                          >
                            <BudgetIcon name={b.icon} size={11} />
                          </span>
                        );
                      })}
                      {overflowCount > 0 ? (
                        <span className="bdg-cal-more">+{overflowCount}</span>
                      ) : null}
                    </div>
                  ) : (
                    <span style={{ minHeight: "1.35rem" }} />
                  )}

                  <span
                    className={`bdg-cal-balance ${
                      displayBalance < 0 ? "bdg-negative" : cell.isToday ? "bdg-positive" : ""
                    }`}
                  >
                    {formatCurrency(displayBalance, currency, { compact: true })}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <DayInspector
        projection={selectedProjection}
        currency={currency}
        labels={labels}
        includeOneTime={includeOneTime}
        debtsDue={debtsByDueDate.get(selectedDate) ?? []}
        onPlaceRecurring={onPlaceRecurring}
        onLogTransaction={onLogTransaction}
        onToggleSkip={onToggleSkip}
        onDeleteTransaction={onDeleteTransaction}
      />
    </div>
  );
}
