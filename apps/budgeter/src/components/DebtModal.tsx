"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button, Tooltip } from "@mono/components";
import type { CreateDebtInput } from "@/hooks/useBudgeter";
import { todayDateString } from "@/lib/projection";
import type { DebtDirection } from "@/lib/types";

export interface DebtModalProps {
  open: boolean;
  existingContacts: string[];
  defaultDate?: string;
  onClose: () => void;
  onSave: (input: CreateDebtInput) => Promise<unknown>;
}

function DebtModalForm({
  existingContacts,
  defaultDate,
  onClose,
  onSave,
}: Omit<DebtModalProps, "open">) {
  const [person, setPerson] = useState("");
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState<DebtDirection>("they_owe_me");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(defaultDate ?? todayDateString());
  const [dueDate, setDueDate] = useState("");
  const [adjustWallet, setAdjustWallet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!person.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      setError("Enter a contact name and a positive amount.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        person: person.trim(),
        amount: Number(numeric.toFixed(2)),
        direction,
        note: note.trim(),
        date,
        due_date: dueDate || null,
        adjustWallet,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save debt");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bdg-modal-backdrop" role="dialog" aria-modal="true" aria-label="Log Debt or IOU">
      <form className="bdg-modal-panel" onSubmit={(e) => void handleSubmit(e)}>
        <div className="bdg-modal-head">
          <h2 className="bdg-modal-title">Log Debt / IOU</h2>
          <Button type="button" size="sm" variant="ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </Button>
        </div>

        <div className="bdg-pill-group" role="group" aria-label="Debt direction">
          <button
            type="button"
            className={`bdg-pill-btn ${direction === "they_owe_me" ? "active" : ""}`}
            onClick={() => setDirection("they_owe_me")}
          >
            They Owe Me
          </button>
          <button
            type="button"
            className={`bdg-pill-btn ${direction === "i_owe_them" ? "active" : ""}`}
            onClick={() => setDirection("i_owe_them")}
          >
            I Owe Them
          </button>
        </div>

        <div className="bdg-form-grid">
          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-debt-person">
              Contact Name
            </label>
            <input
              id="bdg-debt-person"
              type="text"
              list="bdg-debt-contacts"
              className="bdg-input"
              placeholder="e.g. Juan, Alyssa"
              value={person}
              onChange={(e) => setPerson(e.target.value)}
              required
            />
            <datalist id="bdg-debt-contacts">
              {existingContacts.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-debt-amount">
              Total Amount
            </label>
            <input
              id="bdg-debt-amount"
              type="number"
              step="0.01"
              min="0.01"
              className="bdg-input"
              placeholder="1000.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>

          <div className="bdg-field bdg-form-span-2">
            <label className="bdg-field-label" htmlFor="bdg-debt-note">
              Reason / Memo
            </label>
            <input
              id="bdg-debt-note"
              type="text"
              className="bdg-input"
              placeholder="e.g. Concert tickets, dinner split"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-debt-date">
              Date Logged
            </label>
            <input
              id="bdg-debt-date"
              type="date"
              className="bdg-input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-debt-due">
              Due Date (optional)
            </label>
            <input
              id="bdg-debt-due"
              type="date"
              className="bdg-input"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>

          <div className="bdg-field bdg-form-span-2">
            <label className="bdg-checkbox-row">
              <input
                type="checkbox"
                checked={adjustWallet}
                onChange={(e) => setAdjustWallet(e.target.checked)}
              />
              <span>
                {direction === "they_owe_me"
                  ? "Adjust wallet now (deduct cash lent)"
                  : "Adjust wallet now (add cash borrowed)"}
              </span>
              <Tooltip
                variant="help"
                content="Optional. Leave unchecked for split bills/IOUs that are already reflected in your wallet. Every partial payment can update your wallet individually."
              />
            </label>
          </div>
        </div>

        {error ? (
          <div className="bdg-negative" role="alert" style={{ fontSize: "0.82rem" }}>
            {error}
          </div>
        ) : null}

        <div className="bdg-modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Save Debt
          </Button>
        </div>
      </form>
    </div>
  );
}

export function DebtModal(props: DebtModalProps) {
  if (!props.open) return null;
  const formKey = props.defaultDate ?? "new-debt";
  return (
    <DebtModalForm
      key={formKey}
      existingContacts={props.existingContacts}
      defaultDate={props.defaultDate}
      onClose={props.onClose}
      onSave={props.onSave}
    />
  );
}
