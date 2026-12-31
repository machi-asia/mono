import type { Metadata, Viewport } from "next";
import { MonoAppShell } from "@mono/auth";
import "./watermark.css";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://watermark.machi.asia";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Watermark Studio — Private Photo Watermarking",
    template: "%s | Watermark Studio",
  },
  description:
    "Place your saved Media Library watermark on single or bulk photos directly on your device. Choose corner or repeating full-picture presets, adjust size and opacity, and download instantly.",
  keywords: [
    "photo watermark",
    "bulk image watermark",
    "client-side watermark tool",
    "private photo watermarking",
    "repeating watermark",
    "logo watermark",
    "machi asia",
  ],
  authors: [{ name: "Machi Asia" }],
  creator: "Machi Asia",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "Watermark Studio",
    title: "Watermark Studio — Private Photo Watermarking",
    description:
      "Watermark single or bulk photos right on your device using your Media Library logo, simple presets, and instant ZIP download.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Watermark Studio" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Watermark Studio — Private Photo Watermarking",
    description:
      "Watermark single or bulk photos right on your device using your Media Library logo, simple presets, and instant ZIP download.",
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
      <body className="wm-body">
        <MonoAppShell defaultTheme="dark" requireAuth={true}>
          {children}
        </MonoAppShell>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebApplication",
              name: "Watermark Studio",
              url: SITE_URL,
              description:
                "Private client-side photo watermarking studio powered by the Machi Asia Media Library.",
              applicationCategory: "UtilityApplication",
              operatingSystem: "Any",
              offers: { "@type": "Offer", price: "0" },
            }),
          }}
        />
      </body>
    </html>
  );
}
