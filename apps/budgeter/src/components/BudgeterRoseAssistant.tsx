"use client";

import { useCallback } from "react";
import {
  RoseChatModal,
  RoseChatModalFloatingButton,
} from "@mono/rose";

const BUDGETER_ROSE_WELCOME = `Hey! I'm **Rose**, connected directly to your **Machi Budgeter**.

Try telling me just a **name and price** — I'll handle the rest automatically:
- \`"Coffee 185"\` → logs today under **Food & Dining** with a Coffee icon and updates your wallet
- \`"YouTube subscription 300"\` → adds a **monthly** subscription under **Streaming** with a TV icon
- \`"How much will I have on June 2?"\` → forecasts your recurring-only balance
- \`"Juan owes me 2000 for concert tickets"\` → logs a peer IOU with flexible partial payments
- \`"Juan paid 300 today"\` → records a partial payment and updates your wallet
- \`"Skip YouTube on June 2"\` or \`"Set my wallet to 15000"\`

> [!tip] Smart Defaults Active
> Missing dates default to **today**, missing subscription cadences default to **monthly**, and categories/Lucide icons are auto-inferred. <emotion>happy</emotion>`;

export function BudgeterRoseAssistant({ onMutated }: { onMutated: () => void }) {
  const handleTurnComplete = useCallback(
    () => {
      onMutated();
    },
    [onMutated]
  );

  return (
    <>
      <RoseChatModalFloatingButton ariaLabel="Open Rose AI Budget Assistant" />
      <RoseChatModal
        originApp="budgeter"
        title="Rose AI — Budget Assistant"
        subtitle="Say a product & price to log instantly"
        placeholder='Try "Coffee 185" or "YouTube subscription 300"…'
        initialMessage={BUDGETER_ROSE_WELCOME}
        onTurnComplete={handleTurnComplete}
      />
    </>
  );
}
