"use client";

import { useCallback, useEffect, useState } from "react";
import { resolveApiBaseUrl } from "@mono/app-config";
import { useAuth } from "@mono/auth";
import { useToast } from "@mono/components";
import type {
  BudgeterBootstrapPayload,
  BudgeterCadence,
  BudgeterCurrency,
  BudgeterFlowType,
  BudgeterLabelColor,
  BudgeterLabelKind,
  BudgeterLabelRecord,
  BudgeterRecurringItemRecord,
  BudgeterRecurringSkipRecord,
  BudgeterTransactionRecord,
  BudgeterWalletRecord,
  DebtDirection,
  DebtPaymentRecord,
  DebtRecord,
} from "@/lib/types";

export interface CreateDebtInput {
  person: string;
  amount: number;
  direction: DebtDirection;
  note?: string;
  date: string;
  due_date?: string | null;
  adjustWallet?: boolean;
}

export interface CreateDebtPaymentInput {
  amount: number;
  date: string;
  note?: string;
  adjustWallet?: boolean;
}

export interface CreateRecurringInput {
  title: string;
  amount: number;
  type: BudgeterFlowType;
  cadence: BudgeterCadence;
  day_of_month?: number | null;
  second_day_of_month?: number | null;
  day_of_week?: number | null;
  month_of_year?: number | null;
  start_date: string;
  end_date?: string | null;
  active?: boolean;
  label_id?: string | null;
  icon_override?: string | null;
  note?: string;
}

export interface CreateTransactionInput {
  title: string;
  amount: number;
  type: BudgeterFlowType;
  date: string;
  label_id?: string | null;
  icon_override?: string | null;
  note?: string;
  adjustWallet?: boolean;
}

export interface CreateLabelInput {
  name: string;
  icon: string;
  color: BudgeterLabelColor;
  kind: BudgeterLabelKind;
}

const DEFAULT_WALLET: BudgeterWalletRecord = {
  user_id: "",
  current_balance: 0,
  currency: "PHP",
  created_at: "",
  updated_at: "",
};

export function useBudgeter() {
  const { user, session, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const userId = user?.id ?? null;
  const accessToken = session?.access_token ?? null;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<BudgeterWalletRecord>(DEFAULT_WALLET);
  const [labels, setLabels] = useState<BudgeterLabelRecord[]>([]);
  const [recurringItems, setRecurringItems] = useState<BudgeterRecurringItemRecord[]>([]);
  const [transactions, setTransactions] = useState<BudgeterTransactionRecord[]>([]);
  const [skips, setSkips] = useState<BudgeterRecurringSkipRecord[]>([]);
  const [debts, setDebts] = useState<DebtRecord[]>([]);
  const [debtPayments, setDebtPayments] = useState<DebtPaymentRecord[]>([]);

  const apiFetch = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const base = resolveApiBaseUrl().replace(/\/$/, "");
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...((init?.headers as Record<string, string>) ?? {}),
      };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      let res: Response;
      try {
        res = await fetch(`${base}${path}`, {
          ...init,
          headers,
        });
      } catch (err) {
        if (err instanceof TypeError) {
          throw new Error(
            `Cannot reach Budgeter API at ${base}${path}. Make sure apps/api is running (npm run dev -w @mono/api) and try again.`
          );
        }
        throw err;
      }
      const json = (await res.json().catch(() => ({}))) as T & {
        error?: string | { message?: string };
      };
      if (!res.ok) {
        const msg =
          typeof json.error === "string"
            ? json.error
            : json.error?.message ?? `Request failed (${res.status})`;
        throw new Error(msg);
      }
      return json;
    },
    [accessToken]
  );

  const refresh = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<BudgeterBootstrapPayload>("/api/budgeter/bootstrap");
      setWallet(data.wallet);
      setLabels(data.labels);
      setRecurringItems(data.recurringItems);
      setTransactions(data.transactions);
      setSkips(data.skips);
      setDebts(data.debts ?? []);
      setDebtPayments(data.debtPayments ?? []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load budget data";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, userId]);

  useEffect(() => {
    if (authLoading || !userId) return;
    let active = true;
    apiFetch<BudgeterBootstrapPayload>("/api/budgeter/bootstrap")
      .then((data) => {
        if (!active) return;
        setWallet(data.wallet);
        setLabels(data.labels);
        setRecurringItems(data.recurringItems);
        setTransactions(data.transactions);
        setSkips(data.skips);
        setDebts(data.debts ?? []);
        setDebtPayments(data.debtPayments ?? []);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load budget data");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch, authLoading, userId]);

  const updateWallet = useCallback(
    async (input: { current_balance?: number; currency?: BudgeterCurrency }) => {
      const data = await apiFetch<{ wallet: BudgeterWalletRecord }>("/api/budgeter/wallet", {
        method: "PATCH",
        body: JSON.stringify(input),
      });
      setWallet(data.wallet);
      toast("success", "Wallet updated");
      return data.wallet;
    },
    [apiFetch, toast]
  );

  const createLabel = useCallback(
    async (input: CreateLabelInput) => {
      const data = await apiFetch<{ label: BudgeterLabelRecord }>("/api/budgeter/labels", {
        method: "POST",
        body: JSON.stringify(input),
      });
      setLabels((prev) =>
        [...prev, data.label].sort((a, b) => a.name.localeCompare(b.name))
      );
      toast("success", `Label "${data.label.name}" created`);
      return data.label;
    },
    [apiFetch, toast]
  );

  const updateLabel = useCallback(
    async (id: string, input: Partial<CreateLabelInput>) => {
      const data = await apiFetch<{ label: BudgeterLabelRecord }>(
        `/api/budgeter/labels/${encodeURIComponent(id)}`,
        { method: "PATCH", body: JSON.stringify(input) }
      );
      setLabels((prev) =>
        prev
          .map((l) => (l.id === id ? data.label : l))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      toast("success", `Label "${data.label.name}" updated`);
      return data.label;
    },
    [apiFetch, toast]
  );

  const deleteLabel = useCallback(
    async (id: string) => {
      await apiFetch(`/api/budgeter/labels/${encodeURIComponent(id)}`, { method: "DELETE" });
      setLabels((prev) => prev.filter((l) => l.id !== id));
      setRecurringItems((prev) =>
        prev.map((r) => (r.label_id === id ? { ...r, label_id: null } : r))
      );
      setTransactions((prev) =>
        prev.map((t) => (t.label_id === id ? { ...t, label_id: null } : t))
      );
      toast("info", "Label deleted");
    },
    [apiFetch, toast]
  );

  const createRecurring = useCallback(
    async (input: CreateRecurringInput) => {
      const data = await apiFetch<{ recurringItem: BudgeterRecurringItemRecord }>(
        "/api/budgeter/recurring",
        { method: "POST", body: JSON.stringify(input) }
      );
      setRecurringItems((prev) => [data.recurringItem, ...prev]);
      toast("success", `Added "${data.recurringItem.title}"`);
      return data.recurringItem;
    },
    [apiFetch, toast]
  );

  const updateRecurring = useCallback(
    async (id: string, input: Partial<CreateRecurringInput>) => {
      const data = await apiFetch<{ recurringItem: BudgeterRecurringItemRecord }>(
        `/api/budgeter/recurring/${encodeURIComponent(id)}`,
        { method: "PATCH", body: JSON.stringify(input) }
      );
      setRecurringItems((prev) =>
        prev.map((r) => (r.id === id ? data.recurringItem : r))
      );
      toast("success", `Updated "${data.recurringItem.title}"`);
      return data.recurringItem;
    },
    [apiFetch, toast]
  );

  const deleteRecurring = useCallback(
    async (id: string) => {
      await apiFetch(`/api/budgeter/recurring/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setRecurringItems((prev) => prev.filter((r) => r.id !== id));
      setSkips((prev) => prev.filter((s) => s.recurring_item_id !== id));
      toast("info", "Recurring item deleted");
    },
    [apiFetch, toast]
  );

  const toggleSkipOccurrence = useCallback(
    async (recurringItemId: string, skipDate: string, skipped: boolean) => {
      const data = await apiFetch<{
        skipped: boolean;
        skip: BudgeterRecurringSkipRecord | null;
      }>(`/api/budgeter/recurring/${encodeURIComponent(recurringItemId)}/skip`, {
        method: "POST",
        body: JSON.stringify({ skip_date: skipDate, skipped }),
      });

      setSkips((prev) => {
        const filtered = prev.filter(
          (s) => !(s.recurring_item_id === recurringItemId && s.skip_date === skipDate)
        );
        return data.skipped && data.skip ? [...filtered, data.skip] : filtered;
      });
      toast("info", skipped ? `Skipped on ${skipDate}` : `Restored on ${skipDate}`);
    },
    [apiFetch, toast]
  );

  const createTransaction = useCallback(
    async (input: CreateTransactionInput) => {
      const data = await apiFetch<{
        transaction: BudgeterTransactionRecord;
        wallet: BudgeterWalletRecord | null;
      }>("/api/budgeter/transactions", {
        method: "POST",
        body: JSON.stringify(input),
      });
      setTransactions((prev) =>
        [data.transaction, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );
      if (data.wallet) setWallet(data.wallet);
      toast("success", `Logged "${data.transaction.title}"`);
      return data.transaction;
    },
    [apiFetch, toast]
  );

  const updateTransaction = useCallback(
    async (id: string, input: Partial<CreateTransactionInput>) => {
      const data = await apiFetch<{
        transaction: BudgeterTransactionRecord;
        wallet: BudgeterWalletRecord | null;
      }>(`/api/budgeter/transactions/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      });
      setTransactions((prev) =>
        prev
          .map((t) => (t.id === id ? data.transaction : t))
          .sort((a, b) => b.date.localeCompare(a.date))
      );
      if (data.wallet) setWallet(data.wallet);
      toast("success", `Updated "${data.transaction.title}"`);
      return data.transaction;
    },
    [apiFetch, toast]
  );

  const deleteTransaction = useCallback(
    async (id: string, revertWallet = true) => {
      const data = await apiFetch<{
        deleted: boolean;
        wallet: BudgeterWalletRecord | null;
      }>(
        `/api/budgeter/transactions/${encodeURIComponent(id)}?revertWallet=${revertWallet}`,
        { method: "DELETE" }
      );
      setTransactions((prev) => prev.filter((t) => t.id !== id));
      if (data.wallet) setWallet(data.wallet);
      toast("info", "Transaction deleted");
    },
    [apiFetch, toast]
  );

  const createDebt = useCallback(
    async (input: CreateDebtInput) => {
      const data = await apiFetch<{
        debt: DebtRecord;
        wallet: BudgeterWalletRecord | null;
      }>("/api/budgeter/debts", {
        method: "POST",
        body: JSON.stringify(input),
      });
      setDebts((prev) => [data.debt, ...prev]);
      if (data.wallet) setWallet(data.wallet);
      toast("success", `Logged debt for ${data.debt.person}`);
      return data.debt;
    },
    [apiFetch, toast]
  );

  const updateDebt = useCallback(
    async (
      id: string,
      input: Partial<CreateDebtInput> & { settled?: boolean; adjustWallet?: boolean }
    ) => {
      const data = await apiFetch<{
        debt: DebtRecord;
        payment: DebtPaymentRecord | null;
        wallet: BudgeterWalletRecord | null;
      }>(`/api/budgeter/debts/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      });
      setDebts((prev) => prev.map((d) => (d.id === id ? data.debt : d)));
      if (data.payment) {
        setDebtPayments((prev) => [data.payment!, ...prev]);
      }
      if (data.wallet) setWallet(data.wallet);
      toast("success", data.debt.settled ? "Debt marked settled" : "Debt updated");
      return data.debt;
    },
    [apiFetch, toast]
  );

  const deleteDebt = useCallback(
    async (id: string, revertWallet = true) => {
      const data = await apiFetch<{
        deleted: boolean;
        wallet: BudgeterWalletRecord | null;
      }>(`/api/budgeter/debts/${encodeURIComponent(id)}?revertWallet=${revertWallet}`, {
        method: "DELETE",
      });
      setDebts((prev) => prev.filter((d) => d.id !== id));
      setDebtPayments((prev) => prev.filter((p) => p.debt_id !== id));
      if (data.wallet) setWallet(data.wallet);
      toast("info", "Debt deleted");
    },
    [apiFetch, toast]
  );

  const addDebtPayment = useCallback(
    async (debtId: string, input: CreateDebtPaymentInput) => {
      const data = await apiFetch<{
        payment: DebtPaymentRecord;
        debt: DebtRecord;
        wallet: BudgeterWalletRecord | null;
      }>(`/api/budgeter/debts/${encodeURIComponent(debtId)}/payments`, {
        method: "POST",
        body: JSON.stringify(input),
      });
      setDebtPayments((prev) => [data.payment, ...prev]);
      setDebts((prev) => prev.map((d) => (d.id === debtId ? data.debt : d)));
      if (data.wallet) setWallet(data.wallet);
      toast(
        "success",
        data.debt.settled ? "Payment recorded — debt settled!" : "Partial payment recorded"
      );
      return data.payment;
    },
    [apiFetch, toast]
  );

  const deleteDebtPayment = useCallback(
    async (debtId: string, paymentId: string, revertWallet = true) => {
      const data = await apiFetch<{
        deleted: boolean;
        debt: DebtRecord;
        wallet: BudgeterWalletRecord | null;
      }>(
        `/api/budgeter/debts/${encodeURIComponent(debtId)}/payments/${encodeURIComponent(paymentId)}?revertWallet=${revertWallet}`,
        { method: "DELETE" }
      );
      setDebtPayments((prev) => prev.filter((p) => p.id !== paymentId));
      setDebts((prev) => prev.map((d) => (d.id === debtId ? data.debt : d)));
      if (data.wallet) setWallet(data.wallet);
      toast("info", "Payment removed");
    },
    [apiFetch, toast]
  );

  const settleContactDebts = useCallback(
    async (person: string, adjustWallet = true) => {
      const data = await apiFetch<{
        settledIds: string[];
        payments: DebtPaymentRecord[];
        wallet: BudgeterWalletRecord | null;
      }>("/api/budgeter/debts/settle-contact", {
        method: "POST",
        body: JSON.stringify({ person, adjustWallet }),
      });
      const settledSet = new Set(data.settledIds);
      setDebts((prev) =>
        prev.map((d) => (settledSet.has(d.id) ? { ...d, settled: true } : d))
      );
      if (data.payments.length > 0) {
        setDebtPayments((prev) => [...data.payments, ...prev]);
      }
      if (data.wallet) setWallet(data.wallet);
      toast("success", `Settled all open balances with ${person}`);
    },
    [apiFetch, toast]
  );

  return {
    user,
    loading,
    error,
    wallet,
    labels,
    recurringItems,
    transactions,
    skips,
    debts,
    debtPayments,
    refresh,
    updateWallet,
    createLabel,
    updateLabel,
    deleteLabel,
    createRecurring,
    updateRecurring,
    deleteRecurring,
    toggleSkipOccurrence,
    createTransaction,
    updateTransaction,
    deleteTransaction,
    createDebt,
    updateDebt,
    deleteDebt,
    addDebtPayment,
    deleteDebtPayment,
    settleContactDebts,
  };
}
