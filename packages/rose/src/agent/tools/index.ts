import { askQuestionTool } from "./askQuestion";
import { learnTool } from "./learn";
import { recallTool } from "./recall";
import { rememberTool } from "./remember";
import { forgetTool } from "./forget";
import { webSearchTool } from "./webSearch";
import { searchDocsTool } from "./searchDocs";
import {
  addBudgetTransactionTool,
  addBudgetSubscriptionTool,
  updateBudgetWalletTool,
  getBudgetSummaryTool,
  manageBudgetEntryTool,
} from "./budgeterTools";
import {
  addBudgetDebtTool,
  recordDebtPaymentTool,
  manageBudgetDebtTool,
} from "./budgeterDebtTools";
import {
  setBudgeterClientDate,
  clearBudgeterClientDate,
  budgeterStoreResetForTests,
  inferBudgeterLabelAndIcon,
} from "./budgeter-store";
import {
  setMemoryToolContext,
  clearMemoryToolContext,
  getMemoryToolContext,
} from "./memory-store";

export interface ToolDeclaration {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface Tool {
  declaration: ToolDeclaration;
  execute: (args: Record<string, unknown>) => Promise<string>;
}

export const TOOLS: Tool[] = [
  webSearchTool,
  searchDocsTool,
  askQuestionTool,
  learnTool,
  recallTool,
  rememberTool,
  forgetTool,
  addBudgetTransactionTool,
  addBudgetSubscriptionTool,
  updateBudgetWalletTool,
  getBudgetSummaryTool,
  manageBudgetEntryTool,
  addBudgetDebtTool,
  recordDebtPaymentTool,
  manageBudgetDebtTool,
];

export function getToolByName(name: string): Tool | undefined {
  if (name === "rememberTool") return rememberTool;
  return TOOLS.find((t) => t.declaration.name === name);
}

export const setRememberToolContext = setMemoryToolContext;
export const clearRememberToolContext = clearMemoryToolContext;

export {
  askQuestionTool,
  learnTool,
  recallTool,
  rememberTool,
  forgetTool,
  webSearchTool,
  addBudgetTransactionTool,
  addBudgetSubscriptionTool,
  updateBudgetWalletTool,
  getBudgetSummaryTool,
  manageBudgetEntryTool,
  addBudgetDebtTool,
  recordDebtPaymentTool,
  manageBudgetDebtTool,
  setBudgeterClientDate,
  clearBudgeterClientDate,
  budgeterStoreResetForTests,
  inferBudgeterLabelAndIcon,
  getMemoryToolContext,
};
