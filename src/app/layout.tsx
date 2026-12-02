import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3217"),
  title: "Monday Open",
  description: "Wall Street is closed. Solana isn't. What tokenized stocks on Solana say US stocks will open at.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="border-b border-line">
          <nav className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-4 text-sm">
            <Link href="/" className="font-semibold tracking-tight text-base">Monday Open</Link>
            <Link href="/" className="text-muted hover:text-ink">Next open</Link>
            <Link href="/scorecard" className="text-muted hover:text-ink">Scorecard</Link>
            <Link href="/calls" className="text-muted hover:text-ink">Leaderboard</Link>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-5xl flex-wrap justify-between gap-2 px-4 py-4 text-xs text-muted">
            <a href="https://www.coingecko.com/en/api" className="hover:text-ink">Data by Coingecko API</a>
            <span>Stock prices: Yahoo Finance (delayed). Not investment advice.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
