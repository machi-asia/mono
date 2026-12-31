"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button, Tooltip } from "@mono/components";
import { CURRENCY_LIST, CURRENCY_META } from "@/lib/currency";
import type { BudgeterCurrency, BudgeterWalletRecord } from "@/lib/types";

export interface WalletModalProps {
  open: boolean;
  wallet: BudgeterWalletRecord;
  onClose: () => void;
  onSave: (input: { current_balance: number; currency: BudgeterCurrency }) => Promise<unknown>;
}

function WalletModalForm({
  wallet,
  onClose,
  onSave,
}: Omit<WalletModalProps, "open">) {
  const [balance, setBalance] = useState(String(wallet.current_balance));
  const [currency, setCurrency] = useState<BudgeterCurrency>(wallet.currency);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(balance);
    if (!Number.isFinite(num)) {
      setError("Enter a valid numeric balance.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ current_balance: Number(num.toFixed(2)), currency });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save wallet");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bdg-modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit wallet">
      <form className="bdg-modal-panel" onSubmit={(e) => void handleSubmit(e)}>
        <div className="bdg-modal-head">
          <h2 className="bdg-modal-title">Wallet Settings</h2>
          <Button type="button" size="sm" variant="ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </Button>
        </div>

        <div className="bdg-field">
          <label className="bdg-field-label" htmlFor="bdg-wallet-balance">
            Current Wallet Balance (as of today)
            <Tooltip
              variant="help"
              content="Your forecast starts from this balance today. Future dates project forward using active recurring subscriptions and income only."
            />
          </label>
          <input
            id="bdg-wallet-balance"
            type="number"
            step="0.01"
            className="bdg-input"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            required
          />
        </div>

        <div className="bdg-field">
          <label className="bdg-field-label" htmlFor="bdg-wallet-currency">
            Display Currency
            <Tooltip
              variant="help"
              content="Formats all wallet totals, subscriptions, and PnL reports in your chosen currency symbol (no automatic FX conversion)."
            />
          </label>
          <select
            id="bdg-wallet-currency"
            className="bdg-select"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as BudgeterCurrency)}
          >
            {CURRENCY_LIST.map((code) => (
              <option key={code} value={code}>
                {CURRENCY_META[code].label}
              </option>
            ))}
          </select>
        </div>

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
            {saving ? "Saving..." : "Save Wallet"}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function WalletModal({ open, wallet, onClose, onSave }: WalletModalProps) {
  if (!open) return null;
  return (
    <WalletModalForm
      key={`${wallet.current_balance}-${wallet.currency}`}
      wallet={wallet}
      onClose={onClose}
      onSave={onSave}
    />
  );
}
