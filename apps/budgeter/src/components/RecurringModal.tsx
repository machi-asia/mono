"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button, Tooltip } from "@mono/components";
import { parseDate, todayDateString } from "@/lib/projection";
import type { CreateRecurringInput } from "@/hooks/useBudgeter";
import type {
  BudgeterCadence,
  BudgeterFlowType,
  BudgeterLabelRecord,
  BudgeterRecurringItemRecord,
} from "@/lib/types";
import { IconPicker } from "./IconPicker";

export interface RecurringModalProps {
  open: boolean;
  labels: BudgeterLabelRecord[];
  defaultDate?: string;
  editing?: BudgeterRecurringItemRecord | null;
  onClose: () => void;
  onSave: (input: CreateRecurringInput, editingId?: string) => Promise<unknown>;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function RecurringModalForm({
  labels,
  defaultDate,
  editing,
  onClose,
  onSave,
}: Omit<RecurringModalProps, "open">) {
  const initialDate = editing?.start_date || defaultDate || todayDateString();
  const initialTuple = parseDate(initialDate);

  const [title, setTitle] = useState(editing?.title ?? "");
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [type, setType] = useState<BudgeterFlowType>(editing?.type ?? "expense");
  const [cadence, setCadence] = useState<BudgeterCadence>(editing?.cadence ?? "monthly");
  const [dayOfMonth, setDayOfMonth] = useState(String(editing?.day_of_month ?? initialTuple.day));
  const [secondDayOfMonth, setSecondDayOfMonth] = useState(
    String(editing?.second_day_of_month ?? (initialTuple.day <= 15 ? initialTuple.day + 15 : 30))
  );
  const [dayOfWeek, setDayOfWeek] = useState(String(editing?.day_of_week ?? 1));
  const [monthOfYear, setMonthOfYear] = useState(String(editing?.month_of_year ?? initialTuple.month));
  const [startDate, setStartDate] = useState(initialDate);
  const [endDate, setEndDate] = useState(editing?.end_date ?? "");
  const [active, setActive] = useState(editing?.active ?? true);
  const [labelId, setLabelId] = useState(editing?.label_id ?? "");
  const [iconOverride, setIconOverride] = useState(editing?.icon_override ?? "");
  const [showIcons, setShowIcons] = useState(Boolean(editing?.icon_override));
  const [note, setNote] = useState(editing?.note ?? "");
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
          cadence,
          day_of_month:
            cadence === "monthly" || cadence === "semimonthly" || cadence === "yearly"
              ? Math.min(31, Math.max(1, Number(dayOfMonth) || 1))
              : null,
          second_day_of_month:
            cadence === "semimonthly"
              ? Math.min(31, Math.max(1, Number(secondDayOfMonth) || 30))
              : null,
          day_of_week: cadence === "weekly" ? Number(dayOfWeek) : null,
          month_of_year: cadence === "yearly" ? Number(monthOfYear) : null,
          start_date: startDate,
          end_date: endDate || null,
          active,
          label_id: labelId || null,
          icon_override: iconOverride || null,
          note: note.trim(),
        },
        editing?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save recurring item");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bdg-modal-backdrop" role="dialog" aria-modal="true" aria-label="Subscription or recurring item">
      <form className="bdg-modal-panel" onSubmit={(e) => void handleSubmit(e)}>
        <div className="bdg-modal-head">
          <h2 className="bdg-modal-title">
            {editing ? "Edit Recurring Item" : "Place Subscription / Recurring Item"}
          </h2>
          <Button type="button" size="sm" variant="ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </Button>
        </div>

        <div className="bdg-pill-group" role="group" aria-label="Flow type">
          <button
            type="button"
            className={`bdg-pill-btn ${type === "expense" ? "active" : ""}`}
            onClick={() => setType("expense")}
          >
            Subscription / Expense
          </button>
          <button
            type="button"
            className={`bdg-pill-btn ${type === "income" ? "active" : ""}`}
            onClick={() => setType("income")}
          >
            Recurring Income
          </button>
        </div>

        <div className="bdg-form-grid">
          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-rec-title">Subscription / Item Name</label>
            <input
              id="bdg-rec-title"
              type="text"
              className="bdg-input"
              placeholder="e.g. YouTube Premium"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-rec-amount">Amount</label>
            <input
              id="bdg-rec-amount"
              type="number"
              step="0.01"
              min="0.01"
              className="bdg-input"
              placeholder="300.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>

          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-rec-cadence">Cadence</label>
            <select
              id="bdg-rec-cadence"
              className="bdg-select"
              value={cadence}
              onChange={(e) => setCadence(e.target.value as BudgeterCadence)}
            >
              <option value="monthly">Monthly</option>
              <option value="semimonthly">Semi-monthly (e.g. 15th & 30th)</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Bi-weekly</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>

          {(cadence === "monthly" || cadence === "semimonthly" || cadence === "yearly") ? (
            <div className="bdg-field">
              <label className="bdg-field-label" htmlFor="bdg-rec-dom">
                {cadence === "semimonthly" ? "First Day of Month" : "Day of Month"}
                <Tooltip variant="help" content="Days 29–31 automatically clamp to the last day of shorter months (e.g. Feb 28)." />
              </label>
              <input
                id="bdg-rec-dom"
                type="number"
                min="1"
                max="31"
                className="bdg-input"
                value={dayOfMonth}
                onChange={(e) => setDayOfMonth(e.target.value)}
              />
            </div>
          ) : null}

          {cadence === "semimonthly" ? (
            <div className="bdg-field">
              <label className="bdg-field-label" htmlFor="bdg-rec-dom2">Second Day of Month</label>
              <input
                id="bdg-rec-dom2"
                type="number"
                min="1"
                max="31"
                className="bdg-input"
                value={secondDayOfMonth}
                onChange={(e) => setSecondDayOfMonth(e.target.value)}
              />
            </div>
          ) : null}

          {cadence === "weekly" ? (
            <div className="bdg-field">
              <label className="bdg-field-label" htmlFor="bdg-rec-dow">Day of Week</label>
              <select
                id="bdg-rec-dow"
                className="bdg-select"
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(e.target.value)}
              >
                {WEEKDAYS.map((d, idx) => (
                  <option key={d} value={idx}>{d}</option>
                ))}
              </select>
            </div>
          ) : null}

          {cadence === "yearly" ? (
            <div className="bdg-field">
              <label className="bdg-field-label" htmlFor="bdg-rec-month">Month of Year</label>
              <select
                id="bdg-rec-month"
                className="bdg-select"
                value={monthOfYear}
                onChange={(e) => setMonthOfYear(e.target.value)}
              >
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>{m}</option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-rec-start">Start Date</label>
            <input
              id="bdg-rec-start"
              type="date"
              className="bdg-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
          </div>

          <div className="bdg-field">
            <label className="bdg-field-label" htmlFor="bdg-rec-end">End Date (optional)</label>
            <input
              id="bdg-rec-end"
              type="date"
              className="bdg-input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          <div className="bdg-field bdg-form-span-2">
            <label className="bdg-field-label" htmlFor="bdg-rec-label">Category Label</label>
            <select
              id="bdg-rec-label"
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
            <label className="bdg-field-label" htmlFor="bdg-rec-note">Note</label>
            <input
              id="bdg-rec-note"
              type="text"
              className="bdg-input"
              placeholder="Optional memo or billing account"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        <label className="bdg-checkbox-row">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          Active (include in future wallet forecasts and Monthly PnL)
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
            {saving ? "Saving..." : editing ? "Save Changes" : "Save Subscription"}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function RecurringModal({
  open,
  labels,
  defaultDate,
  editing,
  onClose,
  onSave,
}: RecurringModalProps) {
  if (!open) return null;
  return (
    <RecurringModalForm
      key={editing?.id ?? `new-${defaultDate ?? "today"}`}
      labels={labels}
      defaultDate={defaultDate}
      editing={editing}
      onClose={onClose}
      onSave={onSave}
    />
  );
}
