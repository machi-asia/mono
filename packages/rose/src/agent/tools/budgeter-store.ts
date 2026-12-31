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
import { getMemoryToolContext } from "./memory-store";

export const STARTER_BUDGETER_LABELS: ReadonlyArray<{
  name: string;
  icon: string;
  color: BudgeterLabelColor;
  kind: BudgeterLabelKind;
}> = [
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
let currentBudgeterClientDate: string | null = null;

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

export function setBudgeterClientDate(date?: string | null): void {
  currentBudgeterClientDate = isValidIsoDate(date) ? date : null;
}

export function clearBudgeterClientDate(): void {
  currentBudgeterClientDate = null;
}

export function getBudgeterTodayDate(): string {
  if (currentBudgeterClientDate) return currentBudgeterClientDate;
  return new Date().toISOString().slice(0, 10);
}

function roundMoney(v: number): number {
  return Number(v.toFixed(2));
}

function parseDateTuple(dateStr: string) {
  const [year, month, day] = dateStr.split("-").map(Number);
  return { year, month, day };
}

function daysInMonthUtc(year: number, month: number): number {
  if (month === 2) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

function toDayNumber(dateStr: string): number {
  const { year, month, day } = parseDateTuple(dateStr);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function fromDayNumber(dayNum: number): string {
  const d = new Date(dayNum * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dayOfWeekUtc(dateStr: string): number {
  const { year, month, day } = parseDateTuple(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function occursOnDate(item: BudgeterRecurringItemRecord, dateStr: string): boolean {
  if (!item.active) return false;
  if (dateStr < item.start_date) return false;
  if (item.end_date && dateStr > item.end_date) return false;

  const target = parseDateTuple(dateStr);
  const start = parseDateTuple(item.start_date);
  const dim = daysInMonthUtc(target.year, target.month);

  switch (item.cadence) {
    case "monthly":
      return target.day === Math.min(item.day_of_month ?? start.day, dim);
    case "semimonthly": {
      const d1 = Math.min(item.day_of_month ?? 15, dim);
      const d2 = Math.min(item.second_day_of_month ?? 30, dim);
      return target.day === d1 || target.day === d2;
    }
    case "weekly":
      return dayOfWeekUtc(dateStr) === (item.day_of_week ?? dayOfWeekUtc(item.start_date));
    case "biweekly": {
      const diff = toDayNumber(dateStr) - toDayNumber(item.start_date);
      return diff >= 0 && diff % 14 === 0;
    }
    case "yearly":
      return (
        target.month === (item.month_of_year ?? start.month) &&
        target.day === Math.min(item.day_of_month ?? start.day, dim)
      );
    default:
      return false;
  }
}

interface LabelRule {
  re: RegExp;
  label: string;
  icon: string;
  color: BudgeterLabelColor;
}

const LABEL_RULES: readonly LabelRule[] = [
  { re: /youtube|netflix|disney|hbo|crunchyroll|prime\s*video/i, label: "Streaming", icon: "Tv", color: "violet" },
  { re: /spotify|apple\s*music|tidal|deezer|soundcloud/i, label: "Streaming", icon: "Music", color: "violet" },
  { re: /chatgpt|claude|gemini|openai|cursor|copilot|\bai\b/i, label: "Streaming", icon: "Sparkles", color: "violet" },
  { re: /coffee|starbucks|cafe|latte|espresso|boba|milk\s*tea|matcha/i, label: "Food & Dining", icon: "Coffee", color: "orange" },
  { re: /lunch|dinner|breakfast|meal|jollibee|mcdo|food|grabfood|restaurant|pizza|ramen|burger|chicken|snack|burrito|taco|sushi|pasta|noodles|rice|sandwich|bakery|pastry|donut|cake|steak|bbq|kfc|wendys|chowking|mang\s*inasal|greenwich|shakeys|diner|eatery|milk/i, label: "Food & Dining", icon: "Utensils", color: "orange" },
  { re: /grocer|supermarket|puregold|snr|landers|savemore|market/i, label: "Groceries", icon: "ShoppingCart", color: "emerald" },
  { re: /gas|fuel|petrol|diesel|shell|petron|caltex/i, label: "Transport", icon: "Fuel", color: "blue" },
  { re: /grab|angkas|joyride|uber|taxi|commute|bus|mrt|lrt|toll|parking|fare|jeep/i, label: "Transport", icon: "Car", color: "blue" },
  { re: /wifi|internet|pldt|converge|globe\s*fiber|fiber/i, label: "Utilities", icon: "Wifi", color: "yellow" },
  { re: /icloud|google\s*one|dropbox|aws|vercel|supabase|domain|hosting|vps/i, label: "Utilities", icon: "Cloud", color: "yellow" },
  { re: /meralco|electric|power|water|maynilad|utility|bill|load|sim/i, label: "Utilities", icon: "Zap", color: "yellow" },
  { re: /rent|condo|hoa|mortgage|lease|apartment/i, label: "Housing", icon: "Home", color: "neutral" },
  { re: /steam|ps5|playstation|xbox|nintendo|valorant|genshin|game|gaming|roblox|minecraft/i, label: "Gaming", icon: "Gamepad2", color: "violet" },
  { re: /shopee|lazada|amazon|keyboard|mouse|shirt|shoes|clothes|shopping|uniqlo|parcel/i, label: "Shopping", icon: "ShoppingBag", color: "rose" },
  { re: /gym|fitness|workout|yoga|crossfit/i, label: "Health", icon: "Dumbbell", color: "rose" },
  { re: /pharmacy|watsons|mercury|doctor|clinic|hospital|medicine|vitamin|dental|health/i, label: "Health", icon: "HeartPulse", color: "rose" },
  { re: /salary|payroll|payday|sweldo|bonus|wage/i, label: "Salary", icon: "Briefcase", color: "emerald" },
  { re: /freelance|client|retainer|commission|gig|payout/i, label: "Freelance", icon: "Laptop", color: "blue" },
  { re: /saving|mp2|emergency|invest|dividend|deposit/i, label: "Savings", icon: "PiggyBank", color: "emerald" },
];

const CATEGORY_ALIASES: Record<string, string> = {
  food: "Food & Dining",
  dining: "Food & Dining",
  meals: "Food & Dining",
  restaurant: "Food & Dining",
  restaurants: "Food & Dining",
  eat: "Food & Dining",
  eating: "Food & Dining",
  subscription: "Streaming",
  subscriptions: "Streaming",
  entertainment: "Streaming",
  media: "Streaming",
  grocery: "Groceries",
  supermarket: "Groceries",
  transportation: "Transport",
  commute: "Transport",
  travel: "Transport",
  gas: "Transport",
  fuel: "Transport",
  bills: "Utilities",
  bill: "Utilities",
  internet: "Utilities",
  electric: "Utilities",
  water: "Utilities",
  rent: "Housing",
  home: "Housing",
  apartment: "Housing",
  games: "Gaming",
  game: "Gaming",
  clothes: "Shopping",
  retail: "Shopping",
  "online shopping": "Shopping",
  medical: "Health",
  fitness: "Health",
  gym: "Health",
  wellness: "Health",
  income: "Salary",
  paycheck: "Salary",
  payroll: "Salary",
  wages: "Salary",
  "side hustle": "Freelance",
  gig: "Freelance",
  contract: "Freelance",
  investment: "Savings",
  savings: "Savings",
};

function findMatchingLabel(
  query: string,
  existingLabels: readonly BudgeterLabelRecord[]
): BudgeterLabelRecord | undefined {
  const lower = query.toLowerCase();
  const exact = existingLabels.find((l) => l.name.toLowerCase() === lower);
  if (exact) return exact;

  const aliasTarget = CATEGORY_ALIASES[lower];
  if (aliasTarget) {
    const aliasMatch = existingLabels.find((l) => l.name.toLowerCase() === aliasTarget.toLowerCase());
    if (aliasMatch) return aliasMatch;
  }

  if (lower.length >= 3) {
    return existingLabels.find((l) => {
      const nameLower = l.name.toLowerCase();
      return nameLower.startsWith(lower) || nameLower.includes(lower);
    });
  }
  return undefined;
}

export function inferBudgeterLabelAndIcon(
  title: string,
  flowType: BudgeterFlowType,
  existingLabels: readonly BudgeterLabelRecord[],
  explicitLabel?: string | null,
  explicitIcon?: string | null
): {
  labelId: string | null;
  labelName: string;
  iconKey: string;
  iconOverride: string | null;
  suggestedColor: BudgeterLabelColor;
} {
  const byName = new Map(existingLabels.map((l) => [l.name.toLowerCase(), l]));
  const explicitTrim = explicitLabel?.trim();

  if (explicitTrim) {
    const matched = findMatchingLabel(explicitTrim, existingLabels);
    if (matched) {
      return {
        labelId: matched.id,
        labelName: matched.name,
        iconKey: explicitIcon?.trim() || matched.icon,
        iconOverride: explicitIcon?.trim() || null,
        suggestedColor: matched.color,
      };
    }
  }

  const rule = LABEL_RULES.find((r) => r.re.test(title));
  if (rule) {
    const matched = byName.get(rule.label.toLowerCase());
    return {
      labelId: matched?.id ?? null,
      labelName: explicitTrim || matched?.name || rule.label,
      iconKey: explicitIcon?.trim() || rule.icon,
      iconOverride: explicitIcon?.trim() || (matched && matched.icon !== rule.icon ? rule.icon : null),
      suggestedColor: matched?.color ?? rule.color,
    };
  }

  if (explicitTrim) {
    return {
      labelId: null,
      labelName: explicitTrim,
      iconKey: explicitIcon?.trim() || (flowType === "income" ? "Banknote" : "Tag"),
      iconOverride: explicitIcon?.trim() || null,
      suggestedColor: flowType === "income" ? "emerald" : "violet",
    };
  }

  const fallbackName = flowType === "income" ? "Salary" : "Shopping";
  const matchedFallback = byName.get(fallbackName.toLowerCase());
  return {
    labelId: matchedFallback?.id ?? null,
    labelName: matchedFallback?.name ?? "Uncategorized",
    iconKey: explicitIcon?.trim() || matchedFallback?.icon || (flowType === "income" ? "Banknote" : "Tag"),
    iconOverride: explicitIcon?.trim() || null,
    suggestedColor: matchedFallback?.color ?? (flowType === "income" ? "emerald" : "neutral"),
  };
}

// ── In-memory fallback store for unit tests without Supabase client ───────────

interface LocalBudgeterState {
  wallet: BudgeterWalletRecord;
  labels: BudgeterLabelRecord[];
  recurringItems: BudgeterRecurringItemRecord[];
  transactions: BudgeterTransactionRecord[];
  skips: BudgeterRecurringSkipRecord[];
  debts: DebtRecord[];
  debtPayments: DebtPaymentRecord[];
}

const LOCAL_BUDGETS = new Map<string, LocalBudgeterState>();
let localSeq = 1;

function getLocalState(userId: string): LocalBudgeterState {
  let state = LOCAL_BUDGETS.get(userId);
  if (!state) {
    const now = new Date().toISOString();
    state = {
      wallet: { user_id: userId, current_balance: 0, currency: "PHP", created_at: now, updated_at: now },
      labels: STARTER_BUDGETER_LABELS.map((l) => ({
        id: `lbl-${localSeq++}`,
        user_id: userId,
        name: l.name,
        icon: l.icon,
        color: l.color,
        kind: l.kind,
        created_at: now,
      })),
      recurringItems: [],
      transactions: [],
      skips: [],
      debts: [],
      debtPayments: [],
    };
    LOCAL_BUDGETS.set(userId, state);
  }
  return state;
}

export function budgeterStoreResetForTests(): void {
  LOCAL_BUDGETS.clear();
  currentBudgeterClientDate = null;
}

// ── Unified DB/Fallback Operations ────────────────────────────────────────────

export async function budgeterEnsureBootstrap(): Promise<LocalBudgeterState> {
  const { userId, client } = getMemoryToolContext();
  if (!client) return getLocalState(userId);

  const [wRes, lRes, rRes, tRes, sRes, dRes, dpRes] = await Promise.all([
    client.from("budgeter_wallets").select("*").eq("user_id", userId).maybeSingle(),
    client.from("budgeter_labels").select("*").eq("user_id", userId).order("name", { ascending: true }),
    client.from("budgeter_recurring_items").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    client.from("budgeter_transactions").select("*").eq("user_id", userId).order("date", { ascending: false }),
    client.from("budgeter_recurring_skips").select("*").eq("user_id", userId),
    client.from("debts").select("*").eq("user_id", userId).order("date", { ascending: true }),
    client.from("debt_payments").select("*").eq("user_id", userId).order("date", { ascending: false }),
  ]);

  let wallet = wRes.data;
  if (!wallet) {
    const { data } = await client
      .from("budgeter_wallets")
      .upsert({ user_id: userId, current_balance: 0, currency: "PHP" }, { onConflict: "user_id" })
      .select()
      .single();
    wallet = data;
  }

  let labels: BudgeterLabelRecord[] = Array.isArray(lRes.data) ? lRes.data : [];
  if (labels.length === 0) {
    const seed = STARTER_BUDGETER_LABELS.map((l) => ({ user_id: userId, ...l }));
    const { data } = await client.from("budgeter_labels").insert(seed).select();
    if (Array.isArray(data)) labels = data;
  }

  return {
    wallet: {
      ...(wallet as BudgeterWalletRecord),
      current_balance: Number(wallet?.current_balance ?? 0),
    },
    labels,
    recurringItems: ((rRes.data ?? []) as BudgeterRecurringItemRecord[]).map((r) => ({
      ...r,
      amount: Number(r.amount),
    })),
    transactions: ((tRes.data ?? []) as BudgeterTransactionRecord[]).map((t) => ({
      ...t,
      amount: Number(t.amount),
    })),
    skips: (sRes.data ?? []) as BudgeterRecurringSkipRecord[],
    debts: ((dRes.data ?? []) as DebtRecord[]).map((d) => ({
      ...d,
      amount: Number(d.amount),
      applied_to_wallet: Boolean(d.applied_to_wallet),
    })),
    debtPayments: ((dpRes.data ?? []) as DebtPaymentRecord[]).map((p) => ({
      ...p,
      amount: Number(p.amount),
      applied_to_wallet: Boolean(p.applied_to_wallet),
    })),
  };
}

async function resolveOrCreateLabel(
  labels: BudgeterLabelRecord[],
  title: string,
  flowType: BudgeterFlowType,
  explicitLabel?: string | null,
  explicitIcon?: string | null
) {
  const { userId, client } = getMemoryToolContext();
  const inferred = inferBudgeterLabelAndIcon(title, flowType, labels, explicitLabel, explicitIcon);

  if (!inferred.labelId && explicitLabel?.trim()) {
    const newRow = {
      user_id: userId,
      name: explicitLabel.trim().slice(0, 60),
      icon: inferred.iconKey,
      color: inferred.suggestedColor,
      kind: flowType as BudgeterLabelKind,
    };
    if (client) {
      const { data } = await client.from("budgeter_labels").insert(newRow).select().single();
      if (data) return { ...inferred, labelId: data.id, labelName: data.name, iconOverride: explicitIcon?.trim() || null };
    } else {
      const st = getLocalState(userId);
      const created: BudgeterLabelRecord = { id: `lbl-${localSeq++}`, created_at: new Date().toISOString(), ...newRow };
      st.labels.push(created);
      return { ...inferred, labelId: created.id, labelName: created.name, iconOverride: explicitIcon?.trim() || null };
    }
  }
  return inferred;
}

export async function budgeterUpdateWallet(input: {
  balance?: number;
  delta?: number;
  currency?: BudgeterCurrency;
}): Promise<BudgeterWalletRecord> {
  const { userId, client } = getMemoryToolContext();
  const state = await budgeterEnsureBootstrap();
  const nextBalance =
    typeof input.balance === "number"
      ? roundMoney(input.balance)
      : typeof input.delta === "number"
        ? roundMoney(state.wallet.current_balance + input.delta)
        : state.wallet.current_balance;
  const nextCurrency: BudgeterCurrency = input.currency ?? state.wallet.currency;

  if (!client) {
    state.wallet = { ...state.wallet, current_balance: nextBalance, currency: nextCurrency, updated_at: new Date().toISOString() };
    return state.wallet;
  }

  const { data, error } = await client
    .from("budgeter_wallets")
    .upsert({ user_id: userId, current_balance: nextBalance, currency: nextCurrency }, { onConflict: "user_id" })
    .select()
    .single();
  if (error || !data) throw new Error(error?.message ?? "Failed to update wallet");
  return { ...data, current_balance: Number(data.current_balance) };
}

export async function budgeterAddTransaction(input: {
  title: string;
  amount: number;
  type?: BudgeterFlowType;
  date?: string;
  label?: string;
  icon?: string;
  note?: string;
  adjustWallet?: boolean;
}) {
  const { userId, client } = getMemoryToolContext();
  const state = await budgeterEnsureBootstrap();
  const flowType: BudgeterFlowType = input.type === "income" ? "income" : "expense";
  const txDate = isValidIsoDate(input.date) ? input.date : getBudgeterTodayDate();
  const amount = roundMoney(input.amount);
  const adjustWallet =
    typeof input.adjustWallet === "boolean"
      ? input.adjustWallet
      : txDate <= getBudgeterTodayDate();

  const resolvedLabel = await resolveOrCreateLabel(state.labels, input.title, flowType, input.label, input.icon);
  const payload = {
    user_id: userId,
    title: input.title.trim().slice(0, 120),
    amount,
    type: flowType,
    date: txDate,
    label_id: resolvedLabel.labelId,
    icon_override: resolvedLabel.iconOverride,
    note: (input.note ?? "").trim().slice(0, 500),
    applied_to_wallet: adjustWallet,
  };

  let transaction: BudgeterTransactionRecord;
  if (!client) {
    const now = new Date().toISOString();
    transaction = { id: `tx-${localSeq++}`, created_at: now, updated_at: now, ...payload };
    state.transactions.unshift(transaction);
  } else {
    const { data, error } = await client.from("budgeter_transactions").insert(payload).select().single();
    if (error || !data) throw new Error(error?.message ?? "Failed to log transaction");
    transaction = { ...data, amount: Number(data.amount) };
  }

  let wallet = state.wallet;
  if (adjustWallet) {
    wallet = await budgeterUpdateWallet({
      delta: flowType === "income" ? amount : -amount,
    });
  }

  return {
    transaction,
    wallet,
    labelName: resolvedLabel.labelName,
    iconKey: resolvedLabel.iconKey,
    defaultedDate: !isValidIsoDate(input.date),
  };
}

export async function budgeterAddSubscription(input: {
  title: string;
  amount: number;
  type?: BudgeterFlowType;
  cadence?: BudgeterCadence;
  startDate?: string;
  dayOfMonth?: number;
  secondDayOfMonth?: number;
  dayOfWeek?: number;
  monthOfYear?: number;
  endDate?: string | null;
  label?: string;
  icon?: string;
  note?: string;
}) {
  const { userId, client } = getMemoryToolContext();
  const state = await budgeterEnsureBootstrap();
  const flowType: BudgeterFlowType = input.type === "income" ? "income" : "expense";
  const cadence: BudgeterCadence = input.cadence ?? "monthly";
  const startDate = isValidIsoDate(input.startDate) ? input.startDate : getBudgeterTodayDate();
  const startTuple = parseDateTuple(startDate);
  const amount = roundMoney(input.amount);

  const dayOfMonth =
    cadence === "monthly" || cadence === "semimonthly" || cadence === "yearly"
      ? Math.min(31, Math.max(1, input.dayOfMonth ?? startTuple.day))
      : null;
  const secondDayOfMonth =
    cadence === "semimonthly"
      ? Math.min(31, Math.max(1, input.secondDayOfMonth ?? (dayOfMonth && dayOfMonth <= 15 ? dayOfMonth + 15 : 30)))
      : null;
  const dayOfWeek = cadence === "weekly" ? (input.dayOfWeek ?? dayOfWeekUtc(startDate)) : null;
  const monthOfYear = cadence === "yearly" ? (input.monthOfYear ?? startTuple.month) : null;

  const resolvedLabel = await resolveOrCreateLabel(state.labels, input.title, flowType, input.label, input.icon);
  const payload = {
    user_id: userId,
    title: input.title.trim().slice(0, 120),
    amount,
    type: flowType,
    cadence,
    day_of_month: dayOfMonth,
    second_day_of_month: secondDayOfMonth,
    day_of_week: dayOfWeek,
    month_of_year: monthOfYear,
    start_date: startDate,
    end_date: isValidIsoDate(input.endDate) ? input.endDate : null,
    active: true,
    label_id: resolvedLabel.labelId,
    icon_override: resolvedLabel.iconOverride,
    note: (input.note ?? "").trim().slice(0, 500),
  };

  let recurringItem: BudgeterRecurringItemRecord;
  if (!client) {
    const now = new Date().toISOString();
    recurringItem = { id: `rec-${localSeq++}`, created_at: now, updated_at: now, ...payload };
    state.recurringItems.unshift(recurringItem);
  } else {
    const { data, error } = await client.from("budgeter_recurring_items").insert(payload).select().single();
    if (error || !data) throw new Error(error?.message ?? "Failed to create recurring item");
    recurringItem = { ...data, amount: Number(data.amount) };
  }

  return {
    recurringItem,
    labelName: resolvedLabel.labelName,
    iconKey: resolvedLabel.iconKey,
    defaultedCadence: !input.cadence,
    defaultedDate: !isValidIsoDate(input.startDate),
  };
}

export async function budgeterGetSummary(targetDate?: string) {
  const state = await budgeterEnsureBootstrap();
  const todayStr = getBudgeterTodayDate();
  const labelMap = new Map(state.labels.map((l) => [l.id, l.name]));
  const skipSet = new Set(state.skips.map((s) => `${s.recurring_item_id}::${s.skip_date}`));

  let projectedBalance: number | null = null;
  let projectedDelta: number | null = null;
  let upcomingEvents: Array<{ date: string; title: string; type: string; amount: number }> = [];

  if (isValidIsoDate(targetDate) && targetDate > todayStr) {
    let bal = state.wallet.current_balance;
    const startNum = toDayNumber(todayStr) + 1;
    const endNum = toDayNumber(targetDate);
    for (let n = startNum; n <= endNum; n += 1) {
      const d = fromDayNumber(n);
      for (const item of state.recurringItems) {
        if (occursOnDate(item, d) && !skipSet.has(`${item.id}::${d}`)) {
          const signed = item.type === "income" ? item.amount : -item.amount;
          bal = roundMoney(bal + signed);
          upcomingEvents.push({ date: d, title: item.title, type: item.type, amount: signed });
        }
      }
    }
    projectedBalance = roundMoney(bal);
    projectedDelta = roundMoney(bal - state.wallet.current_balance);
  } else if (isValidIsoDate(targetDate) && targetDate < todayStr) {
    let bal = state.wallet.current_balance;
    const startNum = toDayNumber(targetDate) + 1;
    const endNum = toDayNumber(todayStr);
    for (let n = startNum; n <= endNum; n += 1) {
      const d = fromDayNumber(n);
      for (const item of state.recurringItems) {
        if (occursOnDate(item, d) && !skipSet.has(`${item.id}::${d}`)) {
          const signed = item.type === "income" ? item.amount : -item.amount;
          bal = roundMoney(bal - signed);
        }
      }
    }
    for (const tx of state.transactions) {
      if (tx.date > targetDate && tx.date <= todayStr && tx.applied_to_wallet) {
        const signed = tx.type === "income" ? tx.amount : -tx.amount;
        bal = roundMoney(bal - signed);
      }
    }
    projectedBalance = roundMoney(bal);
    projectedDelta = roundMoney(bal - state.wallet.current_balance);
  }

  const activeSubs = state.recurringItems.filter((r) => r.active && r.type === "expense");
  const activeIncomes = state.recurringItems.filter((r) => r.active && r.type === "income");
  const debtPaidById = new Map<string, number>();
  for (const p of state.debtPayments) {
    debtPaidById.set(p.debt_id, roundMoney((debtPaidById.get(p.debt_id) ?? 0) + p.amount));
  }
  let totalOwedToMe = 0;
  let totalIOwe = 0;
  let openDebtsCount = 0;
  for (const d of state.debts) {
    if (d.settled) continue;
    const paid = debtPaidById.get(d.id) ?? 0;
    const rem = roundMoney(Math.max(0, d.amount - paid));
    if (rem <= 0) continue;
    openDebtsCount += 1;
    if (d.direction === "they_owe_me") totalOwedToMe += rem;
    else totalIOwe += rem;
  }

  return {
    today: todayStr,
    wallet: state.wallet,
    activeSubscriptionsCount: activeSubs.length,
    subscriptions: state.recurringItems.map((r) => ({
      id: r.id,
      title: r.title,
      amount: r.amount,
      type: r.type,
      cadence: r.cadence,
      day_of_month: r.day_of_month,
      active: r.active,
      label: (r.label_id && labelMap.get(r.label_id)) || "Uncategorized",
    })),
    activeRecurringIncomeCount: activeIncomes.length,
    recentTransactions: state.transactions.slice(0, 15).map((t) => ({
      id: t.id,
      title: t.title,
      amount: t.amount,
      type: t.type,
      date: t.date,
      label: (t.label_id && labelMap.get(t.label_id)) || "Uncategorized",
    })),
    labels: state.labels.map((l) => ({ name: l.name, icon: l.icon, kind: l.kind })),
    debtsSummary: {
      totalOwedToMe: roundMoney(totalOwedToMe),
      totalIOwe: roundMoney(totalIOwe),
      netDebtPosition: roundMoney(totalOwedToMe - totalIOwe),
      openDebtsCount,
    },
    forecast: isValidIsoDate(targetDate)
      ? {
          targetDate,
          expectedRecurringOnly: projectedBalance ?? state.wallet.current_balance,
          deltaFromToday: projectedDelta ?? 0,
          upcomingEventsCount: upcomingEvents.length,
          upcomingEvents: upcomingEvents.slice(0, 20),
        }
      : null,
  };
}

export async function budgeterManageEntry(input: {
  action: "pause_subscription" | "resume_subscription" | "delete_subscription" | "skip_date" | "unskip_date" | "delete_transaction";
  id?: string;
  title?: string;
  date?: string;
}) {
  const { userId, client } = getMemoryToolContext();
  const state = await budgeterEnsureBootstrap();
  const query = input.title?.trim().toLowerCase();

  if (input.action === "delete_transaction") {
    const tx = state.transactions.find((t) =>
      input.id ? t.id === input.id : query ? t.title.toLowerCase().includes(query) : false
    );
    if (!tx) throw new Error("Matching transaction not found.");
    if (!client) {
      state.transactions = state.transactions.filter((t) => t.id !== tx.id);
    } else {
      await client.from("budgeter_transactions").delete().eq("id", tx.id).eq("user_id", userId);
    }
    let wallet = state.wallet;
    if (tx.applied_to_wallet) {
      wallet = await budgeterUpdateWallet({
        delta: tx.type === "income" ? -tx.amount : tx.amount,
      });
    }
    return { action: input.action, deleted: tx.title, wallet };
  }

  const sub = state.recurringItems.find((r) =>
    input.id ? r.id === input.id : query ? r.title.toLowerCase().includes(query) : false
  );
  if (!sub) throw new Error("Matching subscription/recurring item not found.");

  if (input.action === "pause_subscription" || input.action === "resume_subscription") {
    const active = input.action === "resume_subscription";
    if (!client) {
      sub.active = active;
    } else {
      await client.from("budgeter_recurring_items").update({ active }).eq("id", sub.id).eq("user_id", userId);
    }
    return { action: input.action, title: sub.title, active };
  }

  if (input.action === "delete_subscription") {
    if (!client) {
      state.recurringItems = state.recurringItems.filter((r) => r.id !== sub.id);
      state.skips = state.skips.filter((s) => s.recurring_item_id !== sub.id);
    } else {
      await client.from("budgeter_recurring_items").delete().eq("id", sub.id).eq("user_id", userId);
    }
    return { action: input.action, deleted: sub.title };
  }

  if (!isValidIsoDate(input.date)) {
    throw new Error("A valid YYYY-MM-DD date is required to skip or unskip an occurrence.");
  }

  if (input.action === "skip_date") {
    if (!client) {
      state.skips.push({
        id: `sk-${localSeq++}`,
        user_id: userId,
        recurring_item_id: sub.id,
        skip_date: input.date,
        created_at: new Date().toISOString(),
      });
    } else {
      await client
        .from("budgeter_recurring_skips")
        .upsert({ user_id: userId, recurring_item_id: sub.id, skip_date: input.date }, { onConflict: "recurring_item_id,skip_date" });
    }
    return { action: input.action, title: sub.title, skipDate: input.date };
  }

  if (!client) {
    state.skips = state.skips.filter((s) => !(s.recurring_item_id === sub.id && s.skip_date === input.date));
  } else {
    await client
      .from("budgeter_recurring_skips")
      .delete()
      .eq("user_id", userId)
      .eq("recurring_item_id", sub.id)
      .eq("skip_date", input.date);
  }
  return { action: input.action, title: sub.title, restoredDate: input.date };
}

function getDebtPaidAmount(debtId: string, payments: readonly DebtPaymentRecord[]): number {
  return roundMoney(
    payments.filter((p) => p.debt_id === debtId).reduce((sum, p) => sum + Number(p.amount), 0)
  );
}

function debtCreateDelta(direction: DebtDirection, amount: number): number {
  return direction === "they_owe_me" ? roundMoney(-amount) : roundMoney(amount);
}

function debtPayDelta(direction: DebtDirection, amount: number): number {
  return direction === "they_owe_me" ? roundMoney(amount) : roundMoney(-amount);
}

export async function budgeterAddDebt(input: {
  person: string;
  amount: number;
  direction?: DebtDirection;
  note?: string;
  date?: string;
  dueDate?: string | null;
  adjustWallet?: boolean;
}) {
  const { userId, client } = getMemoryToolContext();
  const state = await budgeterEnsureBootstrap();
  const direction: DebtDirection = input.direction === "i_owe_them" ? "i_owe_them" : "they_owe_me";
  const amount = roundMoney(input.amount);
  const date = isValidIsoDate(input.date) ? input.date : getBudgeterTodayDate();
  const dueDate = input.dueDate && isValidIsoDate(input.dueDate) ? input.dueDate : null;
  const adjustWallet = input.adjustWallet === true;

  const payload = {
    user_id: userId,
    person: input.person.trim().slice(0, 120),
    amount,
    direction,
    note: (input.note ?? "").trim().slice(0, 500),
    date,
    due_date: dueDate,
    settled: false,
    applied_to_wallet: adjustWallet,
  };

  let debt: DebtRecord;
  if (!client) {
    debt = { id: `debt-${localSeq++}`, created_at: new Date().toISOString(), ...payload };
    state.debts.push(debt);
  } else {
    const { data, error } = await client.from("debts").insert(payload).select().single();
    if (error || !data) throw new Error(error?.message ?? "Failed to log debt");
    debt = { ...data, amount: Number(data.amount), applied_to_wallet: Boolean(data.applied_to_wallet) };
  }

  let wallet = state.wallet;
  if (adjustWallet) {
    wallet = await budgeterUpdateWallet({ delta: debtCreateDelta(direction, amount) });
  }

  return { debt, wallet, defaultedDate: !isValidIsoDate(input.date) };
}

export async function budgeterRecordDebtPayment(input: {
  person: string;
  amount: number;
  debtId?: string;
  note?: string;
  date?: string;
  direction?: DebtDirection;
  adjustWallet?: boolean;
}) {
  const { userId, client } = getMemoryToolContext();
  const state = await budgeterEnsureBootstrap();
  const payDate = isValidIsoDate(input.date) ? input.date : getBudgeterTodayDate();
  const adjustWallet = input.adjustWallet !== false;
  const personLower = input.person.trim().toLowerCase();
  const noteFilter = input.note?.trim().toLowerCase();

  let candidates: DebtRecord[] = [];
  if (input.debtId) {
    const exact = state.debts.find((d) => d.id === input.debtId);
    if (exact) candidates = [exact];
  } else {
    candidates = state.debts
      .filter((d) => !d.settled && d.person.toLowerCase().includes(personLower))
      .filter((d) => (!input.direction ? true : d.direction === input.direction))
      .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
    if (noteFilter && candidates.length > 1) {
      const noteMatched = candidates.filter((d) => d.note.toLowerCase().includes(noteFilter));
      if (noteMatched.length > 0) candidates = noteMatched;
    }
  }

  if (candidates.length === 0) {
    throw new Error(`No open debt found for "${input.person}".`);
  }

  let leftover = roundMoney(input.amount);
  const createdPayments: DebtPaymentRecord[] = [];
  const updatedDebts: Array<{ id: string; person: string; note: string; direction: DebtDirection; paid: number; remaining: number; settled: boolean }> = [];
  let walletDelta = 0;

  for (let idx = 0; idx < candidates.length && leftover > 0.005; idx++) {
    const debt = candidates[idx];
    const paidSoFar = getDebtPaidAmount(debt.id, state.debtPayments);
    const remainingBefore = roundMoney(Math.max(0, debt.amount - paidSoFar));
    const isLast = idx === candidates.length - 1;
    const applyAmt =
      remainingBefore > 0 && (!isLast || leftover <= remainingBefore)
        ? roundMoney(Math.min(leftover, remainingBefore))
        : roundMoney(leftover);
    if (applyAmt <= 0) continue;

    const paymentPayload = {
      debt_id: debt.id,
      user_id: userId,
      amount: applyAmt,
      date: payDate,
      note: (input.note ?? "").trim().slice(0, 500),
      applied_to_wallet: adjustWallet,
    };

    let payment: DebtPaymentRecord;
    if (!client) {
      payment = { id: `dpay-${localSeq++}`, created_at: new Date().toISOString(), ...paymentPayload };
      state.debtPayments.unshift(payment);
    } else {
      const { data, error } = await client.from("debt_payments").insert(paymentPayload).select().single();
      if (error || !data) throw new Error(error?.message ?? "Failed to record payment");
      payment = { ...data, amount: Number(data.amount), applied_to_wallet: Boolean(data.applied_to_wallet) };
      state.debtPayments.unshift(payment);
    }

    createdPayments.push(payment);
    if (adjustWallet) walletDelta += debtPayDelta(debt.direction, applyAmt);

    const newPaid = roundMoney(paidSoFar + applyAmt);
    const newRemaining = roundMoney(Math.max(0, debt.amount - newPaid));
    const nowSettled = newPaid >= debt.amount - 0.005;
    if (nowSettled !== debt.settled) {
      debt.settled = nowSettled;
      if (client) {
        await client.from("debts").update({ settled: nowSettled }).eq("id", debt.id).eq("user_id", userId);
      }
    }

    updatedDebts.push({
      id: debt.id,
      person: debt.person,
      note: debt.note,
      direction: debt.direction,
      paid: newPaid,
      remaining: newRemaining,
      settled: nowSettled,
    });
    leftover = roundMoney(leftover - applyAmt);
  }

  let wallet = state.wallet;
  if (adjustWallet && roundMoney(walletDelta) !== 0) {
    wallet = await budgeterUpdateWallet({ delta: roundMoney(walletDelta) });
  }

  return {
    payments: createdPayments,
    debts: updatedDebts,
    wallet,
  };
}

export async function budgeterManageDebt(input: {
  action: "summary" | "settle_debt" | "settle_contact" | "reopen_debt" | "delete_debt";
  person?: string;
  debtId?: string;
  adjustWallet?: boolean;
}) {
  const { userId, client } = getMemoryToolContext();
  const state = await budgeterEnsureBootstrap();
  const adjustWallet = input.adjustWallet !== false;
  const personLower = input.person?.trim().toLowerCase();

  if (input.action === "summary") {
    const byPerson = new Map<string, { person: string; owedToMe: number; iOwe: number; openCount: number }>();
    for (const d of state.debts) {
      if (personLower && !d.person.toLowerCase().includes(personLower)) continue;
      if (d.settled) continue;
      const paid = getDebtPaidAmount(d.id, state.debtPayments);
      const rem = roundMoney(Math.max(0, d.amount - paid));
      const existing = byPerson.get(d.person) ?? { person: d.person, owedToMe: 0, iOwe: 0, openCount: 0 };
      existing.openCount += 1;
      if (d.direction === "they_owe_me") existing.owedToMe = roundMoney(existing.owedToMe + rem);
      else existing.iOwe = roundMoney(existing.iOwe + rem);
      byPerson.set(d.person, existing);
    }
    const contacts = Array.from(byPerson.values()).map((c) => ({
      ...c,
      netBalance: roundMoney(c.owedToMe - c.iOwe),
    }));
    const totalOwedToMe = roundMoney(contacts.reduce((s, c) => s + c.owedToMe, 0));
    const totalIOwe = roundMoney(contacts.reduce((s, c) => s + c.iOwe, 0));
    return {
      action: "summary",
      totalOwedToMe,
      totalIOwe,
      netDebtPosition: roundMoney(totalOwedToMe - totalIOwe),
      contacts,
    };
  }

  if (input.action === "settle_contact") {
    if (!personLower) throw new Error("A person name is required to settle a contact.");
    const openDebts = state.debts.filter((d) => !d.settled && d.person.toLowerCase().includes(personLower));
    if (openDebts.length === 0) throw new Error(`No open debts found for "${input.person}".`);
    let walletDelta = 0;
    const settledIds: string[] = [];
    const payDate = getBudgeterTodayDate();
    for (const d of openDebts) {
      const paid = getDebtPaidAmount(d.id, state.debtPayments);
      const rem = roundMoney(Math.max(0, d.amount - paid));
      if (adjustWallet && rem > 0.005) {
        const payRow = {
          debt_id: d.id,
          user_id: userId,
          amount: rem,
          date: payDate,
          note: "Settled all open balances",
          applied_to_wallet: true,
        };
        if (!client) {
          state.debtPayments.unshift({ id: `dpay-${localSeq++}`, created_at: new Date().toISOString(), ...payRow });
        } else {
          await client.from("debt_payments").insert(payRow);
        }
        walletDelta += debtPayDelta(d.direction, rem);
      }
      d.settled = true;
      if (client) {
        await client.from("debts").update({ settled: true }).eq("id", d.id).eq("user_id", userId);
      }
      settledIds.push(d.id);
    }
    let wallet = state.wallet;
    if (adjustWallet && roundMoney(walletDelta) !== 0) {
      wallet = await budgeterUpdateWallet({ delta: roundMoney(walletDelta) });
    }
    return { action: "settle_contact", person: input.person, settledCount: settledIds.length, wallet };
  }

  const target = state.debts.find((d) =>
    input.debtId ? d.id === input.debtId : personLower ? d.person.toLowerCase().includes(personLower) : false
  );
  if (!target) throw new Error("Matching debt entry not found.");

  if (input.action === "settle_debt") {
    const paid = getDebtPaidAmount(target.id, state.debtPayments);
    const rem = roundMoney(Math.max(0, target.amount - paid));
    let wallet = state.wallet;
    if (!target.settled && adjustWallet && rem > 0.005) {
      const payRow = {
        debt_id: target.id,
        user_id: userId,
        amount: rem,
        date: getBudgeterTodayDate(),
        note: "Settled remaining balance",
        applied_to_wallet: true,
      };
      if (!client) {
        state.debtPayments.unshift({ id: `dpay-${localSeq++}`, created_at: new Date().toISOString(), ...payRow });
      } else {
        await client.from("debt_payments").insert(payRow);
      }
      wallet = await budgeterUpdateWallet({ delta: debtPayDelta(target.direction, rem) });
    }
    target.settled = true;
    if (client) {
      await client.from("debts").update({ settled: true }).eq("id", target.id).eq("user_id", userId);
    }
    return { action: "settle_debt", debt: target, wallet };
  }

  if (input.action === "reopen_debt") {
    target.settled = false;
    if (client) {
      await client.from("debts").update({ settled: false }).eq("id", target.id).eq("user_id", userId);
    }
    return { action: "reopen_debt", debt: target };
  }

  // delete_debt
  const debtPayments = state.debtPayments.filter((p) => p.debt_id === target.id);
  let reverseDelta = 0;
  if (target.applied_to_wallet) reverseDelta -= debtCreateDelta(target.direction, target.amount);
  for (const p of debtPayments) {
    if (p.applied_to_wallet) reverseDelta -= debtPayDelta(target.direction, p.amount);
  }
  if (!client) {
    state.debts = state.debts.filter((d) => d.id !== target.id);
    state.debtPayments = state.debtPayments.filter((p) => p.debt_id !== target.id);
  } else {
    await client.from("debts").delete().eq("id", target.id).eq("user_id", userId);
  }
  let wallet = state.wallet;
  if (roundMoney(reverseDelta) !== 0) {
    wallet = await budgeterUpdateWallet({ delta: roundMoney(reverseDelta) });
  }
  return { action: "delete_debt", deleted: target.person, wallet };
}
