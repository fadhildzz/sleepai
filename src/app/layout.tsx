import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";

const TITLE = "SleepAI — Sleep Disorder Risk Prediction";
const DESCRIPTION =
  "Leakage-free machine-learning prediction of Insomnia, Sleep Apnea, and No Disorder from 12 lifestyle and clinical features. FastAPI + Next.js on Vercel.";

export const metadata: Metadata = {
  metadataBase: new URL("https://sleepai.vercel.app"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "https://sleepai.vercel.app",
    siteName: "SleepAI",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
