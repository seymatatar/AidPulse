// components/views/DonorView.tsx
"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import {
  LAMPORTS_PER_SOL,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  ReceiptText,
  Send,
  Store,
  Wallet,
} from "lucide-react";
import { useAppState } from "@/components/AppStateProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { formatLotDonorLabel } from "@/lib/allocation";
import {
  QUICK_AMOUNTS,
  SOL_TRY_RATE,
  VAULT_PUBKEY,
  explorerTxUrl,
  getCategoryLabel,
  CATEGORY_META,
} from "@/lib/constants";
import { formatSol, formatTry, shortAddress } from "@/lib/format";
import type { AllocationReason } from "@/types";

type TFn = (en: string, tr: string) => string;
type TxPhase = "idle" | "awaiting_wallet" | "confirming";
type DonorTab = "donate" | "announcements";

interface LastTx {
  signature: string;
  amountSol: number;
}

/* -------------------------------------------------------------------------- */
/*  Yaşlandırma kuralı etiketleri (bildirim kartları için)                    */
/* -------------------------------------------------------------------------- */

interface RuleBadge {
  label: string;
  description: string;
  className: string;
}

function getRuleBadges(t: TFn): Record<AllocationReason, RuleBadge> {
  return {
    aging_priority: {
      label: t("Aging Priority", "Yaşlandırma Önceliği"),
      description: t(
        "The donation that has waited longest in the pool was used first.",
        "Havuzda en uzun süredir bekleyen bağış önce kullanıldı.",
      ),
      className: "border-amber-500/40 bg-amber-500/10 text-amber-300",
    },
    dust_sweep: {
      label: t("Dust Sweep", "Kırıntı Süpürme"),
      description: t(
        "The small balance was used first so that no dust is left in the pool.",
        "Küçük bakiye önce tüketildi; böylece havuzda kırıntı kalmaz.",
      ),
      className: "border-cyan-500/40 bg-cyan-500/10 text-cyan-300",
    },
    balance_priority: {
      label: t("Pool Order", "Havuz Sırası"),
      description: t(
        "Used according to pool order and balance priority.",
        "Havuz sırasına ve bakiye önceliğine göre kullanıldı.",
      ),
      className: "border-violet-500/40 bg-violet-500/10 text-violet-300",
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Okunmamış bildirim takibi (cüzdan başına, localStorage)                   */
/* -------------------------------------------------------------------------- */

const SEEN_PREFIX = "aidpulse-donor-seen-v1:";
const SEEN_MAX = 300;
const seenListeners = new Set<() => void>();

function readSeenRaw(wallet: string): string {
  try {
    return window.localStorage.getItem(SEEN_PREFIX + wallet) ?? "";
  } catch {
    return "";
  }
}

function writeSeen(wallet: string, ids: string[]): void {
  try {
    window.localStorage.setItem(
      SEEN_PREFIX + wallet,
      JSON.stringify(ids.slice(0, SEEN_MAX)),
    );
  } catch {
    // localStorage kullanılamıyorsa rozet yalnızca bu oturumda geçerli olmaz
  }
  for (const listener of seenListeners) listener();
}

function subscribeSeen(listener: () => void): () => void {
  seenListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key.startsWith(SEEN_PREFIX)) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    seenListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function parseSeen(raw: string): Set<string> {
  if (!raw) return new Set<string>();
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return new Set<string>();
    return new Set<string>(
      value.filter((item): item is string => typeof item === "string"),
    );
  } catch {
    return new Set<string>();
  }
}

/* -------------------------------------------------------------------------- */
/*  Hata metinleri                                                            */
/* -------------------------------------------------------------------------- */

function toFriendlyError(err: unknown, t: TFn): string {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  if (
    lower.includes("reject") ||
    lower.includes("denied") ||
    lower.includes("cancel")
  ) {
    return t(
      "The transaction was rejected in the wallet.",
      "İşlem cüzdanda reddedildi.",
    );
  }
  if (lower.includes("insufficient") || lower.includes("0x1")) {
    return t(
      "Insufficient balance. You can use faucet.solana.com to get Devnet SOL.",
      "Yetersiz bakiye. Devnet SOL almak için faucet.solana.com adresini kullanabilirsiniz.",
    );
  }
  if (lower.includes("blockhash") || lower.includes("expired")) {
    return t(
      "The transaction expired. Please try again.",
      "İşlem süresi doldu. Lütfen tekrar deneyin.",
    );
  }
  return t(`Transaction failed: ${message}`, `İşlem başarısız: ${message}`);
}

/* -------------------------------------------------------------------------- */
/*  Bileşen                                                                   */
/* -------------------------------------------------------------------------- */

export default function DonorView() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const {
    session,
    lots,
    notifications,
    vaultConfigured,
    addLiveDonation,
    refreshVaultBalance,
  } = useAppState();
  const { lang, t } = useLanguage();

  const locale = lang === "en" ? "en-US" : "tr-TR";
  const ruleBadges = getRuleBadges(t);

  const [tab, setTab] = useState<DonorTab>("donate");
  const [amountStr, setAmountStr] = useState("0.1");
  const [phase, setPhase] = useState<TxPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<LastTx | null>(null);

  const busy = phase !== "idle";
  const myWallet = session?.walletAddress ?? null;
  const connectedWallet = publicKey ? publicKey.toBase58() : null;
  const walletMismatch =
    connectedWallet !== null && myWallet !== null && connectedWallet !== myWallet;

  const myLots = useMemo(
    () => lots.filter((lot) => myWallet !== null && lot.donorWallet === myWallet),
    [lots, myWallet],
  );
  const myNotifications = useMemo(
    () =>
      notifications.filter(
        (item) => myWallet !== null && item.donorWallet === myWallet,
      ),
    [notifications, myWallet],
  );

  const myInitial = myLots.reduce((sum, lot) => sum + lot.initialSol, 0);
  const myRemaining = myLots.reduce((sum, lot) => sum + lot.remainingSol, 0);
  const myUsed = Math.max(myInitial - myRemaining, 0);

  /* Okunmamış bildirimler */
  const seenRaw = useSyncExternalStore(
    subscribeSeen,
    () => (myWallet ? readSeenRaw(myWallet) : ""),
    () => "",
  );
  const seenIds = useMemo(() => parseSeen(seenRaw), [seenRaw]);
  const unreadCount = useMemo(
    () => myNotifications.filter((item) => !seenIds.has(item.id)).length,
    [myNotifications, seenIds],
  );

  /* Duyurular sekmesi açıkken gelen bildirimler otomatik "okundu" olur */
  useEffect(() => {
    if (tab !== "announcements" || !myWallet || unreadCount === 0) return;
    writeSeen(
      myWallet,
      myNotifications.map((item) => item.id),
    );
  }, [tab, myWallet, unreadCount, myNotifications]);

  async function handleDonate() {
    setError(null);
    setLastTx(null);

    const amountSol = Number(amountStr.replace(",", "."));
    if (!Number.isFinite(amountSol) || amountSol <= 0) {
      setError(
        t("Please enter a valid SOL amount.", "Lütfen geçerli bir SOL tutarı girin."),
      );
      return;
    }
    if (amountSol > 1000) {
      setError(
        t(
          "You can donate at most 1000 SOL at a time.",
          "Tek seferde en fazla 1000 SOL bağışlanabilir.",
        ),
      );
      return;
    }
    if (!VAULT_PUBKEY) {
      setError(
        t(
          "The vault address is not set. Set NEXT_PUBLIC_VAULT_PUBLIC_KEY in .env.local.",
          "Kasa adresi tanımlı değil. .env.local içinde NEXT_PUBLIC_VAULT_PUBLIC_KEY değerini ayarlayın.",
        ),
      );
      return;
    }
    if (!publicKey) {
      setError(
        t(
          "Wallet is not connected. Connect your Phantom wallet from the top right.",
          "Cüzdan bağlı değil. Sağ üstten Phantom cüzdanınızı bağlayın.",
        ),
      );
      return;
    }
    if (walletMismatch) {
      setError(
        t(
          "The connected wallet is not the same as the wallet you logged in with. Switch to the correct wallet or log in again.",
          "Bağlı cüzdan, giriş yaptığınız cüzdanla aynı değil. Doğru cüzdana geçin veya yeniden giriş yapın.",
        ),
      );
      return;
    }

    const lamports = Math.round(amountSol * LAMPORTS_PER_SOL);
    if (lamports < 1) {
      setError(t("The amount is too small.", "Tutar çok küçük."));
      return;
    }

    try {
      setPhase("awaiting_wallet");

      const transaction = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: publicKey,
          toPubkey: VAULT_PUBKEY,
          lamports,
        }),
      );

      const latest = await connection.getLatestBlockhash("confirmed");
      transaction.recentBlockhash = latest.blockhash;
      transaction.feePayer = publicKey;

      const signature = await sendTransaction(transaction, connection);

      setPhase("confirming");
      const confirmation = await connection.confirmTransaction(
        {
          signature,
          blockhash: latest.blockhash,
          lastValidBlockHeight: latest.lastValidBlockHeight,
        },
        "confirmed",
      );
      if (confirmation.value.err) {
        throw new Error(
          t("The transaction failed on-chain.", "İşlem zincirde başarısız oldu."),
        );
      }

      await refreshVaultBalance();
      addLiveDonation({
        walletAddress: publicKey.toBase58(),
        amountSol,
        txSignature: signature,
      });
      setLastTx({ signature, amountSol });
    } catch (err) {
      setError(toFriendlyError(err, t));
    } finally {
      setPhase("idle");
    }
  }

  const buttonLabel =
    phase === "awaiting_wallet"
      ? t("Waiting for wallet approval…", "Cüzdan onayı bekleniyor…")
      : phase === "confirming"
        ? t("Confirming on-chain…", "Zincirde onaylanıyor…")
        : t(
            "Donate to the Pool with Solana Devnet",
            "Solana Devnet ile Havuza Bağış Yap",
          );

  const tabBase =
    "relative flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors sm:flex-none";
  const tabActive = "bg-emerald-500 text-zinc-950";
  const tabIdle = "text-zinc-300 hover:bg-zinc-800";

  const summaryItems: Array<[string, number]> = [
    [t("Total", "Toplam"), myInitial],
    [t("Used", "Kullanılan"), myUsed],
    [t("Remaining", "Kalan"), myRemaining],
  ];

  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {t("Donor Portal", "Bağışçı Portalı")}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-zinc-400 sm:text-base">
          {t(
            "Donations are collected in a single dynamic pool. When your money is paid to suppliers, you can see in the Announcements tab how much of which donation was used and by which rule.",
            "Bağışlar tek dinamik havuzda toplanır. Paranız tedarikçilere ödendiğinde hangi bağışınızdan ne kadarının, hangi kuralla kullanıldığını Duyurular sekmesinde görürsünüz.",
          )}
        </p>
      </section>

      {/* Sekmeler */}
      <div
        role="tablist"
        aria-label={t("Donor portal tabs", "Bağışçı portalı sekmeleri")}
        className="flex gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-1.5 sm:inline-flex"
      >
        <button
          type="button"
          role="tab"
          id="donor-tab-donate"
          aria-selected={tab === "donate"}
          aria-controls="donor-panel-donate"
          onClick={() => setTab("donate")}
          className={`${tabBase} ${tab === "donate" ? tabActive : tabIdle}`}
        >
          <Send className="h-4 w-4" />
          {t("Donate to the Pool", "Havuza Bağış Yap")}
        </button>
        <button
          type="button"
          role="tab"
          id="donor-tab-announcements"
          aria-selected={tab === "announcements"}
          aria-controls="donor-panel-announcements"
          onClick={() => setTab("announcements")}
          className={`${tabBase} ${tab === "announcements" ? tabActive : tabIdle}`}
        >
          <BellRing className="h-4 w-4" />
          {t(
            "Announcements & My Spending Notifications",
            "Duyurular & Harcama Bildirimlerim",
          )}
          {unreadCount > 0 && (
            <span
              aria-label={t(
                `${unreadCount} unread notifications`,
                `${unreadCount} okunmamış bildirim`,
              )}
              className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white tabular-nums"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* ------------------------------ Bağış sekmesi ------------------------------ */}
      {tab === "donate" && (
        <div
          role="tabpanel"
          id="donor-panel-donate"
          aria-labelledby="donor-tab-donate"
          className="grid gap-6 lg:grid-cols-2"
        >
          <section className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
            <h2 className="text-lg font-semibold">
              {t(
                "Donate to the Single Dynamic AidPulse Pool",
                "Tek Dinamik AidPulse Havuzuna Bağış Yap",
              )}
            </h2>

            <div className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm text-emerald-100">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <p>
                {t(
                  "Funds are not locked to a category; they are transferred fairly and without dust to verified field needs by the Aging Algorithm.",
                  "Fonlar kategoriye kilitlenmez; Yaşlandırma Algoritması ile doğrulanmış saha ihtiyaçlarına adil ve kırıntısız aktarılır.",
                )}
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold">
                {t("Amount (SOL)", "Tutar (SOL)")}
              </h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {QUICK_AMOUNTS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    disabled={busy}
                    onClick={() => setAmountStr(String(value))}
                    className={`rounded-lg border px-3 py-1.5 text-sm font-medium tabular-nums transition-colors disabled:opacity-60 ${
                      Number(amountStr.replace(",", ".")) === value
                        ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
                        : "border-zinc-700 bg-zinc-950/60 text-zinc-300 hover:border-zinc-600"
                    }`}
                  >
                    {value} SOL
                  </button>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-3">
                <input
                  type="text"
                  inputMode="decimal"
                  value={amountStr}
                  disabled={busy}
                  onChange={(event) => setAmountStr(event.target.value)}
                  aria-label={t("Donation amount (SOL)", "Bağış tutarı (SOL)")}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-lg font-semibold tabular-nums outline-hidden focus:border-emerald-500 disabled:opacity-60"
                />
                <span className="whitespace-nowrap text-sm text-zinc-400">
                  ≈{" "}
                  {formatTry(
                    (Number(amountStr.replace(",", ".")) || 0) * SOL_TRY_RATE,
                  )}{" "}
                  TL
                </span>
              </div>
            </div>

            {!connectedWallet && (
              <div className="flex items-start gap-3 rounded-lg border border-zinc-700 bg-zinc-950/60 p-3 text-sm text-zinc-300">
                <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <p>
                  {t(
                    "To donate, reconnect your Phantom wallet from the top right.",
                    "Bağış için sağ üstten Phantom cüzdanınızı yeniden bağlayın.",
                  )}
                </p>
              </div>
            )}

            {walletMismatch && (
              <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  {t(
                    `The connected wallet (${shortAddress(connectedWallet ?? "")}) is different from the wallet you logged in with (${shortAddress(myWallet ?? "")}).`,
                    `Bağlı cüzdan (${shortAddress(connectedWallet ?? "")}) giriş yaptığınız cüzdandan (${shortAddress(myWallet ?? "")}) farklı.`,
                  )}
                </p>
              </div>
            )}

            {!vaultConfigured && (
              <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  {t("The vault address is not set (", "Kasa adresi tanımlı değil (")}
                  <code className="font-mono">NEXT_PUBLIC_VAULT_PUBLIC_KEY</code>
                  ).
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={handleDonate}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-3 font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {buttonLabel}
            </button>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{error}</p>
              </div>
            )}

            {lastTx && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-100">
                <p className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-4 w-4" />
                  {t(
                    "Your donation was confirmed on-chain and added to the pool as a lot!",
                    "Bağışınız zincirde onaylandı ve havuza lot olarak eklendi!",
                  )}
                </p>
                <p className="mt-1 text-emerald-200/90">
                  {formatSol(lastTx.amountSol)} SOL
                </p>
                <a
                  href={explorerTxUrl(lastTx.signature)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 break-all font-mono text-xs text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
                >
                  {shortAddress(lastTx.signature, 8)}
                  <ExternalLink className="h-3 w-3 shrink-0" />
                  {t("View on Solana Explorer", "Solana Explorer'da görüntüle")}
                </a>
              </div>
            )}
          </section>

          {/* Benim payım */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
            <h2 className="text-lg font-semibold">
              {t("My Donations in the Pool", "Havuzdaki Bağışlarım")}
            </h2>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              {summaryItems.map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3"
                >
                  <p className="text-xs text-zinc-500">{label}</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    {formatSol(value)}
                  </p>
                  <p className="text-[10px] text-zinc-500">SOL</p>
                </div>
              ))}
            </div>

            <h3 className="mb-2 mt-6 text-sm font-semibold">
              {t("Pool lots", "Havuz lotları")}
            </h3>
            <ul className="space-y-2">
              {lots.map((lot) => {
                const mine = lot.donorWallet === myWallet;
                const ratio =
                  lot.initialSol > 0 ? lot.remainingSol / lot.initialSol : 0;
                return (
                  <li
                    key={lot.id}
                    className={`rounded-lg border p-3 ${
                      mine
                        ? "border-emerald-500/40 bg-emerald-500/5"
                        : "border-zinc-800 bg-zinc-950/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-medium">
                        {formatLotDonorLabel(lot.donorLabel, lang)}
                        {mine && (
                          <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                            {t("You", "Siz")}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums text-zinc-300">
                        {formatSol(lot.remainingSol)} / {formatSol(lot.initialSol)}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-emerald-400"
                        style={{ width: `${(ratio * 100).toFixed(1)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      {/* ---------------------------- Duyurular sekmesi ---------------------------- */}
      {tab === "announcements" && (
        <section
          role="tabpanel"
          id="donor-panel-announcements"
          aria-labelledby="donor-tab-announcements"
          className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6"
        >
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <BellRing className="h-5 w-5 text-emerald-400" />
            {t(
              "Announcements & My Spending Notifications",
              "Duyurular & Harcama Bildirimlerim",
            )}{" "}
            ({myNotifications.length})
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            {t(
              "When your donation is used in a supplier payment, it appears here instantly (including payments from other windows).",
              "Bağışınız bir tedarikçi ödemesinde kullanıldığında burada anında görünür (diğer pencerelerdeki ödemeler dahil).",
            )}
          </p>

          {myNotifications.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-zinc-700 p-6 text-center text-sm text-zinc-500">
              {t(
                "No payment has been made from your donation yet. Make a donation and get a receipt approved from the Helper window.",
                "Henüz bağışınızdan bir ödeme yapılmadı. Bir bağış yapın ve Yardımsever penceresinden bir fiş onaylatın.",
              )}
            </p>
          ) : (
            <ul className="mt-4 space-y-4">
              {myNotifications.map((item) => {
                const meta = CATEGORY_META[item.category];
                const rule = ruleBadges[item.allocationReason];
                return (
                  <li
                    key={item.id}
                    className="overflow-hidden rounded-xl border border-emerald-500/30 bg-linear-to-br from-emerald-500/10 via-zinc-950/60 to-zinc-950/60"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-emerald-500/20 px-4 py-3">
                      <div>
                        <p className="text-xs text-zinc-400">
                          {t("Spending notification", "Harcama bildirimi")}
                        </p>
                        <p className="mt-0.5 text-xl font-bold tabular-nums text-emerald-300">
                          {formatSol(item.amountSol)} SOL
                          <span className="ml-2 text-sm font-medium text-zinc-300">
                            ≈ {formatTry(item.amountTry)} TL
                          </span>
                        </p>
                      </div>
                      <span className="text-xs text-zinc-400">
                        {new Date(item.createdAt).toLocaleString(locale)}
                      </span>
                    </div>

                    <div className="space-y-3 px-4 py-3">
                      <p className="flex flex-wrap items-center gap-2 text-sm text-zinc-100">
                        <Store className="h-4 w-4 shrink-0 text-emerald-400" />
                        <span>
                          {lang === "en" ? (
                            <>
                              This part of your donation was used as a payment to
                              supplier <strong>{item.supplierName}</strong>.
                            </>
                          ) : (
                            <>
                              Bağışınızın bu kısmı{" "}
                              <strong>{item.supplierName}</strong> tedarikçisine
                              ödeme olarak kullanıldı.
                            </>
                          )}
                        </span>
                      </p>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`rounded-full px-2.5 py-1 font-semibold ${meta.bgClass} ${meta.textClass}`}
                        >
                          {getCategoryLabel(item.category, lang)}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-1 font-semibold ${rule.className}`}
                        >
                          {rule.label}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400">{rule.description}</p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-300">
                        <span className="flex items-center gap-1.5">
                          <ReceiptText className="h-3.5 w-3.5 text-zinc-500" />
                          {t("Receipt summary:", "Fiş özeti:")} {item.receiptMerchant}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          #{item.receiptHash.slice(0, 12)}…
                        </span>
                        <a
                          href={explorerTxUrl(item.txSignature)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-auto inline-flex items-center gap-1 font-mono text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
                        >
                          {shortAddress(item.txSignature, 8)}
                          <ExternalLink className="h-3 w-3" />
                          {t(
                            "Verify on Solana Explorer",
                            "Solana Explorer'da doğrula",
                          )}
                        </a>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <p className="mt-6 flex items-start gap-2 border-t border-zinc-800 pt-4 text-xs text-zinc-500">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t(
              "To avoid network congestion, donors receive a lightweight text notification and an on-chain verification link instead of a heavy receipt image.",
              "Ağ yoğunluğunu önlemek için bağışçılara ağır fiş görseli yerine hafif metin bildirimi ve zincir doğrulama linki iletilir.",
            )}
          </p>
        </section>
      )}
    </div>
  );
}