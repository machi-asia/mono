import type { Metadata, Viewport } from "next";
import { MonoAppShell } from "@mono/auth";
import "./budgeter.css";
import "./budgeter-calendar.css";
import "./budgeter-reports.css";
import "./budgeter-debts.css";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://budgeter.machi.asia";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Budgeter — Monthly Subscriptions, PnL & Daily Wallet Forecast",
    template: "%s | Budgeter",
  },
  description:
    "Plan monthly subscriptions, log one-time purchases, track monthly PnL, pair Lucide icons with custom labels, and inspect expected daily wallet balances in PHP and more.",
  keywords: [
    "budgeter",
    "subscription tracker",
    "monthly PnL",
    "wallet forecast calendar",
    "expense tracker",
    "personal finance planner",
    "machi asia",
  ],
  authors: [{ name: "Machi Asia" }],
  creator: "Machi Asia",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "Budgeter",
    title: "Budgeter — Monthly Subscriptions, PnL & Daily Wallet Forecast",
    description:
      "Track recurring subscriptions, one-time purchases, monthly profit and loss, and day-by-day future wallet projections.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Machi Budgeter" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Budgeter — Monthly Subscriptions, PnL & Daily Wallet Forecast",
    description:
      "Track recurring subscriptions, one-time purchases, monthly profit and loss, and day-by-day future wallet projections.",
    images: ["/og.png"],
  },
  alternates: {
    canonical: "/",
  },
};

export const viewport: Viewport = {
  themeColor: "#050507",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bdg-body">
        <MonoAppShell defaultTheme="dark" requireAuth={true}>
          {children}
        </MonoAppShell>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebApplication",
              name: "Machi Budgeter",
              url: SITE_URL,
              description:
                "Personal subscription planner, one-time expense tracker, monthly PnL reporter, and daily wallet balance forecaster backed by Supabase.",
              applicationCategory: "FinanceApplication",
              operatingSystem: "Any",
              offers: { "@type": "Offer", price: "0" },
            }),
          }}
        />
      </body>
    </html>
  );
}
