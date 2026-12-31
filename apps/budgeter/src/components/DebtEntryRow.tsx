"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Trash2,
  Wallet,
} from "lucide-react";
import { Button } from "@mono/components";
import type { CreateDebtPaymentInput } from "@/hooks/useBudgeter";
import { formatCurrency } from "@/lib/currency";
import { computeFractionPayment } from "@/lib/debts";
import { todayDateString } from "@/lib/projection";
import type { BudgeterCurrency, DebtWithProgress } from "@/lib/types";

export interface DebtEntryRowProps {
  entry: DebtWithProgress;
  currency: BudgeterCurrency;
  onAddPayment: (debtId: string, input: CreateDebtPaymentInput) => Promise<unknown>;
  onDeletePayment: (debtId: string, paymentId: string) => Promise<unknown>;
  onToggleSettled: (debtId: string, settled: boolean) => Promise<unknown>;
  onDeleteDebt: (debtId: string) => Promise<unknown>;
}

const FRACTION_OPTIONS: ReadonlyArray<{ label: string; num: number; den: number }> = [
  { label: "1/8", num: 1, den: 8 },
  { label: "1/4", num: 1, den: 4 },
  { label: "1/2", num: 1, den: 2 },
  { label: "Full", num: 1, den: 1 },
];

export function DebtEntryRow({
  entry,
  currency,
  onAddPayment,
  onDeletePayment,
  onToggleSettled,
  onDeleteDebt,
}: DebtEntryRowProps) {
  const { debt, paidAmount, remainingAmount, percentPaid, payments, isEffectivelySettled } = entry;
  const [expanded, setExpanded] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payNote, setPayNote] = useState("");
  const [payDate, setPayDate] = useState(() => todayDateString());
  const [adjustWallet, setAdjustWallet] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const isInbound = debt.direction === "they_owe_me";
  const displayTitle = debt.note || (isInbound ? "Receivable" : "Payable");

  const handleApplyFraction = (num: number, den: number) => {
    const val = computeFractionPayment(remainingAmount, num, den);
    setPayAmount(val > 0 ? String(val) : "");
    setPayError(null);
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(payAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setPayError("Enter a positive payment amount.");
      return;
    }
    setSubmitting(true);
    setPayError(null);
    try {
      await onAddPayment(debt.id, {
        amount: Number(numeric.toFixed(2)),
        date: payDate,
        note: payNote.trim(),
        adjustWallet,
      });
      setPayAmount("");
      setPayNote("");
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Failed to record payment");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={`bdg-debt-entry ${isEffectivelySettled ? "settled" : ""}`}>
      <button
        type="button"
        className="bdg-debt-entry-trigger"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <div className="bdg-debt-entry-left">
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap" }}>
              <span className="bdg-debt-entry-title">{displayTitle}</span>
              <span
                className={`bdg-debt-dir-badge ${
                  isEffectivelySettled ? "settled" : isInbound ? "positive" : "negative"
                }`}
              >
                {isEffectivelySettled ? "Settled" : isInbound ? "They owe me" : "I owe them"}
              </span>
            </div>
            <div className="bdg-debt-entry-sub">
              Logged {debt.date}
              {debt.due_date ? ` · Due ${debt.due_date}` : ""}
              {paidAmount > 0
                ? ` · Paid ${formatCurrency(paidAmount, currency)} of ${formatCurrency(debt.amount, currency)}`
                : ""}
            </div>
          </div>
        </div>

        <div className="bdg-debt-entry-right">
          <span
            className={`bdg-debt-entry-amount ${
              isEffectivelySettled ? "bdg-muted" : isInbound ? "bdg-positive" : "bdg-negative"
            }`}
          >
            {isEffectivelySettled
              ? formatCurrency(debt.amount, currency)
              : `${isInbound ? "+" : "-"}${formatCurrency(remainingAmount, currency)}`}
          </span>
        </div>
      </button>

      {expanded ? (
        <div className="bdg-debt-panel">
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
            <div className="bdg-debt-progress-head">
              <span>
                Paid {formatCurrency(paidAmount, currency)} of {formatCurrency(debt.amount, currency)}
              </span>
              <span>
                {percentPaid}% · {formatCurrency(remainingAmount, currency)} remaining
              </span>
            </div>
            <div className="bdg-debt-progress-track">
              <div
                className={`bdg-debt-progress-fill ${isInbound ? "" : "outbound"}`}
                style={{ width: `${percentPaid}%` }}
              />
            </div>
          </div>

          {!isEffectivelySettled ? (
            <form className="bdg-debt-pay-form" onSubmit={(e) => void handleSubmitPayment(e)}>
              <div className="bdg-debt-fractions" role="group" aria-label={`Quick payment fractions for ${displayTitle}`}>
                <span className="bdg-muted" style={{ fontSize: "0.74rem" }}>Quick fill:</span>
                {FRACTION_OPTIONS.map((opt) => {
                  const val = computeFractionPayment(remainingAmount, opt.num, opt.den);
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      className="bdg-fraction-btn"
                      onClick={() => handleApplyFraction(opt.num, opt.den)}
                    >
                      {opt.label} ({formatCurrency(val, currency, { compact: true })})
                    </button>
                  );
                })}
              </div>

              <div className="bdg-debt-pay-row">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="bdg-input"
                  aria-label={`Payment amount for ${displayTitle}`}
                  placeholder="Amount"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  required
                />
                <input
                  type="text"
                  className="bdg-input"
                  aria-label={`Payment note for ${displayTitle}`}
                  placeholder="Note (e.g. GCash, cash)"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                />
                <input
                  type="date"
                  className="bdg-input"
                  aria-label={`Payment date for ${displayTitle}`}
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  required
                />
                <Button type="submit" size="sm" variant="primary" loading={submitting}>
                  Record Payment
                </Button>
              </div>

              <label className="bdg-checkbox-row">
                <input
                  type="checkbox"
                  checked={adjustWallet}
                  onChange={(e) => setAdjustWallet(e.target.checked)}
                />
                <span>
                  {isInbound ? "Add to wallet" : "Deduct from wallet"} when recording payment
                </span>
              </label>

              {payError ? (
                <div className="bdg-negative" role="alert" style={{ fontSize: "0.78rem" }}>
                  {payError}
                </div>
              ) : null}
            </form>
          ) : null}

          <div className="bdg-debt-actions-row">
            <span className="bdg-muted" style={{ fontSize: "0.76rem" }}>
              {payments.length} payment{payments.length === 1 ? "" : "s"} recorded
            </span>
            <div style={{ display: "inline-flex", gap: "var(--space-2)" }}>
              <Button
                type="button"
                size="sm"
                variant={isEffectivelySettled ? "ghost" : "secondary"}
                onClick={() => void onToggleSettled(debt.id, !isEffectivelySettled)}
              >
                {isEffectivelySettled ? <RotateCcw size={13} /> : <CheckCircle2 size={13} />}
                {isEffectivelySettled ? "Reopen" : "Settle"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={`Delete debt ${displayTitle}`}
                onClick={() => void onDeleteDebt(debt.id)}
              >
                <Trash2 size={13} /> Delete
              </Button>
            </div>
          </div>

          {payments.length > 0 ? (
            <div className="bdg-debt-history">
              <div className="bdg-muted" style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase" }}>
                Payment History
              </div>
              {payments.map((p) => (
                <div key={p.id} className="bdg-debt-history-row">
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap" }}>
                    <strong>{formatCurrency(p.amount, currency)}</strong>
                    <span className="bdg-muted">{p.date}</span>
                    {p.note ? <span>· {p.note}</span> : null}
                    {p.applied_to_wallet ? (
                      <span className="bdg-badge" title="Synced with wallet">
                        <Wallet size={10} /> Wallet
                      </span>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete payment ${p.amount}`}
                    onClick={() => void onDeletePayment(debt.id, p.id)}
                  >
                    <Trash2 size={12} />
                  </Button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
