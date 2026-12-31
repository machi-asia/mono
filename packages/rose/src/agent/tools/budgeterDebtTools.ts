import type { DebtDirection } from "@mono/database";
import type { Tool } from "./index";
import {
  budgeterAddDebt,
  budgeterManageDebt,
  budgeterRecordDebtPayment,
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

function firstString(values: unknown[]): string {
  for (const v of values) {
    if (typeof v === "string") {
      const trimmed = v.trim();
      if (trimmed) return trimmed;
    }
  }
  return "";
}

function parseDirection(raw: unknown): DebtDirection | undefined {
  if (raw === "they_owe_me" || raw === "i_owe_them") return raw;
  return undefined;
}

export const addBudgetDebtTool: Tool = {
  declaration: {
    name: "addBudgetDebt",
    description:
      "Log a peer debt / IOU in Machi Budgeter (supports flexible partial payments). Only 'person' and 'amount' are required. Defaults 'direction' to 'they_owe_me', 'date' to today, and 'adjustWallet' to false (opt-in).",
    parameters: {
      type: "OBJECT",
      properties: {
        person: {
          type: "STRING",
          description: "Contact name or email (e.g. 'Juan', 'Alyssa').",
        },
        amount: {
          type: "NUMBER",
          description: "Total positive debt amount (e.g. 2000).",
        },
        direction: {
          type: "STRING",
          description: "Optional: 'they_owe_me' (default) or 'i_owe_them'.",
        },
        note: {
          type: "STRING",
          description: "Optional reason/memo (e.g. 'Concert tickets', 'Dinner split').",
        },
        date: {
          type: "STRING",
          description: "Optional YYYY-MM-DD date logged. Omit to default to today.",
        },
        dueDate: {
          type: "STRING",
          description: "Optional YYYY-MM-DD due date shown as a Calendar marker.",
        },
        adjustWallet: {
          type: "BOOLEAN",
          description: "Optional: adjust today's wallet balance when logging (defaults to false).",
        },
      },
      required: ["person", "amount"],
    },
  },
  execute: async (args) => {
    try {
      const person = firstString([args.person, args.name, args.contact]);
      const amount = parsePositiveAmount(args.amount ?? args.price ?? args.total);
      if (!person || !Number.isFinite(amount) || amount <= 0) {
        return JSON.stringify({ error: "Valid 'person' and positive 'amount' are required." });
      }
      const res = await budgeterAddDebt({
        person,
        amount,
        direction: parseDirection(args.direction),
        note: typeof args.note === "string" ? args.note : undefined,
        date: typeof args.date === "string" ? args.date : undefined,
        dueDate: typeof args.dueDate === "string" ? args.dueDate : undefined,
        adjustWallet: typeof args.adjustWallet === "boolean" ? args.adjustWallet : false,
      });
      return JSON.stringify({ success: true, ...res });
    } catch (err: any) {
      return JSON.stringify({ error: err?.message || "Failed to log debt." });
    }
  },
};

export const recordDebtPaymentTool: Tool = {
  declaration: {
    name: "recordDebtPayment",
    description:
      "Record a flexible partial (or full) payment on a peer debt in Machi Budgeter (e.g. 'Juan paid 300 today'). Automatically applies to the oldest open debt for that person (FIFO) unless 'debtId' is specified, auto-settles at 0 remaining, and defaults 'adjustWallet' to true.",
    parameters: {
      type: "OBJECT",
      properties: {
        person: {
          type: "STRING",
          description: "Contact name (e.g. 'Juan', 'Alyssa').",
        },
        amount: {
          type: "NUMBER",
          description: "Positive payment amount (e.g. 300).",
        },
        debtId: {
          type: "STRING",
          description: "Optional exact debt UUID to pay against.",
        },
        direction: {
          type: "STRING",
          description: "Optional filter: 'they_owe_me' or 'i_owe_them'.",
        },
        note: {
          type: "STRING",
          description: "Optional payment memo (e.g. 'GCash partial payment').",
        },
        date: {
          type: "STRING",
          description: "Optional YYYY-MM-DD payment date. Omit to default to today.",
        },
        adjustWallet: {
          type: "BOOLEAN",
          description: "Optional: update wallet balance (+ for received, - for paid). Defaults to true.",
        },
      },
      required: ["person", "amount"],
    },
  },
  execute: async (args) => {
    try {
      const person = firstString([args.person, args.name, args.contact]);
      const amount = parsePositiveAmount(args.amount ?? args.paid ?? args.payment);
      if (!person || !Number.isFinite(amount) || amount <= 0) {
        return JSON.stringify({ error: "Valid 'person' and positive 'amount' are required." });
      }
      const res = await budgeterRecordDebtPayment({
        person,
        amount,
        debtId: typeof args.debtId === "string" ? args.debtId : undefined,
        direction: parseDirection(args.direction),
        note: typeof args.note === "string" ? args.note : undefined,
        date: typeof args.date === "string" ? args.date : undefined,
        adjustWallet: typeof args.adjustWallet === "boolean" ? args.adjustWallet : true,
      });
      return JSON.stringify({ success: true, ...res });
    } catch (err: any) {
      return JSON.stringify({ error: err?.message || "Failed to record debt payment." });
    }
  },
};

export const manageBudgetDebtTool: Tool = {
  declaration: {
    name: "manageBudgetDebt",
    description:
      "Query debt balances, settle a specific debt or all open debts for a contact, reopen a settled debt, or delete a debt in Machi Budgeter.",
    parameters: {
      type: "OBJECT",
      properties: {
        action: {
          type: "STRING",
          description:
            "One of: 'summary', 'settle_debt', 'settle_contact', 'reopen_debt', 'delete_debt'.",
        },
        person: {
          type: "STRING",
          description: "Optional contact name to filter or match.",
        },
        debtId: {
          type: "STRING",
          description: "Optional exact debt UUID.",
        },
        adjustWallet: {
          type: "BOOLEAN",
          description: "Optional: update wallet when settling (defaults to true).",
        },
      },
      required: ["action"],
    },
  },
  execute: async (args) => {
    try {
      const action = String(args.action || "") as Parameters<typeof budgeterManageDebt>[0]["action"];
      const valid = ["summary", "settle_debt", "settle_contact", "reopen_debt", "delete_debt"];
      if (!valid.includes(action)) {
        return JSON.stringify({ error: `Invalid action. Use one of: ${valid.join(", ")}` });
      }
      const res = await budgeterManageDebt({
        action,
        person: firstString([args.person, args.name, args.contact]) || undefined,
        debtId: typeof args.debtId === "string" ? args.debtId : undefined,
        adjustWallet: typeof args.adjustWallet === "boolean" ? args.adjustWallet : true,
      });
      return JSON.stringify({ success: true, ...res });
    } catch (err: any) {
      return JSON.stringify({ error: err?.message || "Failed to manage debt." });
    }
  },
};
