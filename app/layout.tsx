// app/layout.tsx
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import SolanaProvider from "@/components/SolanaProvider";
import { AppStateProvider } from "@/components/AppStateProvider";
import { LanguageProvider } from "@/components/LanguageProvider";
import Navbar from "@/components/Navbar";

export const metadata: Metadata = {
  title: "AidPulse AI | Şeffaf Afet Yardımı",
  description: "Solana üzerinde şeffaf, anlık ve doğrulanabilir afet yardımı.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="tr" className="dark">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
        <LanguageProvider>
          <SolanaProvider>
            <AppStateProvider>
              <Navbar />
              <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
              <footer className="mx-auto max-w-6xl px-4 pb-10 text-center text-xs text-zinc-600">
                AidPulse AI · Hackathon prototipi · Yalnızca Devnet SOL kullanılır
              </footer>
            </AppStateProvider>
          </SolanaProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}