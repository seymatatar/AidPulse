// components/Navbar.tsx
"use client";

import { Activity, Home, LogIn, LogOut } from "lucide-react";
import LoginModal from "@/components/LoginModal";
import WalletButton from "@/components/WalletButton";
import { useAppState } from "@/components/AppStateProvider";
import { shortAddress } from "@/lib/format";
import type { ActiveUserSession } from "@/types";

function roleBadge(session: ActiveUserSession): string {
  if (session.role === "volunteer") {
    return `STK Gönüllüsü · ${session.stkCode ?? session.displayName}`;
  }
  if (session.role === "supplier") {
    return `Tedarikçi · ${session.displayName}`;
  }
  return `Bağışçı · ${
    session.walletAddress
      ? shortAddress(session.walletAddress)
      : session.displayName
  }`;
}

export default function Navbar() {
  const { session, showPortal, goHome, enterPortal, openLogin, logout } =
    useAppState();

  const homeActive = !showPortal;

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-zinc-800 bg-zinc-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3">
          {/* Sol: logo + Devnet rozeti */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goHome}
              className="flex items-center gap-2"
              aria-label="Ana sayfaya dön"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/40">
                <Activity className="h-5 w-5 text-emerald-400" />
              </span>
              <span className="text-lg font-bold tracking-tight">
                AidPulse <span className="text-emerald-400">AI</span>
              </span>
            </button>
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 sm:inline-flex">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              Solana Devnet
            </span>
          </div>

          {/* Orta: yalnızca Ana Sayfa */}
          <nav aria-label="Ana gezinme">
            <button
              type="button"
              onClick={goHome}
              aria-current={homeActive ? "page" : undefined}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                homeActive
                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                  : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              }`}
            >
              <Home className="h-4 w-4" />
              Ana Sayfa
            </button>
          </nav>

          {/* Sağ: giriş / rol rozeti */}
          <div className="flex flex-wrap items-center gap-2">
            {session ? (
              <>
                {session.role === "donor" && <WalletButton />}
                <button
                  type="button"
                  onClick={enterPortal}
                  title="Portalıma git"
                  className={`max-w-56 truncate rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors sm:max-w-xs ${
                    showPortal
                      ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                      : "border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-emerald-500/50"
                  }`}
                >
                  {roleBadge(session)}
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:border-rose-500/60 hover:text-rose-300"
                >
                  <LogOut className="h-4 w-4" />
                  Çıkış / Rol Değiştir
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => openLogin()}
                className="flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
              >
                <LogIn className="h-4 w-4" />
                Giriş Yap
              </button>
            )}
          </div>
        </div>
      </header>

      <LoginModal />
    </>
  );
}