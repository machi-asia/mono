import type { BudgeterCadence, BudgeterCurrency, BudgeterFlowType } from "@mono/database";
import type { Tool } from "./index";
import {
  budgeterAddSubscription,
  budgeterAddTransaction,
  budgeterGetSummary,
  budgeterManageEntry,
  budgeterUpdateWallet,
} from "./budgeter-store";

function parsePositiveAmount(raw: unknown): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? raw : Number.NaN;
  }
  if (typeof raw === "string") {
    const match = raw.match(/[-+]?\d[\d,]*(?:\.\d+)?/);
    if (!match) return Number.NaN;
    const parsed = Number(match[0].replace(/,/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : Number.NaN;
  }
  return Number.NaN;
}

function parseOptionalNumber(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const match = raw.match(/[-+]?\d[\d,]*(?:\.\d+)?/);
    if (!match) return undefined;
    const parsed = Number(match[0].replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function firstNonEmptyString(values: unknown[]): string | undefined {
  for (const v of values) {
    if (typeof v === "string") {
      const trimmed = v.trim();
      if (trimmed) return trimmed;
    }
  }
  return undefined;
}

function resolveTitleAndCategory(args: Record<string, unknown>): {
  title: string;
  category?: string;
} {
  let title = firstNonEmptyString([
    args.title,
    args.name,
    args.item,
    args.itemName,
    args.product,
    args.merchant,
    args.description,
  ]);
  let usedLabelAsTitle = false;
  if (!title) {
    const labelFallback = firstNonEmptyString([args.label]);
    if (labelFallback) {
      title = labelFallback;
      usedLabelAsTitle = true;
    }
  }
  const category = firstNonEmptyString([
    args.category,
    args.categoryName,
    args.labelName,
    args.tag,
    usedLabelAsTitle ? undefined : args.label,
  ]);
  return { title: title || "", category };
}

export const addBudgetTransactionTool: Tool = {
  declaration: {
    name: "addBudgetTransaction",
    description:
      "Log a one-time purchase or income in Machi Budgeter. Only 'title' and 'amount' are required — automatically infers the matching category label & Lucide icon, defaults 'date' to today, defaults 'type' to 'expense', and syncs the user's wallet balance.",
    parameters: {
      type: "OBJECT",
      properties: {
        title: {
          type: "STRING",
          description:
            "Short name of the product, item, or merchant (e.g. 'Burrito', 'Iced Coffee', 'Freelance Bonus'). Do NOT put the spending category here.",
        },
        amount: {
          type: "NUMBER",
          description: "Positive numeric price/amount (e.g. 200 or 185).",
        },
        type: {
          type: "STRING",
          description: "Optional: 'expense' (default) or 'income'.",
        },
        date: {
          type: "STRING",
          description: "Optional YYYY-MM-DD date. Omit to default to today.",
        },
        category: {
          type: "STRING",
          description:
            "Optional spending/income category (mapped to a Budgeter category label, e.g. 'Food & Dining', 'Streaming', 'Groceries', 'Transport'). Omit to auto-infer from title.",
        },
        icon: {
          type: "STRING",
          description: "Optional Lucide icon key override (e.g. 'Coffee', 'Tv', 'ShoppingBag').",
        },
        note: {
          type: "STRING",
          description: "Optional short memo.",
        },
        adjustWallet: {
          type: "BOOLEAN",
          description: "Optional: auto-adjust today's wallet balance (defaults to true).",
        },
      },
      required: ["title", "amount"],
    },
  },
  execute: async (args) => {
    try {
      const { title, category } = resolveTitleAndCategory(args);
      const amount = parsePositiveAmount(args.amount ?? args.price ?? args.cost);
      if (!title || !Number.isFinite(amount) || amount <= 0) {
        return JSON.stringify({ error: "Valid 'title' and positive 'amount' are required." });
      }
      const res = await budgeterAddTransaction({
        title,
        amount,
        type: args.type === "income" ? "income" : "expense",
        date: typeof args.date === "string" ? args.date : undefined,
        label: category,
        icon: typeof args.icon === "string" ? args.icon : undefined,
        note: typeof args.note === "string" ? args.note : undefined,
        adjustWallet: typeof args.adjustWallet === "boolean" ? args.adjustWallet : true,
      });
      return JSON.stringify({
        success: true,
        category: res.labelName,
        ...res,
      });
    } catch (err: any) {
      return JSON.stringify({ error: err?.message || "Failed to log transaction." });
    }
  },
};

export const addBudgetSubscriptionTool: Tool = {
  declaration: {
    name: "addBudgetSubscription",
    description:
      "Add a recurring subscription or recurring income to Machi Budgeter. Only 'title' and 'amount' are required — automatically infers the matching category label & Lucide icon, defaults 'cadence' to 'monthly', defaults 'startDate' to today, and sets billing day from startDate unless specified.",
    parameters: {
      type: "OBJECT",
      properties: {
        title: {
          type: "STRING",
          description:
            "Short name of the subscription or recurring item (e.g. 'YouTube Premium', 'Spotify', 'Payday'). Do NOT put the spending category here.",
        },
        amount: {
          type: "NUMBER",
          description: "Positive numeric amount per billing cycle (e.g. 300).",
        },
        type: {
          type: "STRING",
          description: "Optional: 'expense' (default) or 'income'.",
        },
        cadence: {
          type: "STRING",
          description: "Optional: 'monthly' (default), 'semimonthly', 'weekly', 'biweekly', or 'yearly'.",
        },
        startDate: {
          type: "STRING",
          description: "Optional YYYY-MM-DD start/first billing date. Omit to default to today.",
        },
        dayOfMonth: {
          type: "NUMBER",
          description: "Optional billing day 1-31 for monthly, semimonthly, or yearly schedules.",
        },
        secondDayOfMonth: {
          type: "NUMBER",
          description: "Optional second billing day 1-31 for semimonthly schedules (e.g. 30).",
        },
        dayOfWeek: {
          type: "NUMBER",
          description: "Optional day of week 0 (Sun) - 6 (Sat) for weekly schedules.",
        },
        monthOfYear: {
          type: "NUMBER",
          description: "Optional month 1-12 for yearly schedules.",
        },
        endDate: {
          type: "STRING",
          description: "Optional YYYY-MM-DD end date.",
        },
        category: {
          type: "STRING",
          description:
            "Optional spending/income category (mapped to a Budgeter category label, e.g. 'Streaming', 'Utilities', 'Salary'). Omit to auto-infer from title.",
        },
        icon: {
          type: "STRING",
          description: "Optional Lucide icon key override.",
        },
        note: {
          type: "STRING",
          description: "Optional short memo.",
        },
      },
      required: ["title", "amount"],
    },
  },
  execute: async (args) => {
    try {
      const { title, category } = resolveTitleAndCategory(args);
      const amount = parsePositiveAmount(args.amount ?? args.price ?? args.cost);
      if (!title || !Number.isFinite(amount) || amount <= 0) {
        return JSON.stringify({ error: "Valid 'title' and positive 'amount' are required." });
      }
      const allowedCadences: BudgeterCadence[] = [
        "monthly",
        "semimonthly",
        "weekly",
        "biweekly",
        "yearly",
      ];
      const cadence =
        typeof args.cadence === "string" && allowedCadences.includes(args.cadence as BudgeterCadence)
          ? (args.cadence as BudgeterCadence)
          : undefined;
      const type: BudgeterFlowType = args.type === "income" ? "income" : "expense";

      const res = await budgeterAddSubscription({
        title,
        amount,
        type,
        cadence,
        startDate: typeof args.startDate === "string" ? args.startDate : undefined,
        dayOfMonth: parseOptionalNumber(args.dayOfMonth),
        secondDayOfMonth: parseOptionalNumber(args.secondDayOfMonth),
        dayOfWeek: parseOptionalNumber(args.dayOfWeek),
        monthOfYear: parseOptionalNumber(args.monthOfYear),
        endDate: typeof args.endDate === "string" ? args.endDate : undefined,
        label: category,
        icon: typeof args.icon === "string" ? args.icon : undefined,
        note: typeof args.note === "string" ? args.note : undefined,
      });
      return JSON.stringify({ success: true, category: res.labelName, ...res });
    } catch (err: any) {
      return JSON.stringify({ error: err?.message || "Failed to add subscription." });
    }
  },
};

export const updateBudgetWalletTool: Tool = {
  declaration: {
    name: "updateBudgetWallet",
    description:
      "Update the user's Budgeter wallet anchor balance (absolute 'balance' or relative 'delta') and/or display currency ('PHP', 'USD', 'EUR', 'JPY', 'SGD').",
    parameters: {
      type: "OBJECT",
      properties: {
        balance: {
          type: "NUMBER",
          description: "Optional new absolute wallet balance as of today.",
        },
        delta: {
          type: "NUMBER",
          description: "Optional relative adjustment to add/subtract from current wallet balance.",
        },
        currency: {
          type: "STRING",
          description: "Optional currency code: 'PHP', 'USD', 'EUR', 'JPY', or 'SGD'.",
        },
      },
    },
  },
  execute: async (args) => {
    try {
      const allowedCurrencies: BudgeterCurrency[] = ["PHP", "USD", "EUR", "JPY", "SGD"];
      const currency =
        typeof args.currency === "string" &&
        allowedCurrencies.includes(args.currency.toUpperCase() as BudgeterCurrency)
          ? (args.currency.toUpperCase() as BudgeterCurrency)
          : undefined;
      const wallet = await budgeterUpdateWallet({
        balance: parseOptionalNumber(args.balance),
        delta: parseOptionalNumber(args.delta),
        currency,
      });
      return JSON.stringify({ success: true, wallet });
    } catch (err: any) {
      return JSON.stringify({ error: err?.message || "Failed to update wallet." });
    }
  },
};

export const getBudgetSummaryTool: Tool = {
  declaration: {
    name: "getBudgetSummary",
    description:
      "Read the user's current Budgeter wallet balance, active subscriptions, recent one-time transactions, labels, and optionally project the exact expected recurring-only wallet total on any future YYYY-MM-DD 'targetDate' (e.g. '2026-06-02').",
    parameters: {
      type: "OBJECT",
      properties: {
        targetDate: {
          type: "STRING",
          description: "Optional future YYYY-MM-DD date to forecast expected recurring-only wallet balance.",
        },
      },
    },
  },
  execute: async (args) => {
    try {
      const summary = await budgeterGetSummary(
        typeof args.targetDate === "string" ? args.targetDate : undefined
      );
      return JSON.stringify({ success: true, ...summary });
    } catch (err: any) {
      return JSON.stringify({ error: err?.message || "Failed to load budget summary." });
    }
  },
};

export const manageBudgetEntryTool: Tool = {
  declaration: {
    name: "manageBudgetEntry",
    description:
      "Pause, resume, delete a subscription, skip/restore a subscription on a specific date, or delete a one-time transaction (matched by 'id' or 'title').",
    parameters: {
      type: "OBJECT",
      properties: {
        action: {
          type: "STRING",
          description:
            "One of: 'pause_subscription', 'resume_subscription', 'delete_subscription', 'skip_date', 'unskip_date', 'delete_transaction'.",
        },
        id: {
          type: "STRING",
          description: "Optional exact UUID of the entry.",
        },
        title: {
          type: "STRING",
          description: "Optional entry name to match (e.g. 'YouTube', 'Coffee').",
        },
        date: {
          type: "STRING",
          description: "Required YYYY-MM-DD date for 'skip_date' and 'unskip_date'.",
        },
      },
      required: ["action"],
    },
  },
  execute: async (args) => {
    try {
      const action = String(args.action || "") as Parameters<typeof budgeterManageEntry>[0]["action"];
      const valid = [
        "pause_subscription",
        "resume_subscription",
        "delete_subscription",
        "skip_date",
        "unskip_date",
        "delete_transaction",
      ];
      if (!valid.includes(action)) {
        return JSON.stringify({ error: `Invalid action. Use one of: ${valid.join(", ")}` });
      }
      const matchTitle = firstNonEmptyString([args.title, args.name, args.item, args.label]);
      const res = await budgeterManageEntry({
        action,
        id: typeof args.id === "string" ? args.id : undefined,
        title: matchTitle,
        date: typeof args.date === "string" ? args.date : undefined,
      });
      return JSON.stringify({ success: true, ...res });
    } catch (err: any) {
      return JSON.stringify({ error: err?.message || "Failed to update budget entry." });
    }
  },
};
