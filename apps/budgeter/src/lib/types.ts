import type {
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
} from "@mono/database";

export type {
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
};

export type BudgeterTab =
  | "calendar"
  | "reports"
  | "subscriptions"
  | "transactions"
  | "debts";

export interface RecurringOccurrence {
  recurringItem: BudgeterRecurringItemRecord;
  date: string;
  skipped: boolean;
}

export interface DateProjectionResult {
  date: string;
  expectedRecurringOnly: number;
  expectedWithOneTime: number;
  deltaFromToday: number;
  deltaWithOneTime: number;
  daysFromToday: number;
  upcomingRecurringCount: number;
  upcomingRecurringNet: number;
  occurrencesOnDate: RecurringOccurrence[];
  transactionsOnDate: BudgeterTransactionRecord[];
}

export interface CalendarDayCell {
  date: string;
  day: number;
  month: number;
  year: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
  expectedBalance: number;
  expectedBalanceWithOneTime: number;
  recurringIncome: number;
  recurringExpense: number;
  oneTimeIncome: number;
  oneTimeExpense: number;
  occurrences: RecurringOccurrence[];
  transactions: BudgeterTransactionRecord[];
}

export interface LabelBreakdownItem {
  labelId: string | null;
  name: string;
  icon: string;
  color: BudgeterLabelColor;
  total: number;
  recurringTotal: number;
  oneTimeTotal: number;
  sharePercent: number;
}

export interface MonthlyPnLReport {
  year: number;
  month: number;
  label: string;
  recurringIncome: number;
  oneTimeIncome: number;
  totalIncome: number;
  recurringExpense: number;
  oneTimeExpense: number;
  totalExpense: number;
  netPnL: number;
  savingsRate: number;
  projectedEndBalance: number;
  projectedEndBalanceWithOneTime: number;
  expenseByLabel: LabelBreakdownItem[];
  incomeByLabel: LabelBreakdownItem[];
  occurrences: RecurringOccurrence[];
  transactions: BudgeterTransactionRecord[];
}

export interface MultiMonthTrendPoint {
  year: number;
  month: number;
  shortLabel: string;
  totalIncome: number;
  recurringExpense: number;
  oneTimeExpense: number;
  totalExpense: number;
  netPnL: number;
  endBalance: number;
  isFutureMonth: boolean;
  isCurrentMonth: boolean;
}

export interface DebtWithProgress {
  debt: DebtRecord;
  paidAmount: number;
  remainingAmount: number;
  percentPaid: number;
  payments: DebtPaymentRecord[];
  isEffectivelySettled: boolean;
}

export interface ContactDebtSummary {
  person: string;
  owedToMe: number;
  iOwe: number;
  netBalance: number;
  totalOriginal: number;
  totalPaid: number;
  unsettledCount: number;
  entries: DebtWithProgress[];
}

export interface DebtTotals {
  totalOwedToMe: number;
  totalIOwe: number;
  netPosition: number;
  unsettledCount: number;
}

export interface BudgeterBootstrapPayload {
  wallet: BudgeterWalletRecord;
  labels: BudgeterLabelRecord[];
  recurringItems: BudgeterRecurringItemRecord[];
  transactions: BudgeterTransactionRecord[];
  skips: BudgeterRecurringSkipRecord[];
  debts?: DebtRecord[];
  debtPayments?: DebtPaymentRecord[];
}
