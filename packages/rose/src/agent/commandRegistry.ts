import { TOOLS } from "./tools";

export interface CommandItem {
  id: string;
  title: string;
  subtitle?: string;
  category: string;
  termBadge: string;
  promptText: string;
}

export interface CommandCategory {
  command: string;
  label: string;
  description: string;
  icon: string;
  items: CommandItem[];
}

export const DEFAULT_COMMAND_CATEGORIES: CommandCategory[] = [
  {
    command: "/web",
    label: "Web Search",
    description: "Search the web for up-to-date information and real-time facts",
    icon: "Globe",
    items: [
      {
        id: "web-search-query",
        title: "Search the Web",
        subtitle: "Query live web results using webSearch tool",
        category: "web",
        termBadge: `@tool:"webSearch"`,
        promptText: `@tool:"webSearch" `,
      },
    ],
  },
  {
    command: "/picker",
    label: "Option Picker",
    description: "Prompt interactive choice buttons",
    icon: "ListChecks",
    items: [
      {
        id: "tool-ask-question",
        title: "Ask Interactive Question",
        subtitle: "Presents clickable choice buttons in the chat UI",
        category: "tool",
        termBadge: `@tool:"askQuestion"`,
        promptText: `@tool:"askQuestion" `,
      },
    ],
  },
  {
    command: "/memory",
    label: "Long-Term Memory",
    description: "Manage index-based long-term memory: learn, recall, remember, forget",
    icon: "Brain",
    items: [
      {
        id: "tool-learn",
        title: "Learn a New Memory",
        subtitle: "Writes a new memory index with a full description",
        category: "tool",
        termBadge: `@tool:"learn"`,
        promptText: `@tool:"learn" `,
      },
      {
        id: "tool-recall",
        title: "Recall a Memory Index",
        subtitle: "Reads the full description of an existing memory index",
        category: "tool",
        termBadge: `@tool:"recall"`,
        promptText: `@tool:"recall" `,
      },
      {
        id: "tool-remember",
        title: "Edit / Update a Memory",
        subtitle: "Replaces the description of an existing memory index",
        category: "tool",
        termBadge: `@tool:"remember"`,
        promptText: `@tool:"remember" `,
      },
      {
        id: "tool-forget",
        title: "Forget a Memory Index",
        subtitle: "Deletes a memory index and its details",
        category: "tool",
        termBadge: `@tool:"forget"`,
        promptText: `@tool:"forget" `,
      },
    ],
  },
  {
    command: "/budget",
    label: "Budgeter Actions",
    description: "Log expenses, add subscriptions, update wallet, or forecast balances",
    icon: "Wallet",
    items: [
      {
        id: "tool-budget-tx",
        title: "Log Quick Expense / Income",
        subtitle: "Auto-labels with Lucide icon and defaults date to today",
        category: "budget",
        termBadge: `@tool:"addBudgetTransaction"`,
        promptText: `@tool:"addBudgetTransaction" `,
      },
      {
        id: "tool-budget-sub",
        title: "Add Subscription / Recurring",
        subtitle: "Defaults to monthly cadence and today's billing day",
        category: "budget",
        termBadge: `@tool:"addBudgetSubscription"`,
        promptText: `@tool:"addBudgetSubscription" `,
      },
      {
        id: "tool-budget-summary",
        title: "Check Balance & Forecast",
        subtitle: "Inspect wallet total, subscriptions, or future date projection",
        category: "budget",
        termBadge: `@tool:"getBudgetSummary"`,
        promptText: `@tool:"getBudgetSummary" `,
      },
      {
        id: "tool-budget-wallet",
        title: "Update Wallet Balance",
        subtitle: "Set or adjust current wallet anchor balance or currency",
        category: "budget",
        termBadge: `@tool:"updateBudgetWallet"`,
        promptText: `@tool:"updateBudgetWallet" `,
      },
    ],
  },
  {
    command: "/tools",
    label: "Available Tools",
    description: "Inspect tools registered in Rose AI",
    icon: "Wrench",
    items: TOOLS.map((t) => ({
      id: `tool-${t.declaration.name}`,
      title: t.declaration.name,
      subtitle: t.declaration.description,
      category: "tool",
      termBadge: `@tool:"${t.declaration.name}"`,
      promptText: `@tool:"${t.declaration.name}" `,
    })),
  },
];

export function getAgentCommandCategories(customCategories?: CommandCategory[]): CommandCategory[] {
  if (!customCategories || customCategories.length === 0) {
    return DEFAULT_COMMAND_CATEGORIES;
  }
  const map = new Map<string, CommandCategory>();
  for (const cat of DEFAULT_COMMAND_CATEGORIES) {
    map.set(cat.command.toLowerCase(), cat);
  }
  for (const cat of customCategories) {
    map.set(cat.command.toLowerCase(), cat);
  }
  return Array.from(map.values());
}
