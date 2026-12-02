import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3217"),
  title: "Weekend Markets",
  description: "Wall Street is shut. Trade the Monday open. One higher/lower market per stock, priced by a pm-AMM on Solana.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="border-b border-line">
          <nav className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-4 text-sm">
            <Link href="/" className="font-semibold tracking-tight text-base">Weekend Markets</Link>
            <Link href="/" className="text-muted hover:text-ink">Markets</Link>
            <Link href="/results" className="text-muted hover:text-ink">Results</Link>
            <Link href="/forecast" className="text-muted hover:text-ink">Forecast</Link>
            <Link href="/scorecard" className="text-muted hover:text-ink">Scorecard</Link>
            <span className="ml-auto rounded-full border border-line px-2 py-0.5 text-xs text-muted">Solana devnet · test USDC</span>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-5xl flex-wrap justify-between gap-2 px-4 py-4 text-xs text-muted">
            <a href="https://www.coingecko.com/en/api" className="hover:text-ink">Data by Coingecko API</a>
            <span>Markets: Predict pm-AMM on Solana devnet, test USDC only, no real money. Stock prices: Yahoo Finance. Not investment advice.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
