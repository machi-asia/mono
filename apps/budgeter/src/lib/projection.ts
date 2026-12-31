import type {
  BudgeterCadence,
  BudgeterLabelRecord,
  BudgeterRecurringItemRecord,
  BudgeterRecurringSkipRecord,
  BudgeterTransactionRecord,
  CalendarDayCell,
  DateProjectionResult,
  LabelBreakdownItem,
  MonthlyPnLReport,
  MultiMonthTrendPoint,
  RecurringOccurrence,
} from "./types";

export interface DateTuple {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function roundMoney(value: number): number {
  return Number(value.toFixed(2));
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

export function parseDate(dateStr: string): DateTuple {
  const [y, m, d] = dateStr.split("-").map(Number);
  return { year: y, month: m, day: d };
}

export function formatDate(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function formatDisplayDate(dateStr: string): string {
  const { year, month, day } = parseDate(dateStr);
  return `${MONTH_NAMES[month - 1]} ${day}, ${year}`;
}

export function formatShortDate(dateStr: string): string {
  const { month, day } = parseDate(dateStr);
  return `${SHORT_MONTH_NAMES[month - 1]} ${day}`;
}

export function todayDateString(): string {
  const now = new Date();
  return formatDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function toDayNumber(dateStr: string): number {
  const { year, month, day } = parseDate(dateStr);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function fromDayNumber(dayNum: number): string {
  const d = new Date(dayNum * 86_400_000);
  return formatDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addDays(dateStr: string, delta: number): string {
  return fromDayNumber(toDayNumber(dateStr) + delta);
}

export function dayOfWeek(dateStr: string): number {
  const { year, month, day } = parseDate(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  return {
    year: Math.floor(total / 12),
    month: (total % 12) + 1,
  };
}

export function occursOnDate(item: BudgeterRecurringItemRecord, dateStr: string): boolean {
  if (!item.active) return false;
  if (dateStr < item.start_date) return false;
  if (item.end_date && dateStr > item.end_date) return false;

  const target = parseDate(dateStr);
  const start = parseDate(item.start_date);
  const dim = daysInMonth(target.year, target.month);

  switch (item.cadence) {
    case "monthly": {
      const dom = item.day_of_month ?? start.day;
      return target.day === Math.min(dom, dim);
    }
    case "semimonthly": {
      const d1 = Math.min(item.day_of_month ?? 15, dim);
      const d2 = Math.min(item.second_day_of_month ?? 30, dim);
      return target.day === d1 || target.day === d2;
    }
    case "weekly": {
      const dow = item.day_of_week ?? dayOfWeek(item.start_date);
      return dayOfWeek(dateStr) === dow;
    }
    case "biweekly": {
      const diff = toDayNumber(dateStr) - toDayNumber(item.start_date);
      return diff >= 0 && diff % 14 === 0;
    }
    case "yearly": {
      const m = item.month_of_year ?? start.month;
      const dom = item.day_of_month ?? start.day;
      return target.month === m && target.day === Math.min(dom, dim);
    }
    default:
      return false;
  }
}

export function buildSkipSet(skips: readonly BudgeterRecurringSkipRecord[]): Set<string> {
  return new Set(skips.map((s) => `${s.recurring_item_id}::${s.skip_date}`));
}

export function getRecurringOccurrencesInRange(
  items: readonly BudgeterRecurringItemRecord[],
  skips: readonly BudgeterRecurringSkipRecord[],
  startStr: string,
  endStr: string
): RecurringOccurrence[] {
  if (startStr > endStr) return [];
  const skipSet = buildSkipSet(skips);
  const results: RecurringOccurrence[] = [];
  const startNum = toDayNumber(startStr);
  const endNum = toDayNumber(endStr);

  for (let n = startNum; n <= endNum; n += 1) {
    const dateStr = fromDayNumber(n);
    for (const item of items) {
      if (occursOnDate(item, dateStr)) {
        results.push({
          recurringItem: item,
          date: dateStr,
          skipped: skipSet.has(`${item.id}::${dateStr}`),
        });
      }
    }
  }

  return results;
}

export function signedAmount(type: "income" | "expense", amount: number): number {
  return type === "income" ? amount : -amount;
}

export function monthlyEquivalent(item: BudgeterRecurringItemRecord): number {
  if (!item.active) return 0;
  switch (item.cadence) {
    case "monthly":
      return item.amount;
    case "semimonthly":
      return item.amount * 2;
    case "weekly":
      return (item.amount * 52) / 12;
    case "biweekly":
      return (item.amount * 26) / 12;
    case "yearly":
      return item.amount / 12;
    default:
      return item.amount;
  }
}

export function cadenceLabel(cadence: BudgeterCadence): string {
  switch (cadence) {
    case "monthly":
      return "Monthly";
    case "semimonthly":
      return "Semi-monthly";
    case "weekly":
      return "Weekly";
    case "biweekly":
      return "Bi-weekly";
    case "yearly":
      return "Yearly";
  }
}

export function getNextOccurrenceDate(
  item: BudgeterRecurringItemRecord,
  skips: readonly BudgeterRecurringSkipRecord[],
  fromDateStr: string
): string | null {
  if (!item.active) return null;
  const skipSet = buildSkipSet(skips);
  const startNum = toDayNumber(fromDateStr > item.start_date ? fromDateStr : item.start_date);
  const maxNum = startNum + 400;

  for (let n = startNum; n <= maxNum; n += 1) {
    const d = fromDayNumber(n);
    if (item.end_date && d > item.end_date) return null;
    if (occursOnDate(item, d) && !skipSet.has(`${item.id}::${d}`)) {
      return d;
    }
  }
  return null;
}

export function projectWalletToDate(params: {
  currentBalance: number;
  todayStr: string;
  targetDateStr: string;
  recurringItems: readonly BudgeterRecurringItemRecord[];
  transactions: readonly BudgeterTransactionRecord[];
  skips: readonly BudgeterRecurringSkipRecord[];
}): DateProjectionResult {
  const { currentBalance, todayStr, targetDateStr, recurringItems, transactions, skips } = params;
  const skipSet = buildSkipSet(skips);
  const daysFromToday = toDayNumber(targetDateStr) - toDayNumber(todayStr);

  let expectedRecurringOnly = currentBalance;
  let expectedWithOneTime = currentBalance;
  let upcomingRecurringCount = 0;
  let upcomingRecurringNet = 0;

  if (targetDateStr > todayStr) {
    const futureOccurrences = getRecurringOccurrencesInRange(
      recurringItems,
      skips,
      addDays(todayStr, 1),
      targetDateStr
    );
    for (const occ of futureOccurrences) {
      if (occ.skipped) continue;
      const delta = signedAmount(occ.recurringItem.type, occ.recurringItem.amount);
      expectedRecurringOnly += delta;
      expectedWithOneTime += delta;
      upcomingRecurringNet += delta;
      upcomingRecurringCount += 1;
    }
    for (const tx of transactions) {
      if (tx.date > todayStr && tx.date <= targetDateStr && !tx.applied_to_wallet) {
        expectedWithOneTime += signedAmount(tx.type, tx.amount);
      }
    }
  } else if (targetDateStr < todayStr) {
    // Reconstruct historical balance by reversing events after targetDateStr up to todayStr
    const betweenOccurrences = getRecurringOccurrencesInRange(
      recurringItems,
      skips,
      addDays(targetDateStr, 1),
      todayStr
    );
    for (const occ of betweenOccurrences) {
      if (occ.skipped) continue;
      const delta = signedAmount(occ.recurringItem.type, occ.recurringItem.amount);
      expectedRecurringOnly -= delta;
      expectedWithOneTime -= delta;
    }
    for (const tx of transactions) {
      if (tx.date > targetDateStr && tx.date <= todayStr && tx.applied_to_wallet) {
        const txDelta = signedAmount(tx.type, tx.amount);
        expectedRecurringOnly -= txDelta;
        expectedWithOneTime -= txDelta;
      }
    }
  }

  const occurrencesOnDate = recurringItems
    .filter((item) => occursOnDate(item, targetDateStr))
    .map((recurringItem) => ({
      recurringItem,
      date: targetDateStr,
      skipped: skipSet.has(`${recurringItem.id}::${targetDateStr}`),
    }));

  const transactionsOnDate = transactions.filter((tx) => tx.date === targetDateStr);

  return {
    date: targetDateStr,
    expectedRecurringOnly: roundMoney(expectedRecurringOnly),
    expectedWithOneTime: roundMoney(expectedWithOneTime),
    deltaFromToday: roundMoney(expectedRecurringOnly - currentBalance),
    deltaWithOneTime: roundMoney(expectedWithOneTime - currentBalance),
    daysFromToday,
    upcomingRecurringCount,
    upcomingRecurringNet: roundMoney(upcomingRecurringNet),
    occurrencesOnDate,
    transactionsOnDate,
  };
}

export function buildMonthCalendarGrid(params: {
  year: number;
  month: number; // 1..12
  currentBalance: number;
  todayStr: string;
  recurringItems: readonly BudgeterRecurringItemRecord[];
  transactions: readonly BudgeterTransactionRecord[];
  skips: readonly BudgeterRecurringSkipRecord[];
}): CalendarDayCell[] {
  const { year, month, currentBalance, todayStr, recurringItems, transactions, skips } = params;
  const firstOfMonth = formatDate(year, month, 1);
  const startDow = dayOfWeek(firstOfMonth);
  const totalDays = daysInMonth(year, month);
  const totalCells = startDow + totalDays > 35 ? 42 : 35;

  const gridStart = addDays(firstOfMonth, -startDow);
  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < totalCells; i += 1) {
    const dateStr = addDays(gridStart, i);
    const parsed = parseDate(dateStr);
    const proj = projectWalletToDate({
      currentBalance,
      todayStr,
      targetDateStr: dateStr,
      recurringItems,
      transactions,
      skips,
    });

    let recurringIncome = 0;
    let recurringExpense = 0;
    for (const occ of proj.occurrencesOnDate) {
      if (occ.skipped) continue;
      if (occ.recurringItem.type === "income") recurringIncome += occ.recurringItem.amount;
      else recurringExpense += occ.recurringItem.amount;
    }

    let oneTimeIncome = 0;
    let oneTimeExpense = 0;
    for (const tx of proj.transactionsOnDate) {
      if (tx.type === "income") oneTimeIncome += tx.amount;
      else oneTimeExpense += tx.amount;
    }

    cells.push({
      date: dateStr,
      day: parsed.day,
      month: parsed.month,
      year: parsed.year,
      inCurrentMonth: parsed.year === year && parsed.month === month,
      isToday: dateStr === todayStr,
      isPast: dateStr < todayStr,
      isFuture: dateStr > todayStr,
      expectedBalance: proj.expectedRecurringOnly,
      expectedBalanceWithOneTime: proj.expectedWithOneTime,
      recurringIncome: roundMoney(recurringIncome),
      recurringExpense: roundMoney(recurringExpense),
      oneTimeIncome: roundMoney(oneTimeIncome),
      oneTimeExpense: roundMoney(oneTimeExpense),
      occurrences: proj.occurrencesOnDate,
      transactions: proj.transactionsOnDate,
    });
  }

  return cells;
}

function buildLabelBreakdown(
  occurrences: readonly RecurringOccurrence[],
  transactions: readonly BudgeterTransactionRecord[],
  labels: readonly BudgeterLabelRecord[],
  flowType: "expense" | "income"
): LabelBreakdownItem[] {
  const labelMap = new Map(labels.map((l) => [l.id, l]));
  const buckets = new Map<string, LabelBreakdownItem>();

  const ensureBucket = (labelId: string | null, iconOverride?: string | null) => {
    const key = labelId ?? "__uncategorized__";
    const existing = buckets.get(key);
    if (existing) return existing;
    const found = labelId ? labelMap.get(labelId) : undefined;
    const created: LabelBreakdownItem = {
      labelId: found?.id ?? null,
      name: found?.name ?? "Uncategorized",
      icon: found?.icon ?? iconOverride ?? "Tag",
      color: found?.color ?? "neutral",
      total: 0,
      recurringTotal: 0,
      oneTimeTotal: 0,
      sharePercent: 0,
    };
    buckets.set(key, created);
    return created;
  };

  for (const occ of occurrences) {
    if (occ.skipped || occ.recurringItem.type !== flowType) continue;
    const b = ensureBucket(occ.recurringItem.label_id, occ.recurringItem.icon_override);
    b.recurringTotal = roundMoney(b.recurringTotal + occ.recurringItem.amount);
    b.total = roundMoney(b.total + occ.recurringItem.amount);
  }

  for (const tx of transactions) {
    if (tx.type !== flowType) continue;
    const b = ensureBucket(tx.label_id, tx.icon_override);
    b.oneTimeTotal = roundMoney(b.oneTimeTotal + tx.amount);
    b.total = roundMoney(b.total + tx.amount);
  }

  const grandTotal = Array.from(buckets.values()).reduce((sum, b) => sum + b.total, 0);
  return Array.from(buckets.values())
    .map((b) => ({
      ...b,
      sharePercent: grandTotal > 0 ? roundMoney((b.total / grandTotal) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

export function computeMonthlyPnL(params: {
  year: number;
  month: number; // 1..12
  recurringItems: readonly BudgeterRecurringItemRecord[];
  transactions: readonly BudgeterTransactionRecord[];
  skips: readonly BudgeterRecurringSkipRecord[];
  labels: readonly BudgeterLabelRecord[];
  currentBalance: number;
  todayStr: string;
}): MonthlyPnLReport {
  const { year, month, recurringItems, transactions, skips, labels, currentBalance, todayStr } =
    params;
  const startStr = formatDate(year, month, 1);
  const endStr = formatDate(year, month, daysInMonth(year, month));

  const occurrences = getRecurringOccurrencesInRange(recurringItems, skips, startStr, endStr);
  const monthTxs = transactions.filter((tx) => tx.date >= startStr && tx.date <= endStr);

  let recurringIncome = 0;
  let recurringExpense = 0;
  for (const occ of occurrences) {
    if (occ.skipped) continue;
    if (occ.recurringItem.type === "income") recurringIncome += occ.recurringItem.amount;
    else recurringExpense += occ.recurringItem.amount;
  }

  let oneTimeIncome = 0;
  let oneTimeExpense = 0;
  for (const tx of monthTxs) {
    if (tx.type === "income") oneTimeIncome += tx.amount;
    else oneTimeExpense += tx.amount;
  }

  const totalIncome = roundMoney(recurringIncome + oneTimeIncome);
  const totalExpense = roundMoney(recurringExpense + oneTimeExpense);
  const netPnL = roundMoney(totalIncome - totalExpense);
  const savingsRate = totalIncome > 0 ? roundMoney((netPnL / totalIncome) * 100) : 0;

  const endProj = projectWalletToDate({
    currentBalance,
    todayStr,
    targetDateStr: endStr,
    recurringItems,
    transactions,
    skips,
  });

  return {
    year,
    month,
    label: `${MONTH_NAMES[month - 1]} ${year}`,
    recurringIncome: roundMoney(recurringIncome),
    oneTimeIncome: roundMoney(oneTimeIncome),
    totalIncome,
    recurringExpense: roundMoney(recurringExpense),
    oneTimeExpense: roundMoney(oneTimeExpense),
    totalExpense,
    netPnL,
    savingsRate,
    projectedEndBalance: endProj.expectedRecurringOnly,
    projectedEndBalanceWithOneTime: endProj.expectedWithOneTime,
    expenseByLabel: buildLabelBreakdown(occurrences, monthTxs, labels, "expense"),
    incomeByLabel: buildLabelBreakdown(occurrences, monthTxs, labels, "income"),
    occurrences,
    transactions: monthTxs,
  };
}

export function computeMultiMonthTrend(params: {
  centerYear: number;
  centerMonth: number;
  monthsBefore?: number;
  monthsAfter?: number;
  recurringItems: readonly BudgeterRecurringItemRecord[];
  transactions: readonly BudgeterTransactionRecord[];
  skips: readonly BudgeterRecurringSkipRecord[];
  labels: readonly BudgeterLabelRecord[];
  currentBalance: number;
  todayStr: string;
}): MultiMonthTrendPoint[] {
  const before = params.monthsBefore ?? 3;
  const after = params.monthsAfter ?? 2;
  const todayTuple = parseDate(params.todayStr);
  const points: MultiMonthTrendPoint[] = [];

  for (let offset = -before; offset <= after; offset += 1) {
    const shifted = shiftMonth(params.centerYear, params.centerMonth, offset);
    const report = computeMonthlyPnL({
      year: shifted.year,
      month: shifted.month,
      recurringItems: params.recurringItems,
      transactions: params.transactions,
      skips: params.skips,
      labels: params.labels,
      currentBalance: params.currentBalance,
      todayStr: params.todayStr,
    });
    const isCurrentMonth =
      shifted.year === todayTuple.year && shifted.month === todayTuple.month;
    const isFutureMonth =
      shifted.year > todayTuple.year ||
      (shifted.year === todayTuple.year && shifted.month > todayTuple.month);

    points.push({
      year: shifted.year,
      month: shifted.month,
      shortLabel: `${SHORT_MONTH_NAMES[shifted.month - 1]} ${String(shifted.year).slice(-2)}`,
      totalIncome: report.totalIncome,
      recurringExpense: report.recurringExpense,
      oneTimeExpense: report.oneTimeExpense,
      totalExpense: report.totalExpense,
      netPnL: report.netPnL,
      endBalance: report.projectedEndBalance,
      isFutureMonth,
      isCurrentMonth,
    });
  }

  return points;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildMonthlyCsv(
  report: MonthlyPnLReport,
  labels: readonly BudgeterLabelRecord[]
): string {
  const labelMap = new Map(labels.map((l) => [l.id, l.name]));
  const rows: Array<Array<string | number>> = [
    ["Date", "Kind", "Type", "Title", "Label", "Amount", "Skipped", "Note"],
  ];

  for (const occ of report.occurrences) {
    rows.push([
      occ.date,
      "Recurring",
      occ.recurringItem.type,
      occ.recurringItem.title,
      (occ.recurringItem.label_id && labelMap.get(occ.recurringItem.label_id)) || "Uncategorized",
      occ.recurringItem.type === "income"
        ? occ.recurringItem.amount.toFixed(2)
        : (-occ.recurringItem.amount).toFixed(2),
      occ.skipped ? "Yes" : "No",
      occ.recurringItem.note,
    ]);
  }

  for (const tx of report.transactions) {
    rows.push([
      tx.date,
      "One-Time",
      tx.type,
      tx.title,
      (tx.label_id && labelMap.get(tx.label_id)) || "Uncategorized",
      tx.type === "income" ? tx.amount.toFixed(2) : (-tx.amount).toFixed(2),
      "No",
      tx.note,
    ]);
  }

  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
}
