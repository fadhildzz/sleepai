import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SleepAI — Sleep Disorder Risk Prediction",
  description:
    "Leakage-free machine-learning prediction of Insomnia, Sleep Apnea, and No Disorder from 12 lifestyle and clinical features. FastAPI + Next.js on Vercel.",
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
