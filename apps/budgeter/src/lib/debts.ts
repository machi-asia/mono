import { roundMoney } from "./projection";
import type {
  ContactDebtSummary,
  DebtPaymentRecord,
  DebtRecord,
  DebtTotals,
  DebtWithProgress,
} from "./types";

export function computeDebtProgress(
  debt: DebtRecord,
  allPayments: readonly DebtPaymentRecord[]
): DebtWithProgress {
  const payments = allPayments
    .filter((p) => p.debt_id === debt.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));

  const paidAmount = roundMoney(payments.reduce((sum, p) => sum + Number(p.amount), 0));
  const rawRemaining = roundMoney(Math.max(0, Number(debt.amount) - paidAmount));
  const isEffectivelySettled = Boolean(debt.settled) || rawRemaining <= 0.005;
  const remainingAmount = isEffectivelySettled ? 0 : rawRemaining;
  const percentPaid =
    debt.amount > 0
      ? Math.min(100, roundMoney((paidAmount / Number(debt.amount)) * 100))
      : isEffectivelySettled
        ? 100
        : 0;

  return {
    debt,
    paidAmount,
    remainingAmount,
    percentPaid: debt.settled && percentPaid < 100 ? 100 : percentPaid,
    payments,
    isEffectivelySettled,
  };
}

export function computeFractionPayment(
  remaining: number,
  numerator: number,
  denominator: number
): number {
  if (!Number.isFinite(remaining) || remaining <= 0 || denominator <= 0) return 0;
  const raw = (remaining * numerator) / denominator;
  return Math.min(roundMoney(remaining), roundMoney(Math.max(0.01, raw)));
}

export function summarizeDebtsByContact(
  debts: readonly DebtRecord[],
  payments: readonly DebtPaymentRecord[]
): ContactDebtSummary[] {
  const groups = new Map<string, { displayName: string; items: DebtWithProgress[] }>();

  for (const debt of debts) {
    const key = debt.person.trim().toLowerCase();
    const enriched = computeDebtProgress(debt, payments);
    const group = groups.get(key);
    if (group) {
      group.items.push(enriched);
    } else {
      groups.set(key, { displayName: debt.person.trim(), items: [enriched] });
    }
  }

  return Array.from(groups.values())
    .map(({ displayName, items }) => {
      let owedToMe = 0;
      let iOwe = 0;
      let totalOriginal = 0;
      let totalPaid = 0;
      let unsettledCount = 0;

      for (const entry of items) {
        totalOriginal += Number(entry.debt.amount);
        totalPaid += entry.paidAmount;
        if (!entry.isEffectivelySettled) {
          unsettledCount += 1;
          if (entry.debt.direction === "they_owe_me") {
            owedToMe += entry.remainingAmount;
          } else {
            iOwe += entry.remainingAmount;
          }
        }
      }

      const sortedEntries = [...items].sort(
        (a, b) =>
          Number(a.isEffectivelySettled) - Number(b.isEffectivelySettled) ||
          b.debt.date.localeCompare(a.debt.date) ||
          b.debt.created_at.localeCompare(a.debt.created_at)
      );

      return {
        person: displayName,
        owedToMe: roundMoney(owedToMe),
        iOwe: roundMoney(iOwe),
        netBalance: roundMoney(owedToMe - iOwe),
        totalOriginal: roundMoney(totalOriginal),
        totalPaid: roundMoney(totalPaid),
        unsettledCount,
        entries: sortedEntries,
      };
    })
    .sort(
      (a, b) =>
        Math.abs(b.netBalance) - Math.abs(a.netBalance) ||
        a.person.localeCompare(b.person)
    );
}

export function computeDebtTotals(
  debts: readonly DebtRecord[],
  payments: readonly DebtPaymentRecord[]
): DebtTotals {
  let totalOwedToMe = 0;
  let totalIOwe = 0;
  let unsettledCount = 0;

  for (const debt of debts) {
    const progress = computeDebtProgress(debt, payments);
    if (progress.isEffectivelySettled) continue;
    unsettledCount += 1;
    if (debt.direction === "they_owe_me") {
      totalOwedToMe += progress.remainingAmount;
    } else {
      totalIOwe += progress.remainingAmount;
    }
  }

  return {
    totalOwedToMe: roundMoney(totalOwedToMe),
    totalIOwe: roundMoney(totalIOwe),
    netPosition: roundMoney(totalOwedToMe - totalIOwe),
    unsettledCount,
  };
}
