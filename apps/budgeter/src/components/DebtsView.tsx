"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Plus,
  Search,
  Share2,
  Wallet,
} from "lucide-react";
import { Button, Card, Skeleton } from "@mono/components";
import type { CreateDebtPaymentInput } from "@/hooks/useBudgeter";
import { formatCurrency } from "@/lib/currency";
import { computeDebtTotals, summarizeDebtsByContact } from "@/lib/debts";
import type {
  BudgeterCurrency,
  ContactDebtSummary,
  DebtDirection,
  DebtPaymentRecord,
  DebtRecord,
} from "@/lib/types";
import { DebtEntryRow } from "./DebtEntryRow";

export interface DebtsViewProps {
  loading: boolean;
  currency: BudgeterCurrency;
  debts: DebtRecord[];
  debtPayments: DebtPaymentRecord[];
  onAddDebt: () => void;
  onAddPayment: (debtId: string, input: CreateDebtPaymentInput) => Promise<unknown>;
  onDeletePayment: (debtId: string, paymentId: string) => Promise<unknown>;
  onToggleSettled: (debtId: string, settled: boolean) => Promise<unknown>;
  onDeleteDebt: (debtId: string) => Promise<unknown>;
  onSettleContact: (person: string) => Promise<unknown>;
}

export function DebtsView({
  loading,
  currency,
  debts,
  debtPayments,
  onAddDebt,
  onAddPayment,
  onDeletePayment,
  onToggleSettled,
  onDeleteDebt,
  onSettleContact,
}: DebtsViewProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "settled">("all");
  const [directionFilter, setDirectionFilter] = useState<"all" | DebtDirection>("all");
  const [expandedContacts, setExpandedContacts] = useState<Record<string, boolean>>({});

  const totals = useMemo(() => computeDebtTotals(debts, debtPayments), [debts, debtPayments]);
  const summaries = useMemo(
    () => summarizeDebtsByContact(debts, debtPayments),
    [debts, debtPayments]
  );

  const visibleContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summaries
      .map((contact) => {
        const entries = contact.entries.filter((entry) => {
          if (statusFilter === "open" && entry.isEffectivelySettled) return false;
          if (statusFilter === "settled" && !entry.isEffectivelySettled) return false;
          if (directionFilter !== "all" && entry.debt.direction !== directionFilter) return false;
          if (q) {
            return (
              contact.person.toLowerCase().includes(q) ||
              entry.debt.note.toLowerCase().includes(q)
            );
          }
          return true;
        });
        return { ...contact, entries };
      })
      .filter((c) => c.entries.length > 0);
  }, [directionFilter, searchQuery, statusFilter, summaries]);

  const toggleContact = (person: string) => {
    setExpandedContacts((prev) => ({
      ...prev,
      [person]: !(prev[person] ?? person === visibleContacts[0]?.person),
    }));
  };

  const handleShareContact = (summary: ContactDebtSummary) => {
    const direction = summary.netBalance >= 0 ? "they_owe_me" : "i_owe_them";
    const params = new URLSearchParams({
      person: summary.person,
      amount: String(Math.abs(summary.netBalance)),
      total: String(summary.totalOriginal),
      paid: String(summary.totalPaid),
      direction,
      items: String(summary.unsettledCount),
      currency,
    });
    router.push(`/share/debt?${params.toString()}`);
  };

  return (
    <div className="bdg-section">
      <div className="bdg-section-head">
        <div>
          <h1 className="bdg-section-title">Debts &amp; Partial Payments</h1>
          <p className="bdg-section-sub">
            Track peer IOUs both ways and expand any debt to record flexible partial payments (1/8, 1/4, 1/2, or custom).
          </p>
        </div>
        <Button size="sm" variant="primary" onClick={onAddDebt}>
          <Plus size={14} /> Log Debt / IOU
        </Button>
      </div>

      {loading ? (
        <div className="bdg-debt-summary-grid">
          <Skeleton height={110} />
          <Skeleton height={110} />
          <Skeleton height={110} />
        </div>
      ) : (
        <section className="bdg-debt-summary-grid" aria-label="Debt summary totals">
          <Card>
            <div className="bdg-kpi-card">
              <div className="bdg-kpi-head">
                <span className="bdg-kpi-label">
                  <ArrowDownLeft size={14} className="bdg-positive" /> Owed To You
                </span>
              </div>
              <div className="bdg-kpi-value bdg-positive">
                {formatCurrency(totals.totalOwedToMe, currency)}
              </div>
              <div className="bdg-kpi-sub">
                <span>Remaining receivables</span>
              </div>
            </div>
          </Card>

          <Card>
            <div className="bdg-kpi-card">
              <div className="bdg-kpi-head">
                <span className="bdg-kpi-label">
                  <ArrowUpRight size={14} className="bdg-negative" /> You Owe Others
                </span>
              </div>
              <div className="bdg-kpi-value bdg-negative">
                {formatCurrency(totals.totalIOwe, currency)}
              </div>
              <div className="bdg-kpi-sub">
                <span>Remaining payables</span>
              </div>
            </div>
          </Card>

          <Card>
            <div className="bdg-kpi-card">
              <div className="bdg-kpi-head">
                <span className="bdg-kpi-label">
                  <Wallet size={14} className="bdg-brand-icon" /> Net Debt Position
                </span>
              </div>
              <div className={`bdg-kpi-value ${totals.netPosition >= 0 ? "bdg-positive" : "bdg-negative"}`}>
                {formatCurrency(totals.netPosition, currency, { signed: true })}
              </div>
              <div className="bdg-kpi-sub">
                <span>{totals.unsettledCount} open debt{totals.unsettledCount === 1 ? "" : "s"}</span>
              </div>
            </div>
          </Card>
        </section>
      )}

      <div className="bdg-debt-controls">
        <div className="bdg-debt-search-wrap">
          <Search size={15} className="bdg-debt-search-icon" />
          <input
            type="text"
            className="bdg-input bdg-debt-search-input"
            placeholder="Filter by contact or memo..."
            aria-label="Filter debts by contact or memo"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="bdg-debt-filters">
          <div className="bdg-pill-group" role="group" aria-label="Debt status filter">
            {(["all", "open", "settled"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`bdg-pill-btn ${statusFilter === mode ? "active" : ""}`}
                style={{ textTransform: "capitalize" }}
                onClick={() => setStatusFilter(mode)}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="bdg-pill-group" role="group" aria-label="Debt direction filter">
            {([
              { id: "all", label: "All" },
              { id: "they_owe_me", label: "They Owe" },
              { id: "i_owe_them", label: "I Owe" },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`bdg-pill-btn ${directionFilter === opt.id ? "active" : ""}`}
                onClick={() => setDirectionFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {visibleContacts.length === 0 ? (
        <div className="bdg-muted" style={{ padding: "var(--space-6) 0", textAlign: "center", fontSize: "0.9rem" }}>
          No matching debts or contacts yet. Click <strong>Log Debt / IOU</strong> or ask Rose to record one.
        </div>
      ) : (
        <div className="bdg-contact-list" data-testid="budgeter-debts-list">
          {visibleContacts.map((summary, idx) => {
            const isOpen = expandedContacts[summary.person] ?? idx === 0;
            const isPositive = summary.netBalance >= 0;

            return (
              <div key={summary.person} className="bdg-contact-group">
                <button
                  type="button"
                  className="bdg-contact-trigger"
                  aria-expanded={isOpen}
                  onClick={() => toggleContact(summary.person)}
                >
                  <div className="bdg-contact-meta">
                    {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    <div>
                      <div className="bdg-contact-name">{summary.person}</div>
                      <div className="bdg-contact-sub">
                        {summary.entries.length} entr{summary.entries.length === 1 ? "y" : "ies"} · {summary.unsettledCount} open
                      </div>
                    </div>
                  </div>

                  <span
                    className={`bdg-debt-dir-badge ${
                      summary.netBalance === 0 ? "settled" : isPositive ? "positive" : "negative"
                    }`}
                  >
                    {summary.netBalance === 0
                      ? "Settled"
                      : isPositive
                        ? `Owes you ${formatCurrency(summary.netBalance, currency)}`
                        : `You owe ${formatCurrency(Math.abs(summary.netBalance), currency)}`}
                  </span>
                </button>

                {isOpen ? (
                  <div className="bdg-contact-body">
                    <div className="bdg-contact-actions">
                      <Button size="sm" variant="ghost" onClick={() => handleShareContact(summary)}>
                        <Share2 size={13} /> Share Statement
                      </Button>
                      {summary.unsettledCount > 0 ? (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void onSettleContact(summary.person)}
                        >
                          <CheckCheck size={14} /> Settle All ({summary.unsettledCount})
                        </Button>
                      ) : null}
                    </div>

                    {summary.entries.map((entry) => (
                      <DebtEntryRow
                        key={entry.debt.id}
                        entry={entry}
                        currency={currency}
                        onAddPayment={onAddPayment}
                        onDeletePayment={onDeletePayment}
                        onToggleSettled={onToggleSettled}
                        onDeleteDebt={onDeleteDebt}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
