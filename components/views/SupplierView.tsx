// components/views/SupplierView.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ExternalLink,
  Landmark,
  RefreshCw,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import RealQr from "@/components/RealQr";
import { buildSolanaPayUri } from "@/lib/solanaPay";
import { useAppState } from "@/components/AppStateProvider";
import { useLanguage } from "@/components/LanguageProvider";
import {
  CATEGORY_META,
  SOL_TRY_RATE,
  explorerAddressUrl,
  explorerTxUrl,
  getCategoryLabel,
} from "@/lib/constants";
import { formatSol, formatTry, shortAddress } from "@/lib/format";
import { subscribeSignals } from "@/lib/liveStore";

interface ToastItem {
  id: string;
  amountSol: number;
}

interface FlowItem {
  /** Animasyonu her yeni ödemede baştan başlatmak için key olarak kullanılır */
  id: string;
  amountSol: number;
}

const TOAST_MS = 6000;
const FLOW_MS = 6500;
const HIGHLIGHT_MS = 7000;

/* Animasyonlar (globals.css'e dokunmadan bileşen içinde tanımlı) */
const LIVE_STYLES = `
@keyframes ap-toast-in {
  from { opacity: 0; transform: translateX(32px) scale(0.96); }
  to   { opacity: 1; transform: translateX(0) scale(1); }
}
@keyframes ap-flow-in {
  from { opacity: 0; transform: translateY(-14px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes ap-packet {
  0%   { left: 0; opacity: 0; }
  12%  { opacity: 1; }
  88%  { opacity: 1; }
  100% { left: calc(100% - 10px); opacity: 0; }
}
@keyframes ap-pop {
  0%   { opacity: 0; transform: scale(0.4); }
  60%  { opacity: 1; transform: scale(1.25); }
  100% { opacity: 1; transform: scale(1); }
}
@keyframes ap-node-glow {
  0%, 100% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0); }
  50%      { box-shadow: 0 0 22px 3px rgba(52, 211, 153, 0.55); }
}
@keyframes ap-bar {
  from { width: 100%; }
  to   { width: 0%; }
}
.ap-toast-in { animation: ap-toast-in 380ms cubic-bezier(0.2, 0.9, 0.3, 1) both; }
.ap-flow-in  { animation: ap-flow-in 420ms ease-out both; }
.ap-packet-1 { animation: ap-packet 1.5s ease-in-out 0.2s 1 both; }
.ap-packet-2 { animation: ap-packet 1.5s ease-in-out 1.8s 1 both; }
.ap-badge-glow { animation: ap-node-glow 1.2s ease-in-out 1.4s 2 both; }
.ap-wallet-glow { animation: ap-node-glow 1.2s ease-in-out 3.2s 2 both; }
.ap-check-pop { animation: ap-pop 520ms ease-out 3.2s 1 both; }
.ap-row-glow { animation: ap-node-glow 1.4s ease-in-out 0s 3 both; }
.ap-bar { animation: ap-bar linear 1 forwards; }
@media (prefers-reduced-motion: reduce) {
  .ap-toast-in, .ap-flow-in, .ap-packet-1, .ap-packet-2, .ap-badge-glow,
  .ap-wallet-glow, .ap-check-pop, .ap-row-glow { animation: none; }
  .ap-packet-1, .ap-packet-2 { opacity: 0; }
}
`;

export default function SupplierView() {
  const {
    session,
    suppliers,
    payments,
    supplierBalances,
    refreshSupplierBalances,
  } = useAppState();
  const { lang, t } = useLanguage();

  const locale = lang === "en" ? "en-US" : "tr-TR";

  const [refreshing, setRefreshing] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [flow, setFlow] = useState<FlowItem | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);
  const flowTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const handledSignalsRef = useRef<Set<string>>(new Set());

  const supplier =
    suppliers.find((item) => item.vkn === session?.supplierVkn) ?? null;
  const supplierVkn = supplier?.vkn ?? null;

  const myPayments = payments.filter(
    (payment) => supplierVkn !== null && payment.supplierVkn === supplierVkn,
  );

  /* Panel açıkken bakiyeyi otomatik güncelle (açılışta + her 8 sn) */
  useEffect(() => {
    void refreshSupplierBalances();
    const intervalId = window.setInterval(() => {
      void refreshSupplierBalances();
    }, 8000);
    return () => window.clearInterval(intervalId);
  }, [refreshSupplierBalances]);

  /* Canlı ödeme sinyali: BroadcastChannel / liveStore → toast + akış animasyonu */
  useEffect(() => {
    if (!supplierVkn) return;

    const unsubscribe = subscribeSignals((signal) => {
      if (signal.type !== "PAYMENT_RECEIVED") return;
      if (signal.supplierVkn !== supplierVkn) return;
      if (handledSignalsRef.current.has(signal.paymentId)) return;
      handledSignalsRef.current.add(signal.paymentId);

      const { paymentId, amountSol } = signal;

      // a) Sağ üstte canlı toast
      setToasts((prev) => [{ id: paymentId, amountSol }, ...prev].slice(0, 4));
      timersRef.current.push(
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((toast) => toast.id !== paymentId));
        }, TOAST_MS),
      );

      // b) Blockchain transfer akış animasyonu (yeni ödeme animasyonu baştan başlatır)
      if (flowTimerRef.current !== null) window.clearTimeout(flowTimerRef.current);
      setFlow({ id: paymentId, amountSol });
      flowTimerRef.current = window.setTimeout(() => {
        setFlow((current) => (current?.id === paymentId ? null : current));
        flowTimerRef.current = null;
      }, FLOW_MS);

      // c) Listede yeni satırı vurgula (liste/toplam zaten paylaşılan durumdan anında güncellenir)
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      setHighlightId(paymentId);
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightId((current) => (current === paymentId ? null : current));
        highlightTimerRef.current = null;
      }, HIGHLIGHT_MS);

      // Zincir bakiyesi: sağlayıcı hemen yeniler, onay gecikmesine karşı bir kez daha
      timersRef.current.push(
        window.setTimeout(() => {
          void refreshSupplierBalances();
        }, 2500),
      );
    });

    return unsubscribe;
  }, [supplierVkn, refreshSupplierBalances]);

  /* Bileşen kapanırken bekleyen tüm zamanlayıcıları temizle */
  useEffect(() => {
    const timers = timersRef;
    const flowTimer = flowTimerRef;
    const highlightTimer = highlightTimerRef;
    return () => {
      for (const id of timers.current) window.clearTimeout(id);
      timers.current = [];
      if (flowTimer.current !== null) window.clearTimeout(flowTimer.current);
      if (highlightTimer.current !== null) {
        window.clearTimeout(highlightTimer.current);
      }
    };
  }, []);

  function dismissToast(id: string) {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      await refreshSupplierBalances();
    } finally {
      setRefreshing(false);
    }
  }

  if (!supplier) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          {t(
            "Your business registration was not found (browser data may have been cleared). Log out and log in again, or create a new business registration.",
            "İşletme kaydınız bulunamadı (tarayıcı verisi temizlenmiş olabilir). Çıkış yapıp yeniden giriş yapın veya yeni işletme kaydı oluşturun.",
          )}
        </p>
      </div>
    );
  }

  const meta = CATEGORY_META[supplier.sector];
  const sectorLabel = getCategoryLabel(supplier.sector, lang);
  const balanceSol = supplierBalances[supplier.walletAddress] ?? 0;
  const totalReceived = myPayments.reduce((sum, p) => sum + p.amountSol, 0);

  const infoItems: Array<[string, string]> = [
    [t("City", "Şehir"), supplier.city],
    [t("District", "İlçe"), supplier.district],
    ["VKN", supplier.vkn],
    [t("Sector", "Sektör"), sectorLabel],
  ];

  return (
    <div className="space-y-8">
      <style>{LIVE_STYLES}</style>

      {/* a) Sağ üst canlı bildirimler (toast) */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 top-20 z-70 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-3"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className="ap-toast-in pointer-events-auto relative overflow-hidden rounded-xl border border-emerald-300/60 bg-emerald-400 px-4 py-3 text-zinc-950 shadow-[0_0_32px_rgba(52,211,153,0.6)]"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <p className="flex-1 text-sm font-bold leading-snug">
                {t(
                  `New Payment Received: +${formatSol(toast.amountSol)} SOL — Confirmed on Solana Devnet`,
                  `Yeni Ödeme Geldi: +${formatSol(toast.amountSol)} SOL — Solana Devnet Onaylı`,
                )}
              </p>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label={t("Dismiss notification", "Bildirimi kapat")}
                className="rounded p-0.5 text-zinc-900/70 transition-colors hover:bg-emerald-300 hover:text-zinc-950"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div
              className="ap-bar absolute bottom-0 left-0 h-1 bg-zinc-950/40"
              style={{ animationDuration: `${TOAST_MS}ms` }}
            />
          </div>
        ))}
      </div>

      {/* b) Blockchain Transfer Akış Animasyonu */}
      {flow && (
        <section
          key={flow.id}
          aria-label={t("Live blockchain transfer", "Canlı blockchain transferi")}
          className="ap-flow-in rounded-2xl border border-emerald-500/40 bg-linear-to-r from-emerald-500/10 via-zinc-950/80 to-emerald-500/10 p-4 sm:p-5"
        >
          <p className="sr-only">
            {t(
              `A +${formatSol(flow.amountSol)} SOL Devnet transfer between the AidPulse Pool and the business wallet was completed.`,
              `AidPulse Havuz ile işletme cüzdanı arasında +${formatSol(flow.amountSol)} SOL Devnet transferi tamamlandı.`,
            )}
          </p>
          <p className="mb-3 flex items-center gap-2 text-xs font-semibold text-emerald-300">
            <Zap className="h-3.5 w-3.5" />
            {t("Live Blockchain Transfer", "Canlı Blockchain Transferi")}
          </p>

          <div
            aria-hidden="true"
            className="flex items-center gap-2 sm:gap-3"
          >
            {/* Havuz */}
            <div className="flex shrink-0 flex-col items-center gap-1.5">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 sm:h-12 sm:w-12">
                <Landmark className="h-5 w-5 text-emerald-300" />
              </span>
              <span className="text-[10px] font-semibold text-zinc-300 sm:text-xs">
                {t("AidPulse Pool", "AidPulse Havuz")}
              </span>
            </div>

            {/* Hat 1 */}
            <div className="relative h-0.5 min-w-6 flex-1 rounded-full bg-zinc-700">
              <span className="ap-packet-1 absolute -top-1 h-2.5 w-2.5 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.95)]" />
              <span className="absolute -right-1 -top-2 text-xs leading-none text-emerald-400">
                ▶
              </span>
            </div>

            {/* Tutar rozeti */}
            <div className="ap-badge-glow shrink-0 rounded-xl border border-emerald-400/60 bg-emerald-500/15 px-2.5 py-2 text-center sm:px-4">
              <p className="text-xs font-bold tabular-nums text-emerald-200 sm:text-sm">
                +{formatSol(flow.amountSol)} SOL
              </p>
              <p className="text-[10px] text-emerald-300/80">· Devnet</p>
            </div>

            {/* Hat 2 */}
            <div className="relative h-0.5 min-w-6 flex-1 rounded-full bg-zinc-700">
              <span className="ap-packet-2 absolute -top-1 h-2.5 w-2.5 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.95)]" />
              <span className="absolute -right-1 -top-2 text-xs leading-none text-emerald-400">
                ▶
              </span>
            </div>

            {/* İşletme cüzdanı */}
            <div className="flex shrink-0 flex-col items-center gap-1.5">
              <span className="ap-wallet-glow relative flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 sm:h-12 sm:w-12">
                <Wallet className="h-5 w-5 text-emerald-300" />
                <span className="ap-check-pop absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400 text-[11px] font-black text-zinc-950">
                  ✓
                </span>
              </span>
              <span className="text-[10px] font-semibold text-zinc-300 sm:text-xs">
                {t("Business Wallet", "İşletme Cüzdanı")}
              </span>
            </div>
          </div>
        </section>
      )}

      <section className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {supplier.businessName}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-zinc-400">
            <span className="font-mono">VKN {supplier.vkn}</span>
            <span>·</span>
            <span>
              {supplier.district}, {supplier.city}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.bgClass} ${meta.textClass}`}
            >
              {sectorLabel}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={handleManualRefresh}
          disabled={refreshing}
          className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-medium transition-colors hover:border-emerald-500/60 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-4 w-4 text-emerald-400 ${refreshing ? "animate-spin" : ""}`}
          />
          {t("Refresh Balance", "Bakiyeyi Yenile")}
        </button>
      </section>

      {/* İşletme bilgileri */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Building2 className="h-5 w-5 text-emerald-400" />
          {t("Business Information", "İşletme Bilgileri")}
        </h2>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
          {infoItems.map(([label, value]) => (
            <div
              key={label}
              className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3"
            >
              <dt className="text-xs text-zinc-500">{label}</dt>
              <dd className="mt-1 truncate font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Cüzdan ve QR */}
        <section className="flex gap-5 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
          <div className="shrink-0">
            <RealQr
              value={buildSolanaPayUri(supplier.walletAddress, supplier.vkn)}
              size={148}
            />
            <p className="mt-1 text-center text-[10px] text-zinc-500">
              {t("Business payment QR", "İşletme ödeme QR")} · VKN {supplier.vkn}
            </p>
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs text-zinc-500">
              <Wallet className="h-3.5 w-3.5" />
              {t("Solana Devnet wallet", "Solana Devnet cüzdanı")}
            </p>
            <a
              href={explorerAddressUrl(supplier.walletAddress)}
              target="_blank"
              rel="noopener noreferrer"
              title={supplier.walletAddress}
              className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
            >
              {shortAddress(supplier.walletAddress, 6)}
              <ExternalLink className="h-3 w-3" />
            </a>

            <p className="mt-4 text-xs text-zinc-500">
              {t("Devnet balance (live)", "Devnet bakiyesi (canlı)")}
            </p>
            <p
              className={`text-3xl font-bold tabular-nums ${
                balanceSol > 0 ? "text-emerald-300" : ""
              }`}
            >
              {formatSol(balanceSol)} SOL
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              {t("Updates automatically", "Otomatik güncellenir")}
            </p>
          </div>
        </section>

        {/* Özet */}
        <section className="grid grid-cols-2 gap-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
            <p className="text-sm text-zinc-400">
              {t("Payments received", "Alınan ödeme")}
            </p>
            <p className="mt-2 text-3xl font-bold tabular-nums">
              {myPayments.length}
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
            <p className="text-sm text-zinc-400">
              {t("Total collected", "Toplam tahsilat")}
            </p>
            <p className="mt-2 text-3xl font-bold tabular-nums">
              {formatSol(totalReceived)}
            </p>
            <p className="text-xs text-zinc-500">
              SOL · ≈ {formatTry(totalReceived * SOL_TRY_RATE)} TL
            </p>
          </div>
        </section>
      </div>

      {/* c) Gelen ödemeler */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-semibold">
          {t("Incoming Payments", "Gelen Ödemeler")}
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          {t(
            "Receipts approved in the Helper window appear here without refreshing the page.",
            "Yardımsever penceresinde onaylanan fişler burada sayfa yenilemeden görünür.",
          )}
        </p>

        {myPayments.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-zinc-700 p-6 text-center text-sm text-zinc-500">
            {t("No payments received yet.", "Henüz ödeme alınmadı.")}
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {myPayments.map((payment) => {
              const isNew = payment.id === highlightId;
              return (
                <li
                  key={payment.id}
                  className={`rounded-lg border p-4 ${
                    isNew
                      ? "ap-row-glow border-emerald-400/70 bg-emerald-500/15"
                      : "border-emerald-500/30 bg-emerald-500/5"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-semibold">
                      +{formatSol(payment.amountSol)} SOL
                      {isNew && (
                        <span className="rounded-full bg-emerald-400 px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                          {t("NEW", "YENİ")}
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-zinc-400">
                      {new Date(payment.createdAt).toLocaleString(locale)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    {t("Receipt:", "Fiş:")} {payment.receiptMerchant} · ≈{" "}
                    {formatTry(payment.amountTry)} TL
                  </p>
                  <a
                    href={explorerTxUrl(payment.txSignature)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 font-mono text-xs text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
                  >
                    {shortAddress(payment.txSignature, 8)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}