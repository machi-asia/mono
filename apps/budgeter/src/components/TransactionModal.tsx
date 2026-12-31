"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button, Tooltip } from "@mono/components";
import { todayDateString } from "@/lib/projection";
import type { CreateTransactionInput } from "@/hooks/useBudgeter";
import type {
  BudgeterFlowType,
  BudgeterLabelRecord,
  BudgeterTransactionRecord,
} from "@/lib/types";
import { IconPicker } from "./IconPicker";

export interface TransactionModalProps {
  open: boolean;
  labels: BudgeterLabelRecord[];
  defaultDate?: string;
  editing?: BudgeterTransactionRecord | null;
  onClose: () => void;
  onSave: (input: CreateTransactionInput, editingId?: string) => Promise<unknown>;
}

function TransactionModalForm({
  labels,
  defaultDate,
  editing,
  onClose,
  onSave,
}: Omit<TransactionModalProps, "open">) {
  const initialDate = editing?.date ?? defaultDate ?? todayDateString();
  const [title, setTitle] = useState(editing?.title ?? "");
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [type, setType] = useState<BudgeterFlowType>(editing?.type ?? "expense");
  const [date, setDate] = useState(initialDate);
  const [labelId, setLabelId] = useState(editing?.label_id ?? "");
  const [iconOverride, setIconOverride] = useState(editing?.icon_override ?? "");
  const [showIcons, setShowIcons] = useState(Boolean(editing?.icon_override));
  const [note, setNote] = useState(editing?.note ?? "");
  const [adjustWallet, setAdjustWallet] = useState(
    editing ? editing.applied_to_wallet : initialDate <= todayDateString()
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!title.trim() || !Number.isFinite(num) || num <= 0) {
      setError("Enter a title and a positive amount.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          title: title.trim(),
          amount: Number(num.toFixed(2)),
          type,
          date,
          label_id: labelId || null,
          icon_override: iconOverride || null,
          note: note.trim(),
          adjustWallet,
        },
        editing?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save transaction");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bdg-modal-backdrop" role="dialog" aria-modal="true" aria-label="One-time transaction">
      <form className="bdg-modal-panel" onSubmit={(e) => void handleSubmit(e)}>
        <div className="bdg-modal-head">
          <h2 className="bdg-modal-title">
            {editing ? "Edit One-Time Entry" : "Log One-Time Purchase / Income"}
          </h2>
          <Button type="button" size="sm" variant="ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </Button>
        </div>

        <div className="bdg-pill-group" role="group" aria-label="Transaction type">
          <button
            type="button"
            className={`bdg-pill-btn ${type === "expense" ? "active" : ""}`}
            onClick={() => setType("expense")}
          >
            One-Time Purchase
          </button>
          <button
            type="button"
            className={`bdg-pill-btn ${type === "income" ? "active" : ""}`}
            onClick={() => setType("income")}
          >
            One-Time Income
          </button>
        </div>

        <div className="bdg-form-grid">
          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-tx-title">Item / Title</label>
            <input
              id="bdg-tx-title"
              type="text"
              className="bdg-input"
              placeholder="e.g. Coffee, Mechanical Keyboard"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-tx-amount">Amount</label>
            <input
              id="bdg-tx-amount"
              type="number"
              step="0.01"
              min="0.01"
              className="bdg-input"
              placeholder="250.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>

          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-tx-date">Date</label>
            <input
              id="bdg-tx-date"
              type="date"
              className="bdg-input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-tx-label">Category Label</label>
            <select
              id="bdg-tx-label"
              className="bdg-select"
              value={labelId}
              onChange={(e) => setLabelId(e.target.value)}
            >
              <option value="">Uncategorized</option>
              {labels.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </div>

          <div className="bdg-field bdg-form-span-2">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="bdg-field-label">
                Icon Override {iconOverride ? `(${iconOverride})` : "(uses label icon)"}
              </span>
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowIcons((v) => !v)}>
                {showIcons ? "Hide picker" : "Pick custom icon"}
              </Button>
            </div>
            {showIcons ? (
              <IconPicker value={iconOverride} onChange={setIconOverride} allowEmpty />
            ) : null}
          </div>

          <div className="bdg-field bdg-form-span-2">
            <label className="bdg-field-label" htmlFor="bdg-tx-note">Note</label>
            <input
              id="bdg-tx-note"
              type="text"
              className="bdg-input"
              placeholder="Optional receipt note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        <label className="bdg-checkbox-row">
          <input
            type="checkbox"
            checked={adjustWallet}
            onChange={(e) => setAdjustWallet(e.target.checked)}
          />
          Auto-adjust current wallet balance
          <Tooltip
            variant="help"
            content="When checked, logging this purchase subtracts it from your wallet balance (or adds it for income). Uncheck to record in Monthly PnL only."
          />
        </label>

        {error ? (
          <p className="bdg-negative" style={{ margin: 0, fontSize: "0.82rem" }}>
            {error}
          </p>
        ) : null}

        <div className="bdg-modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? "Saving..." : editing ? "Save Changes" : "Log Entry"}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function TransactionModal({
  open,
  labels,
  defaultDate,
  editing,
  onClose,
  onSave,
}: TransactionModalProps) {
  if (!open) return null;
  return (
    <TransactionModalForm
      key={editing?.id ?? `new-${defaultDate ?? "today"}`}
      labels={labels}
      defaultDate={defaultDate}
      editing={editing}
      onClose={onClose}
      onSave={onSave}
    />
  );
}
