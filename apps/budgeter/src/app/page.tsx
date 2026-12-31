import type { Metadata } from "next";
import { BudgeterWorkspace } from "@/components/BudgeterWorkspace";

export const metadata: Metadata = {
  title: "Cashflow Calendar & Planner",
  description:
    "View your expected wallet total for any future day, place monthly subscriptions directly on the calendar, and track monthly PnL reports.",
};

export default function HomePage() {
  return <BudgeterWorkspace />;
}
