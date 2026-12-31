"use client";

import { useMemo, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  HandCoins,
  Plus,
  ReceiptText,
  Repeat,
  Sparkles,
  Wallet,
} from "lucide-react";
import { AuthNavbar } from "@mono/auth";
import { Button } from "@mono/components";
import { RoseChatModalProvider, useRoseChatModal } from "@mono/rose";
import {
  useBudgeter,
  type CreateRecurringInput,
  type CreateTransactionInput,
} from "@/hooks/useBudgeter";
import { formatCurrency } from "@/lib/currency";
import {
  computeMonthlyPnL,
  computeMultiMonthTrend,
  parseDate,
  todayDateString,
} from "@/lib/projection";
import type {
  BudgeterRecurringItemRecord,
  BudgeterTab,
  BudgeterTransactionRecord,
} from "@/lib/types";
import { BudgeterRoseAssistant } from "./BudgeterRoseAssistant";
import { CalendarView } from "./CalendarView";
import { DebtModal } from "./DebtModal";
import { DebtsView } from "./DebtsView";
import { KpiStrip } from "./KpiStrip";
import { RecurringModal } from "./RecurringModal";
import { RecurringView } from "./RecurringView";
import { ReportsView } from "./ReportsView";
import { TransactionModal } from "./TransactionModal";
import { TransactionsView } from "./TransactionsView";
import { WalletModal } from "./WalletModal";

function AskRoseNavbarButton() {
  const { open } = useRoseChatModal();
  return (
    <Button size="sm" variant="secondary" onClick={open} aria-label="Ask Rose AI">
      <Sparkles size={14} /> Ask Rose
    </Button>
  );
}

export function BudgeterWorkspace() {
  return (
    <RoseChatModalProvider>
      <BudgeterWorkspaceInner />
    </RoseChatModalProvider>
  );
}

function BudgeterWorkspaceInner() {
  const todayStr = useMemo(() => todayDateString(), []);
  const todayTuple = useMemo(() => parseDate(todayStr), [todayStr]);

  const {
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
  } = useBudgeter();

  const [activeTab, setActiveTab] = useState<BudgeterTab>("calendar");
  const [viewYear, setViewYear] = useState(todayTuple.year);
  const [viewMonth, setViewMonth] = useState(todayTuple.month);
  const [selectedDate, setSelectedDate] = useState(todayStr);

  const [walletOpen, setWalletOpen] = useState(false);
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<BudgeterRecurringItemRecord | null>(null);
  const [recDefaultDate, setRecDefaultDate] = useState<string | undefined>(undefined);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<BudgeterTransactionRecord | null>(null);
  const [txDefaultDate, setTxDefaultDate] = useState<string | undefined>(undefined);
  const [debtModalOpen, setDebtModalOpen] = useState(false);

  const existingContacts = useMemo(
    () => Array.from(new Set(debts.map((d) => d.person))).sort((a, b) => a.localeCompare(b)),
    [debts]
  );

  const monthlyReport = useMemo(
    () =>
      computeMonthlyPnL({
        year: viewYear,
        month: viewMonth,
        recurringItems,
        transactions,
        skips,
        labels,
        currentBalance: wallet.current_balance,
        todayStr,
      }),
    [labels, recurringItems, skips, todayStr, transactions, viewMonth, viewYear, wallet.current_balance]
  );

  const trend = useMemo(
    () =>
      computeMultiMonthTrend({
        centerYear: viewYear,
        centerMonth: viewMonth,
        monthsBefore: 3,
        monthsAfter: 2,
        recurringItems,
        transactions,
        skips,
        labels,
        currentBalance: wallet.current_balance,
        todayStr,
      }),
    [labels, recurringItems, skips, todayStr, transactions, viewMonth, viewYear, wallet.current_balance]
  );

  const activeSubCount = useMemo(
    () => recurringItems.filter((r) => r.active && r.type === "expense").length,
    [recurringItems]
  );

  const openPlaceRecurring = (date?: string) => {
    setEditingRec(null);
    setRecDefaultDate(date ?? selectedDate);
    setRecModalOpen(true);
  };

  const openEditRecurring = (item: BudgeterRecurringItemRecord) => {
    setEditingRec(item);
    setRecDefaultDate(item.start_date);
    setRecModalOpen(true);
  };

  const openLogTransaction = (date?: string) => {
    setEditingTx(null);
    setTxDefaultDate(date ?? selectedDate);
    setTxModalOpen(true);
  };

  const openEditTransaction = (tx: BudgeterTransactionRecord) => {
    setEditingTx(tx);
    setTxDefaultDate(tx.date);
    setTxModalOpen(true);
  };

  const handleSaveRecurring = async (input: CreateRecurringInput, editingId?: string) => {
    if (editingId) {
      await updateRecurring(editingId, input);
    } else {
      await createRecurring(input);
    }
  };

  const handleSaveTransaction = async (input: CreateTransactionInput, editingId?: string) => {
    if (editingId) {
      await updateTransaction(editingId, input);
    } else {
      await createTransaction(input);
    }
  };

  const handleMonthChange = (y: number, m: number) => {
    setViewYear(y);
    setViewMonth(m);
  };

  return (
    <div className="bdg-body">
      <AuthNavbar
        variant="tabs"
        showDisplayMenuItem
        brand={
          <span className="bdg-brand">
            <Wallet size={20} className="bdg-brand-icon" />
            <span>Budgeter</span>
          </span>
        }
        links={[
          {
            label: "Calendar",
            active: activeTab === "calendar",
            icon: <CalendarDays size={15} />,
            onClick: () => setActiveTab("calendar"),
          },
          {
            label: "Reports",
            active: activeTab === "reports",
            icon: <BarChart3 size={15} />,
            onClick: () => setActiveTab("reports"),
          },
          {
            label: "Subscriptions",
            active: activeTab === "subscriptions",
            icon: <Repeat size={15} />,
            onClick: () => setActiveTab("subscriptions"),
          },
          {
            label: "Transactions",
            active: activeTab === "transactions",
            icon: <ReceiptText size={15} />,
            onClick: () => setActiveTab("transactions"),
          },
          {
            label: "Debts",
            active: activeTab === "debts",
            icon: <HandCoins size={15} />,
            onClick: () => setActiveTab("debts"),
          },
        ]}
        actions={
          <div className="bdg-nav-actions">
            <AskRoseNavbarButton />
            <Button size="sm" variant="secondary" onClick={() => setWalletOpen(true)}>
              <Wallet size={14} /> {formatCurrency(wallet.current_balance, wallet.currency, { compact: true })}
            </Button>
            <Button size="sm" variant="primary" onClick={() => openPlaceRecurring(selectedDate)}>
              <Plus size={14} /> Add
            </Button>
          </div>
        }
      />

      <main className="bdg-main">
        {error ? (
          <div className="bdg-error-banner" role="alert">
            <span>{error}</span>
            <Button size="sm" variant="secondary" onClick={() => void refresh()}>
              Retry
            </Button>
          </div>
        ) : null}

        <KpiStrip
          loading={loading}
          currentBalance={wallet.current_balance}
          currency={wallet.currency}
          monthlyReport={monthlyReport}
          activeSubCount={activeSubCount}
          onEditWallet={() => setWalletOpen(true)}
        />

        <hr className="bdg-divider" />

        {activeTab === "calendar" ? (
          <CalendarView
            loading={loading}
            year={viewYear}
            month={viewMonth}
            todayStr={todayStr}
            selectedDate={selectedDate}
            currentBalance={wallet.current_balance}
            currency={wallet.currency}
            labels={labels}
            recurringItems={recurringItems}
            transactions={transactions}
            skips={skips}
            debts={debts}
            debtPayments={debtPayments}
            onMonthChange={handleMonthChange}
            onSelectDate={setSelectedDate}
            onPlaceRecurring={openPlaceRecurring}
            onLogTransaction={openLogTransaction}
            onToggleSkip={(id, d, s) => void toggleSkipOccurrence(id, d, s)}
            onDeleteTransaction={(id) => void deleteTransaction(id)}
          />
        ) : null}

        {activeTab === "reports" ? (
          <ReportsView
            loading={loading}
            year={viewYear}
            month={viewMonth}
            currency={wallet.currency}
            report={monthlyReport}
            trend={trend}
            labels={labels}
            onMonthChange={handleMonthChange}
          />
        ) : null}

        {activeTab === "subscriptions" ? (
          <RecurringView
            loading={loading}
            todayStr={todayStr}
            currency={wallet.currency}
            labels={labels}
            recurringItems={recurringItems}
            skips={skips}
            onAdd={() => openPlaceRecurring(selectedDate)}
            onEdit={openEditRecurring}
            onToggleActive={(item) => void updateRecurring(item.id, { active: !item.active })}
            onDelete={(id) => void deleteRecurring(id)}
          />
        ) : null}

        {activeTab === "transactions" ? (
          <TransactionsView
            loading={loading}
            currency={wallet.currency}
            labels={labels}
            transactions={transactions}
            onAddTransaction={() => openLogTransaction(selectedDate)}
            onEditTransaction={openEditTransaction}
            onDeleteTransaction={(id) => void deleteTransaction(id)}
            onCreateLabel={createLabel}
            onUpdateLabel={updateLabel}
            onDeleteLabel={deleteLabel}
          />
        ) : null}

        {activeTab === "debts" ? (
          <DebtsView
            loading={loading}
            currency={wallet.currency}
            debts={debts}
            debtPayments={debtPayments}
            onAddDebt={() => setDebtModalOpen(true)}
            onAddPayment={addDebtPayment}
            onDeletePayment={(debtId, paymentId) => deleteDebtPayment(debtId, paymentId)}
            onToggleSettled={(debtId, settled) => updateDebt(debtId, { settled, adjustWallet: true })}
            onDeleteDebt={(debtId) => deleteDebt(debtId)}
            onSettleContact={(person) => settleContactDebts(person, true)}
          />
        ) : null}
      </main>

      <WalletModal
        open={walletOpen}
        wallet={wallet}
        onClose={() => setWalletOpen(false)}
        onSave={updateWallet}
      />

      <RecurringModal
        open={recModalOpen}
        labels={labels}
        defaultDate={recDefaultDate}
        editing={editingRec}
        onClose={() => setRecModalOpen(false)}
        onSave={handleSaveRecurring}
      />

      <TransactionModal
        open={txModalOpen}
        labels={labels}
        defaultDate={txDefaultDate}
        editing={editingTx}
        onClose={() => setTxModalOpen(false)}
        onSave={handleSaveTransaction}
      />

      <DebtModal
        open={debtModalOpen}
        existingContacts={existingContacts}
        defaultDate={selectedDate}
        onClose={() => setDebtModalOpen(false)}
        onSave={createDebt}
      />

      <BudgeterRoseAssistant onMutated={() => void refresh()} />
    </div>
  );
}
