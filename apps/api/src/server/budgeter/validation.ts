import type {
  BudgeterCadence,
  BudgeterCurrency,
  BudgeterFlowType,
  BudgeterLabelColor,
  BudgeterLabelKind,
  BudgeterRecurringItemRecord,
  BudgeterTransactionRecord,
  BudgeterWalletRecord,
  DebtDirection,
  DebtPaymentRecord,
  DebtRecord,
} from "@mono/database";

export const ALLOWED_CURRENCIES: readonly BudgeterCurrency[] = [
  "PHP",
  "USD",
  "EUR",
  "JPY",
  "SGD",
];

export const ALLOWED_LABEL_COLORS: readonly BudgeterLabelColor[] = [
  "emerald",
  "blue",
  "violet",
  "orange",
  "yellow",
  "rose",
  "neutral",
];

export const ALLOWED_FLOW_TYPES: readonly BudgeterFlowType[] = ["expense", "income"];
export const ALLOWED_LABEL_KINDS: readonly BudgeterLabelKind[] = ["expense", "income", "both"];
export const ALLOWED_CADENCES: readonly BudgeterCadence[] = [
  "monthly",
  "weekly",
  "biweekly",
  "semimonthly",
  "yearly",
];

export interface StarterLabelSeed {
  name: string;
  icon: string;
  color: BudgeterLabelColor;
  kind: BudgeterLabelKind;
}

export const STARTER_LABELS: readonly StarterLabelSeed[] = [
  { name: "Streaming", icon: "Tv", color: "violet", kind: "expense" },
  { name: "Food & Dining", icon: "Utensils", color: "orange", kind: "expense" },
  { name: "Groceries", icon: "ShoppingCart", color: "emerald", kind: "expense" },
  { name: "Transport", icon: "Car", color: "blue", kind: "expense" },
  { name: "Utilities", icon: "Zap", color: "yellow", kind: "expense" },
  { name: "Housing", icon: "Home", color: "neutral", kind: "expense" },
  { name: "Gaming", icon: "Gamepad2", color: "violet", kind: "expense" },
  { name: "Shopping", icon: "ShoppingBag", color: "rose", kind: "expense" },
  { name: "Health", icon: "HeartPulse", color: "rose", kind: "expense" },
  { name: "Salary", icon: "Briefcase", color: "emerald", kind: "income" },
  { name: "Freelance", icon: "Laptop", color: "blue", kind: "income" },
  { name: "Savings", icon: "PiggyBank", color: "emerald", kind: "both" },
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

export function roundMoney(value: number): number {
  return Number(value.toFixed(2));
}

export function normalizeWallet(row: Record<string, unknown>): BudgeterWalletRecord {
  return {
    ...(row as unknown as BudgeterWalletRecord),
    current_balance: Number(row.current_balance ?? 0),
  };
}

export function normalizeRecurring(row: Record<string, unknown>): BudgeterRecurringItemRecord {
  return {
    ...(row as unknown as BudgeterRecurringItemRecord),
    amount: Number(row.amount ?? 0),
  };
}

export function normalizeTransaction(row: Record<string, unknown>): BudgeterTransactionRecord {
  return {
    ...(row as unknown as BudgeterTransactionRecord),
    amount: Number(row.amount ?? 0),
  };
}

export function signedDelta(type: BudgeterFlowType, amount: number): number {
  return type === "income" ? roundMoney(amount) : roundMoney(-amount);
}

export function validateWalletInput(body: unknown):
  | { current_balance?: number; currency?: BudgeterCurrency }
  | { error: string } {
  if (!body || typeof body !== "object") {
    return { error: "Invalid wallet payload" };
  }
  const raw = body as { current_balance?: unknown; currency?: unknown };
  const result: { current_balance?: number; currency?: BudgeterCurrency } = {};

  if (raw.current_balance !== undefined) {
    const bal = Number(raw.current_balance);
    if (!Number.isFinite(bal) || Math.abs(bal) > 9_999_999_999.99) {
      return { error: "Wallet balance must be a valid finite number" };
    }
    result.current_balance = roundMoney(bal);
  }

  if (raw.currency !== undefined) {
    if (
      typeof raw.currency !== "string" ||
      !ALLOWED_CURRENCIES.includes(raw.currency as BudgeterCurrency)
    ) {
      return { error: `Currency must be one of: ${ALLOWED_CURRENCIES.join(", ")}` };
    }
    result.currency = raw.currency as BudgeterCurrency;
  }

  if (result.current_balance === undefined && result.currency === undefined) {
    return { error: "Provide current_balance and/or currency to update" };
  }

  return result;
}

export function validateLabelInput(
  body: unknown,
  partial = false
):
  | {
      name?: string;
      icon?: string;
      color?: BudgeterLabelColor;
      kind?: BudgeterLabelKind;
    }
  | { error: string } {
  if (!body || typeof body !== "object") {
    return { error: "Invalid label payload" };
  }
  const raw = body as Record<string, unknown>;
  const out: {
    name?: string;
    icon?: string;
    color?: BudgeterLabelColor;
    kind?: BudgeterLabelKind;
  } = {};

  if (!partial || raw.name !== undefined) {
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!name || name.length > 60) {
      return { error: "Label name must be between 1 and 60 characters" };
    }
    out.name = name;
  }

  if (!partial || raw.icon !== undefined) {
    const icon = typeof raw.icon === "string" ? raw.icon.trim() : "Tag";
    if (!icon || icon.length > 50) {
      return { error: "Icon key must be between 1 and 50 characters" };
    }
    out.icon = icon;
  }

  if (!partial || raw.color !== undefined) {
    const color = raw.color ?? "violet";
    if (
      typeof color !== "string" ||
      !ALLOWED_LABEL_COLORS.includes(color as BudgeterLabelColor)
    ) {
      return { error: `Color must be one of: ${ALLOWED_LABEL_COLORS.join(", ")}` };
    }
    out.color = color as BudgeterLabelColor;
  }

  if (!partial || raw.kind !== undefined) {
    const kind = raw.kind ?? "both";
    if (
      typeof kind !== "string" ||
      !ALLOWED_LABEL_KINDS.includes(kind as BudgeterLabelKind)
    ) {
      return { error: `Kind must be one of: ${ALLOWED_LABEL_KINDS.join(", ")}` };
    }
    out.kind = kind as BudgeterLabelKind;
  }

  return out;
}

function parseOptionalInt(
  value: unknown,
  min: number,
  max: number,
  field: string
): number | null | { error: string } {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num < min || num > max) {
    return { error: `${field} must be an integer between ${min} and ${max}` };
  }
  return num;
}

export interface ValidatedRecurringFields {
  title?: string;
  amount?: number;
  type?: BudgeterFlowType;
  cadence?: BudgeterCadence;
  day_of_month?: number | null;
  second_day_of_month?: number | null;
  day_of_week?: number | null;
  month_of_year?: number | null;
  start_date?: string;
  end_date?: string | null;
  active?: boolean;
  label_id?: string | null;
  icon_override?: string | null;
  note?: string;
}

export function validateRecurringInput(
  body: unknown,
  partial = false
): ValidatedRecurringFields | { error: string } {
  if (!body || typeof body !== "object") {
    return { error: "Invalid recurring item payload" };
  }
  const raw = body as Record<string, unknown>;
  const out: ValidatedRecurringFields = {};

  if (!partial || raw.title !== undefined) {
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    if (!title || title.length > 120) {
      return { error: "Title must be between 1 and 120 characters" };
    }
    out.title = title;
  }

  if (!partial || raw.amount !== undefined) {
    const amount = Number(raw.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 9_999_999_999.99) {
      return { error: "Amount must be a positive number" };
    }
    out.amount = roundMoney(amount);
  }

  if (!partial || raw.type !== undefined) {
    if (
      typeof raw.type !== "string" ||
      !ALLOWED_FLOW_TYPES.includes(raw.type as BudgeterFlowType)
    ) {
      return { error: "Type must be 'expense' or 'income'" };
    }
    out.type = raw.type as BudgeterFlowType;
  }

  if (!partial || raw.cadence !== undefined) {
    const cadence = raw.cadence ?? "monthly";
    if (
      typeof cadence !== "string" ||
      !ALLOWED_CADENCES.includes(cadence as BudgeterCadence)
    ) {
      return { error: `Cadence must be one of: ${ALLOWED_CADENCES.join(", ")}` };
    }
    out.cadence = cadence as BudgeterCadence;
  }

  if (!partial || raw.day_of_month !== undefined) {
    const parsed = parseOptionalInt(raw.day_of_month, 1, 31, "day_of_month");
    if (parsed && typeof parsed === "object") return parsed;
    out.day_of_month = parsed;
  }

  if (!partial || raw.second_day_of_month !== undefined) {
    const parsed = parseOptionalInt(raw.second_day_of_month, 1, 31, "second_day_of_month");
    if (parsed && typeof parsed === "object") return parsed;
    out.second_day_of_month = parsed;
  }

  if (!partial || raw.day_of_week !== undefined) {
    const parsed = parseOptionalInt(raw.day_of_week, 0, 6, "day_of_week");
    if (parsed && typeof parsed === "object") return parsed;
    out.day_of_week = parsed;
  }

  if (!partial || raw.month_of_year !== undefined) {
    const parsed = parseOptionalInt(raw.month_of_year, 1, 12, "month_of_year");
    if (parsed && typeof parsed === "object") return parsed;
    out.month_of_year = parsed;
  }

  if (!partial || raw.start_date !== undefined) {
    const startDate = raw.start_date ?? new Date().toISOString().slice(0, 10);
    if (!isValidIsoDate(startDate)) {
      return { error: "start_date must be a valid YYYY-MM-DD date" };
    }
    out.start_date = startDate;
  }

  if (!partial || raw.end_date !== undefined) {
    if (raw.end_date === null || raw.end_date === undefined || raw.end_date === "") {
      out.end_date = null;
    } else if (!isValidIsoDate(raw.end_date)) {
      return { error: "end_date must be a valid YYYY-MM-DD date or null" };
    } else {
      out.end_date = raw.end_date;
    }
  }

  if (out.start_date && out.end_date && out.end_date < out.start_date) {
    return { error: "end_date cannot be earlier than start_date" };
  }

  if (!partial || raw.active !== undefined) {
    out.active = typeof raw.active === "boolean" ? raw.active : true;
  }

  if (!partial || raw.label_id !== undefined) {
    out.label_id =
      typeof raw.label_id === "string" && raw.label_id.trim().length > 0
        ? raw.label_id.trim()
        : null;
  }

  if (!partial || raw.icon_override !== undefined) {
    out.icon_override =
      typeof raw.icon_override === "string" && raw.icon_override.trim().length > 0
        ? raw.icon_override.trim().slice(0, 50)
        : null;
  }

  if (!partial || raw.note !== undefined) {
    out.note = typeof raw.note === "string" ? raw.note.trim().slice(0, 500) : "";
  }

  return out;
}

export interface ValidatedTransactionFields {
  title?: string;
  amount?: number;
  type?: BudgeterFlowType;
  date?: string;
  label_id?: string | null;
  icon_override?: string | null;
  note?: string;
  applied_to_wallet?: boolean;
}

export function validateTransactionInput(
  body: unknown,
  partial = false
): ValidatedTransactionFields | { error: string } {
  if (!body || typeof body !== "object") {
    return { error: "Invalid transaction payload" };
  }
  const raw = body as Record<string, unknown>;
  const out: ValidatedTransactionFields = {};

  if (!partial || raw.title !== undefined) {
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    if (!title || title.length > 120) {
      return { error: "Title must be between 1 and 120 characters" };
    }
    out.title = title;
  }

  if (!partial || raw.amount !== undefined) {
    const amount = Number(raw.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 9_999_999_999.99) {
      return { error: "Amount must be a positive number" };
    }
    out.amount = roundMoney(amount);
  }

  if (!partial || raw.type !== undefined) {
    if (
      typeof raw.type !== "string" ||
      !ALLOWED_FLOW_TYPES.includes(raw.type as BudgeterFlowType)
    ) {
      return { error: "Type must be 'expense' or 'income'" };
    }
    out.type = raw.type as BudgeterFlowType;
  }

  if (!partial || raw.date !== undefined) {
    const dateVal = raw.date ?? new Date().toISOString().slice(0, 10);
    if (!isValidIsoDate(dateVal)) {
      return { error: "date must be a valid YYYY-MM-DD date" };
    }
    out.date = dateVal;
  }

  if (!partial || raw.label_id !== undefined) {
    out.label_id =
      typeof raw.label_id === "string" && raw.label_id.trim().length > 0
        ? raw.label_id.trim()
        : null;
  }

  if (!partial || raw.icon_override !== undefined) {
    out.icon_override =
      typeof raw.icon_override === "string" && raw.icon_override.trim().length > 0
        ? raw.icon_override.trim().slice(0, 50)
        : null;
  }

  if (!partial || raw.note !== undefined) {
    out.note = typeof raw.note === "string" ? raw.note.trim().slice(0, 500) : "";
  }

  if (typeof raw.applied_to_wallet === "boolean") {
    out.applied_to_wallet = raw.applied_to_wallet;
  }

  return out;
}

export const ALLOWED_DEBT_DIRECTIONS: readonly DebtDirection[] = ["they_owe_me", "i_owe_them"];

export function normalizeDebt(row: Record<string, unknown>): DebtRecord {
  return {
    ...(row as unknown as DebtRecord),
    amount: Number(row.amount ?? 0),
    applied_to_wallet: Boolean(row.applied_to_wallet),
  };
}

export function normalizeDebtPayment(row: Record<string, unknown>): DebtPaymentRecord {
  return {
    ...(row as unknown as DebtPaymentRecord),
    amount: Number(row.amount ?? 0),
    applied_to_wallet: Boolean(row.applied_to_wallet),
  };
}

export function debtCreationWalletDelta(direction: DebtDirection, amount: number): number {
  return direction === "they_owe_me" ? roundMoney(-amount) : roundMoney(amount);
}

export function debtPaymentWalletDelta(direction: DebtDirection, amount: number): number {
  return direction === "they_owe_me" ? roundMoney(amount) : roundMoney(-amount);
}

export interface ValidatedDebtFields {
  person?: string;
  amount?: number;
  direction?: DebtDirection;
  note?: string;
  date?: string;
  due_date?: string | null;
  settled?: boolean;
  applied_to_wallet?: boolean;
}

export function validateDebtInput(
  body: unknown,
  partial = false
): ValidatedDebtFields | { error: string } {
  if (!body || typeof body !== "object") {
    return { error: "Invalid debt payload" };
  }
  const raw = body as Record<string, unknown>;
  const out: ValidatedDebtFields = {};

  if (!partial || raw.person !== undefined) {
    const person = typeof raw.person === "string" ? raw.person.trim() : "";
    if (!person || person.length > 120) {
      return { error: "Person name must be between 1 and 120 characters" };
    }
    out.person = person;
  }

  if (!partial || raw.amount !== undefined) {
    const amount = Number(raw.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 9_999_999_999.99) {
      return { error: "Amount must be a positive number" };
    }
    out.amount = roundMoney(amount);
  }

  if (!partial || raw.direction !== undefined) {
    const direction = raw.direction ?? "they_owe_me";
    if (
      typeof direction !== "string" ||
      !ALLOWED_DEBT_DIRECTIONS.includes(direction as DebtDirection)
    ) {
      return { error: "Direction must be 'they_owe_me' or 'i_owe_them'" };
    }
    out.direction = direction as DebtDirection;
  }

  if (!partial || raw.note !== undefined) {
    out.note = typeof raw.note === "string" ? raw.note.trim().slice(0, 500) : "";
  }

  if (!partial || raw.date !== undefined) {
    const dateVal = raw.date ?? new Date().toISOString().slice(0, 10);
    if (!isValidIsoDate(dateVal)) {
      return { error: "date must be a valid YYYY-MM-DD date" };
    }
    out.date = dateVal;
  }

  if (!partial || raw.due_date !== undefined) {
    if (raw.due_date === null || raw.due_date === undefined || raw.due_date === "") {
      out.due_date = null;
    } else if (!isValidIsoDate(raw.due_date)) {
      return { error: "due_date must be a valid YYYY-MM-DD date or null" };
    } else {
      out.due_date = raw.due_date;
    }
  }

  if (typeof raw.settled === "boolean") {
    out.settled = raw.settled;
  }

  if (typeof raw.applied_to_wallet === "boolean") {
    out.applied_to_wallet = raw.applied_to_wallet;
  }

  return out;
}

export interface ValidatedDebtPaymentFields {
  amount: number;
  date: string;
  note: string;
  adjustWallet: boolean;
}

export function validateDebtPaymentInput(
  body: unknown
): ValidatedDebtPaymentFields | { error: string } {
  if (!body || typeof body !== "object") {
    return { error: "Invalid payment payload" };
  }
  const raw = body as Record<string, unknown>;
  const amount = Number(raw.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 9_999_999_999.99) {
    return { error: "Payment amount must be a positive number" };
  }

  const dateVal = raw.date ?? new Date().toISOString().slice(0, 10);
  if (!isValidIsoDate(dateVal)) {
    return { error: "Payment date must be a valid YYYY-MM-DD date" };
  }

  const note = typeof raw.note === "string" ? raw.note.trim().slice(0, 500) : "";
  const adjustWallet = typeof raw.adjustWallet === "boolean" ? raw.adjustWallet : true;

  return {
    amount: roundMoney(amount),
    date: dateVal,
    note,
    adjustWallet,
  };
}
