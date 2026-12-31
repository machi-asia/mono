"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button, SkeletonCard } from "@mono/components";
import { formatCurrency } from "@/lib/currency";
import { BudgetIcon, LABEL_COLOR_TOKENS } from "@/lib/icons";
import { formatDisplayDate } from "@/lib/projection";
import type { CreateLabelInput } from "@/hooks/useBudgeter";
import type {
  BudgeterCurrency,
  BudgeterLabelRecord,
  BudgeterTransactionRecord,
} from "@/lib/types";
import { LabelManager } from "./LabelManager";

export interface TransactionsViewProps {
  loading: boolean;
  currency: BudgeterCurrency;
  labels: BudgeterLabelRecord[];
  transactions: BudgeterTransactionRecord[];
  onAddTransaction: () => void;
  onEditTransaction: (tx: BudgeterTransactionRecord) => void;
  onDeleteTransaction: (id: string) => void;
  onCreateLabel: (input: CreateLabelInput) => Promise<unknown>;
  onUpdateLabel: (id: string, input: Partial<CreateLabelInput>) => Promise<unknown>;
  onDeleteLabel: (id: string) => Promise<unknown>;
}

export function TransactionsView({
  loading,
  currency,
  labels,
  transactions,
  onAddTransaction,
  onEditTransaction,
  onDeleteTransaction,
  onCreateLabel,
  onUpdateLabel,
  onDeleteLabel,
}: TransactionsViewProps) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "expense" | "income">("all");
  const [labelFilter, setLabelFilter] = useState("");

  const labelMap = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (labelFilter && tx.label_id !== labelFilter) return false;
      if (q) {
        const lblName = (tx.label_id && labelMap.get(tx.label_id)?.name.toLowerCase()) || "";
        return (
          tx.title.toLowerCase().includes(q) ||
          tx.note.toLowerCase().includes(q) ||
          lblName.includes(q)
        );
      }
      return true;
    });
  }, [labelFilter, labelMap, query, transactions, typeFilter]);

  if (loading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div className="bdg-section-head">
        <div>
          <h1 className="bdg-section-title">One-Time Transactions & Labels</h1>
          <p className="bdg-section-sub">
            Log one-time purchases or windfalls and manage your reusable Lucide icon labels.
          </p>
        </div>

        <Button variant="primary" onClick={onAddTransaction}>
          <Plus size={15} /> Log One-Time Entry
        </Button>
      </div>

      <section className="bdg-section">
        <div className="bdg-cal-toolbar">
          <div style={{ position: "relative", flex: 1, minWidth: "220px", maxWidth: "360px" }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                left: "0.75rem",
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--color-text-muted)",
              }}
            />
            <input
              type="text"
              className="bdg-input"
              style={{ paddingLeft: "2.2rem" }}
              placeholder="Search title, label, or note..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", alignItems: "center" }}>
            <select
              className="bdg-select"
              style={{ width: "auto" }}
              value={labelFilter}
              aria-label="Filter by label"
              onChange={(e) => setLabelFilter(e.target.value)}
            >
              <option value="">All labels</option>
              {labels.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>

            <div className="bdg-pill-group" role="group" aria-label="Filter by type">
              {(["all", "expense", "income"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`bdg-pill-btn ${typeFilter === t ? "active" : ""}`}
                  onClick={() => setTypeFilter(t)}
                  style={{ textTransform: "capitalize" }}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="bdg-empty">
            <span>No one-time transactions match your filters.</span>
          </div>
        ) : (
          <div className="bdg-table-wrap">
            <table className="bdg-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Entry</th>
                  <th>Label</th>
                  <th>Wallet Sync</th>
                  <th>Amount</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((tx) => {
                  const lbl = tx.label_id ? labelMap.get(tx.label_id) : undefined;
                  const tok = LABEL_COLOR_TOKENS[lbl?.color ?? (tx.type === "income" ? "emerald" : "orange")];
                  const iconKey = tx.icon_override || lbl?.icon || "ShoppingBag";
                  return (
                    <tr key={tx.id}>
                      <td className="bdg-muted">{formatDisplayDate(tx.date)}</td>
                      <td>
                        <div className="bdg-item-meta">
                          <span className="bdg-icon-badge" style={{ background: tok.softBg, color: tok.cssVar }}>
                            <BudgetIcon name={iconKey} size={15} />
                          </span>
                          <div className="bdg-item-text">
                            <span className="bdg-item-title">{tx.title}</span>
                            {tx.note ? <span className="bdg-item-sub">{tx.note}</span> : null}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="bdg-badge">{lbl?.name ?? "Uncategorized"}</span>
                      </td>
                      <td>
                        <span className="bdg-badge">{tx.applied_to_wallet ? "Synced" : "PnL only"}</span>
                      </td>
                      <td>
                        <span className={`bdg-item-amount ${tx.type === "income" ? "bdg-positive" : "bdg-negative"}`}>
                          {formatCurrency(tx.type === "income" ? tx.amount : -tx.amount, currency, { signed: true })}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "inline-flex", gap: "0.25rem", justifyContent: "flex-end", width: "100%" }}>
                          <Button size="sm" variant="ghost" aria-label={`Edit ${tx.title}`} onClick={() => onEditTransaction(tx)}>
                            <Pencil size={14} />
                          </Button>
                          <Button size="sm" variant="ghost" aria-label={`Delete ${tx.title}`} onClick={() => onDeleteTransaction(tx.id)}>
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
        )}
      </section>

      <hr className="bdg-divider" />

      <LabelManager
        labels={labels}
        onCreate={onCreateLabel}
        onUpdate={onUpdateLabel}
        onDelete={onDeleteLabel}
      />
    </div>
  );
}
