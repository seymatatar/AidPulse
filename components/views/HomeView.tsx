// components/views/HomeView.tsx
"use client";

import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  ExternalLink,
  Heart,
  MapPin,
  PackageCheck,
  ShieldAlert,
  Store,
  Wallet,
} from "lucide-react";
import AidGlobe from "@/components/AidGlobe";
import type { AidGlobeHub } from "@/components/AidGlobe";
import PoolDonut from "@/components/PoolDonut";
import { useAppState } from "@/components/AppStateProvider";
import { useLanguage } from "@/components/LanguageProvider";
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  SOL_TRY_RATE,
  explorerTxUrl,
  getAllocationReasonLabel,
  getCategoryLabel,
} from "@/lib/constants";
import { formatSol, formatTry, shortAddress } from "@/lib/format";
import type { PoolCategory, UserRole } from "@/types";

type IconType = React.ComponentType<{ className?: string }>;
type TFn = (en: string, tr: string) => string;

/** Etkileşimli kart/butonlar için ortak yumuşak hover geçişi */
const HOVER_LIFT =
  "transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.01]";

/* -------------------------------------------------------------------------- */
/*  Saha Hub verileri (demo amaçlı sabit örnek değerler)                      */
/* -------------------------------------------------------------------------- */

interface FieldHub {
  id: string;
  city: string;
  hubName: string;
  operator: string;
  lat: number;
  lng: number;
  /** Anlık ihtiyaç yüzdeleri (toplam 100) */
  needs: Record<PoolCategory, number>;
}

/** Kartlarda ve ihtiyaç çubuklarında gösterim sırası */
const NEED_ORDER: PoolCategory[] = [
  "clothing",
  "shelter",
  "water_food",
  "medical",
];

const FIELD_HUBS: FieldHub[] = [
  {
    id: "hatay",
    city: "Hatay",
    hubName: "Defne Hub",
    operator: "AFAD Hatay Koordinasyon",
    lat: 36.202,
    lng: 36.157,
    needs: { clothing: 24, shelter: 34, water_food: 28, medical: 14 },
  },
  {
    id: "kahramanmaras",
    city: "Kahramanmaraş",
    hubName: "Onikişubat Hub",
    operator: "AFAD Kahramanmaraş Koordinasyon",
    lat: 37.575,
    lng: 36.922,
    needs: { clothing: 30, shelter: 30, water_food: 26, medical: 14 },
  },
  {
    id: "adiyaman",
    city: "Adıyaman",
    hubName: "Merkez Hub",
    operator: "AKUT Arama Kurtarma",
    lat: 37.764,
    lng: 38.276,
    needs: { clothing: 26, shelter: 32, water_food: 30, medical: 12 },
  },
  {
    id: "malatya",
    city: "Malatya",
    hubName: "Yeşilyurt Hub",
    operator: "Ahbap Saha Ekibi",
    lat: 38.355,
    lng: 38.309,
    needs: { clothing: 33, shelter: 27, water_food: 25, medical: 15 },
  },
  {
    id: "gaziantep",
    city: "Gaziantep",
    hubName: "Şahinbey Hub",
    operator: "AFAD Gaziantep Koordinasyon",
    lat: 37.066,
    lng: 37.383,
    needs: { clothing: 22, shelter: 24, water_food: 34, medical: 20 },
  },
];

const GLOBE_HUBS: AidGlobeHub[] = FIELD_HUBS.map((hub) => ({
  id: hub.id,
  label: hub.city,
  lat: hub.lat,
  lng: hub.lng,
}));

function computeAverageNeeds(): Record<PoolCategory, number> {
  const result: Record<PoolCategory, number> = {
    water_food: 0,
    shelter: 0,
    clothing: 0,
    medical: 0,
  };
  for (const hub of FIELD_HUBS) {
    for (const id of NEED_ORDER) {
      result[id] += hub.needs[id] / FIELD_HUBS.length;
    }
  }
  return result;
}

const AVERAGE_NEEDS = computeAverageNeeds();

/* -------------------------------------------------------------------------- */
/*  Rol kartları ve metrikler                                                 */
/* -------------------------------------------------------------------------- */

interface RoleCard {
  role: UserRole;
  title: string;
  description: string;
  icon: IconType;
  accent: string;
}

function getRoleCards(t: TFn): RoleCard[] {
  return [
    {
      role: "donor",
      title: t("Donor Login", "Bağışçı Girişi"),
      description: t(
        "Connect Phantom, donate to the shared pool and track where your donation is used",
        "Phantom bağla, ortak havuza bağış yap, bağışının nerede kullanıldığını izle",
      ),
      icon: Heart,
      accent: "text-rose-400 bg-rose-500/10 ring-rose-500/30",
    },
    {
      role: "supplier",
      title: t("Supplier Login", "Tedarikçi Girişi"),
      description: t(
        "Open your business panel with a 10-digit VKN and watch payments live",
        "10 haneli VKN ile işletme panelini aç, ödemeleri canlı izle",
      ),
      icon: Store,
      accent: "text-amber-400 bg-amber-500/10 ring-amber-500/30",
    },
    {
      role: "volunteer",
      title: t("Field Volunteer Login", "Saha Gönüllüsü Girişi"),
      description: t(
        "Log in with an NGO invitation code, audit sales receipts, prove delivery",
        "STK davet koduyla gir, satış fişi denetle, teslimatı kanıtla",
      ),
      icon: BadgeCheck,
      accent: "text-emerald-400 bg-emerald-500/10 ring-emerald-500/30",
    },
  ];
}

interface Metric {
  label: string;
  value: string;
  hint: string;
  icon: IconType;
  accent: string;
}

/* -------------------------------------------------------------------------- */
/*  Canlı zincir akışı olayı                                                  */
/* -------------------------------------------------------------------------- */

interface FeedEvent {
  id: string;
  kind: "donation" | "payment";
  createdAt: string;
  title: string;
  detail: string;
  amountSol: number;
  txSignature: string;
}

type DonutMode = "need" | "spend";

/* -------------------------------------------------------------------------- */
/*  Bileşen                                                                   */
/* -------------------------------------------------------------------------- */

export default function HomeView() {
  const {
    vaultSol,
    vaultConfigured,
    balanceError,
    stats,
    lots,
    payments,
    openLogin,
  } = useAppState();
  const { lang, t } = useLanguage();

  const locale = lang === "en" ? "en-US" : "tr-TR";
  const needsSourceLabel = t(
    "Verified AFAD / Accredited NGO Hub Data",
    "Doğrulanmış AFAD / Akredite STK Hub Verisi",
  );

  const [selectedHubId, setSelectedHubId] = useState<string | null>(null);
  const [donutMode, setDonutMode] = useState<DonutMode>("need");

  const poolSol = vaultSol ?? 0;
  const selectedHub = FIELD_HUBS.find((hub) => hub.id === selectedHubId) ?? null;

  /* Harcama dağılımı (kategoriye göre ödenen SOL) */
  const spentByCategory: Record<PoolCategory, number> = {
    water_food: 0,
    shelter: 0,
    clothing: 0,
    medical: 0,
  };
  for (const payment of payments) {
    spentByCategory[payment.category] += payment.amountSol;
  }
  const totalSpent = Object.values(spentByCategory).reduce(
    (sum, value) => sum + value,
    0,
  );

  const lotsTotalRemaining = lots.reduce(
    (sum, lot) => (lot.status === "active" ? sum + lot.remainingSol : sum),
    0,
  );

  /* Planlanan dağılım (bilgi): mevcut ortak havuz, seçili Hub'ın (veya bölge ortalamasının) yüzdelerine göre */
  const activeNeeds = selectedHub ? selectedHub.needs : AVERAGE_NEEDS;
  const planLedger: Record<PoolCategory, number> = {
    water_food: (lotsTotalRemaining * activeNeeds.water_food) / 100,
    shelter: (lotsTotalRemaining * activeNeeds.shelter) / 100,
    clothing: (lotsTotalRemaining * activeNeeds.clothing) / 100,
    medical: (lotsTotalRemaining * activeNeeds.medical) / 100,
  };
  const topNeed = CATEGORY_ORDER.reduce<PoolCategory>(
    (best, id) => (activeNeeds[id] > activeNeeds[best] ? id : best),
    CATEGORY_ORDER[0],
  );

  const donutLedger = donutMode === "need" ? planLedger : spentByCategory;
  const donutCenterSol = donutMode === "need" ? lotsTotalRemaining : totalSpent;

  /* Canlı zincir akışı: canlı bağışlar + yaşlandırmayla onaylanan ödemeler */
  const donationEvents: FeedEvent[] = lots.flatMap((lot) =>
    lot.txSignature
      ? [
          {
            id: `don-${lot.id}`,
            kind: "donation" as const,
            createdAt: lot.createdAt,
            title: t(
              `${lot.donorLabel} donated to the pool`,
              `${lot.donorLabel} havuza bağış yaptı`,
            ),
            detail: t(
              "The donation was confirmed on-chain and added to the shared pool as a lot.",
              "Bağış zincirde onaylandı ve ortak havuza lot olarak eklendi.",
            ),
            amountSol: lot.initialSol,
            txSignature: lot.txSignature,
          },
        ]
      : [],
  );
  const paymentEvents: FeedEvent[] = payments.map((payment) => ({
    id: `pay-${payment.id}`,
    kind: "payment" as const,
    createdAt: payment.createdAt,
    title: t(
      `${payment.supplierName} (${payment.supplierDistrict}, ${payment.supplierCity}) received a payment`,
      `${payment.supplierName} (${payment.supplierDistrict}, ${payment.supplierCity}) ödeme aldı`,
    ),
    detail: `${t("Aging breakdown:", "Yaşlandırma dökümü:")} ${payment.slices
      .map(
        (slice) =>
          `${slice.donorLabel} ${formatSol(slice.amountSol)} SOL (${
            getAllocationReasonLabel(slice.reason, lang).split(" (")[0]
          })`,
      )
      .join(", ")}`,
    amountSol: payment.amountSol,
    txSignature: payment.txSignature,
  }));
  const feedEvents: FeedEvent[] = [...donationEvents, ...paymentEvents]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 15);

  const metrics: Metric[] = [
    {
      label: t("Pool Balance", "Havuz Bakiyesi"),
      value: vaultConfigured ? `${formatSol(poolSol)} SOL` : "—",
      hint: `≈ ${formatTry(poolSol * SOL_TRY_RATE)} TL ${t(
        "(Devnet, live)",
        "(Devnet, canlı)",
      )}`,
      icon: Wallet,
      accent: "text-emerald-400 bg-emerald-500/10 ring-emerald-500/30",
    },
    {
      label: t("Total Deliveries", "Toplam Teslimat"),
      value: String(stats.deliveries),
      hint:
        stats.paidSol > 0
          ? t(
              `${formatSol(stats.paidSol)} SOL paid to suppliers`,
              `${formatSol(stats.paidSol)} SOL tedarikçilere ödendi`,
            )
          : t(
              "Number of receipts approved and paid",
              "Onaylanıp ödenen fiş sayısı",
            ),
      icon: PackageCheck,
      accent: "text-sky-400 bg-sky-500/10 ring-sky-500/30",
    },
    {
      label: t("Blocked Suspicious Transactions", "Engellenen Şüpheli İşlem"),
      value: String(stats.blocked),
      hint:
        stats.blockedTry > 0
          ? t(
              `Transactions worth ${formatTry(stats.blockedTry)} TL were blocked`,
              `${formatTry(stats.blockedTry)} TL değerinde işlem engellendi`,
            )
          : t(
              "Receipts rejected by AI",
              "AI tarafından reddedilen fişler",
            ),
      icon: ShieldAlert,
      accent: "text-amber-400 bg-amber-500/10 ring-amber-500/30",
    },
  ];

  const roleCards = getRoleCards(t);

  const donutDescription =
    donutMode === "need"
      ? t(
          `Planned allocation of the current shared pool based on the need percentages of ${
            selectedHub ? `the ${selectedHub.city} Hub` : "the average of the 5 Hubs"
          } (informational). It shows the current balance in the pool, not the total disaster gap. Highest share: ${getCategoryLabel(topNeed, lang)}.`,
          `Mevcut ortak havuzun ${selectedHub ? `${selectedHub.city} Hub'ının` : "5 Hub'ın ortalama"} ihtiyaç yüzdelerine göre planlanan dağılımı (bilgilendirme). Toplam afet açığını değil, havuzdaki mevcut bakiyeyi gösterir. En yüksek pay: ${getCategoryLabel(topNeed, lang)}.`,
        )
      : t(
          "Category breakdown of payments made from the shared pool to suppliers.",
          "Ortak havuzdan tedarikçilere yapılan ödemelerin kategori dağılımı.",
        );

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {t("Trace every penny.", "Her kuruşun izini sürün.")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400 sm:text-base">
            {t(
              "AidPulse AI makes disaster relief transparent, instant and verifiable on Solana. This page is the public Transparency Showcase.",
              "AidPulse AI, afet yardımlarını Solana üzerinde şeffaf, anlık ve doğrulanabilir hale getirir. Bu sayfa herkese açık Şeffaflık Vitrini'dir.",
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openLogin()}
          className={`rounded-lg bg-emerald-500 px-5 py-2.5 font-semibold text-zinc-950 hover:bg-emerald-400 hover:shadow-lg hover:shadow-emerald-500/20 ${HOVER_LIFT}`}
        >
          {t("Log in", "Giriş Yap")}
        </button>
      </section>

      {!vaultConfigured && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {lang === "en" ? (
            <p>
              <code className="font-mono">NEXT_PUBLIC_VAULT_PUBLIC_KEY</code> is
              not set or invalid. Check your{" "}
              <code className="font-mono">.env.local</code> file and restart the
              development server.
            </p>
          ) : (
            <p>
              <code className="font-mono">NEXT_PUBLIC_VAULT_PUBLIC_KEY</code>{" "}
              tanımlı değil veya geçersiz.{" "}
              <code className="font-mono">.env.local</code> dosyasını kontrol
              edip geliştirme sunucusunu yeniden başlatın.
            </p>
          )}
        </div>
      )}

      {balanceError && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {t(
              "The pool balance could not be read from the Devnet RPC. Please try again shortly.",
              "Havuz bakiyesi Devnet RPC üzerinden okunamadı. Birazdan tekrar deneyin.",
            )}
          </p>
        </div>
      )}

      {/* Canlı özet metrikler */}
      <section
        aria-label={t("Live summary metrics", "Canlı özet metrikler")}
        className="grid grid-cols-1 gap-4 sm:grid-cols-3"
      >
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <div
              key={metric.label}
              className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-zinc-400">
                  {metric.label}
                </span>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ring-1 ${metric.accent}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold tabular-nums">
                {metric.value}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="text-xs text-zinc-500">{metric.hint}</p>
                <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  {t("Live", "Canlı")}
                </span>
              </div>
            </div>
          );
        })}
      </section>

      {/* Dünya haritası + Doğrulanmış Saha Hub'ları */}
      <section
        aria-label={t("Verified Field Hubs", "Doğrulanmış Saha Hub'ları")}
        className="grid gap-6 lg:grid-cols-2"
      >
        <AidGlobe hubs={GLOBE_HUBS} selectedHubId={selectedHubId} />

        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">
              {t("Verified Field Hubs", "Doğrulanmış Saha Hub'ları")}
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              {t(
                "AFAD / accredited NGO Hubs in the 2023 earthquake region. Click a city: the map focuses on it and live needs appear.",
                "2023 deprem bölgesindeki AFAD / akredite STK Hub'ları. Bir şehre tıklayın: harita odaklansın, anlık ihtiyaçlar görünsün.",
              )}
            </p>
          </div>

          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FIELD_HUBS.map((hub) => {
              const isSelected = hub.id === selectedHubId;
              return (
                <li key={hub.id}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      setSelectedHubId((prev) => (prev === hub.id ? null : hub.id))
                    }
                    className={`w-full rounded-xl border p-4 text-left ${HOVER_LIFT} hover:shadow-lg hover:shadow-emerald-500/10 ${
                      isSelected
                        ? "border-emerald-500/60 bg-emerald-500/10 shadow-lg shadow-emerald-500/10"
                        : "border-zinc-800 bg-zinc-900/60 hover:border-emerald-500/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <MapPin
                          className={`h-4 w-4 ${isSelected ? "text-emerald-300" : "text-rose-400"}`}
                        />
                        {hub.city}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                        <BadgeCheck className="h-3 w-3" />
                        {t("Verified", "Doğrulandı")}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-zinc-300">{hub.hubName}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">{hub.operator}</p>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Seçili Hub'ın anlık ihtiyaçları */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
            {selectedHub ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">
                    {selectedHub.city} · {selectedHub.hubName}
                  </h3>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    {t("Live need", "Anlık ihtiyaç")}
                  </span>
                </div>

                <ul className="mt-4 space-y-3">
                  {NEED_ORDER.map((id) => {
                    const meta = CATEGORY_META[id];
                    const pct = selectedHub.needs[id];
                    return (
                      <li key={id}>
                        <div className="flex items-center justify-between text-sm">
                          <span className={`font-medium ${meta.textClass}`}>
                            {getCategoryLabel(id, lang)}
                          </span>
                          <span className="tabular-nums text-zinc-300">%{pct}</span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${pct}%`, backgroundColor: meta.hex }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <p className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  {needsSourceLabel}
                </p>
                <p className="mt-2 text-[10px] text-zinc-600">
                  {t(
                    "The percentages shown are sample data for demo purposes.",
                    "Gösterilen yüzdeler demo amaçlı örnek verilerdir.",
                  )}
                </p>
              </>
            ) : (
              <p className="text-center text-sm text-zinc-500">
                {t(
                  "Click a Hub card to see live need percentages.",
                  "Anlık ihtiyaç yüzdelerini görmek için bir Hub kartına tıklayın.",
                )}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Planlanan Dağılım (Bilgi) & Harcama Dağılımı */}
        <section
          aria-label={t(
            "Planned allocation and spending breakdown",
            "Planlanan dağılım ve harcama dağılımı",
          )}
          className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6"
        >
          <h2 className="text-lg font-semibold">
            {t(
              "Planned Allocation (Info) & Spending Breakdown",
              "Planlanan Dağılım (Bilgi) & Harcama Dağılımı",
            )}
          </h2>
          <p className="mb-4 mt-1 text-sm text-zinc-400">{donutDescription}</p>

          <div
            role="group"
            aria-label={t("Breakdown view", "Dağılım görünümü")}
            className="mb-5 grid grid-cols-2 gap-2"
          >
            {(
              [
                ["need", t("Planned Allocation (Info)", "Planlanan Dağılım (Bilgi)")],
                ["spend", t("Spending", "Harcama")],
              ] as Array<[DonutMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={donutMode === mode}
                onClick={() => setDonutMode(mode)}
                className={`rounded-lg border px-3 py-2 text-sm font-medium ${HOVER_LIFT} ${
                  donutMode === mode
                    ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300 shadow-md shadow-emerald-500/10"
                    : "border-zinc-700 bg-zinc-950/60 text-zinc-300 hover:border-zinc-600"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <PoolDonut
            ledger={donutLedger}
            centerLabel={
              donutMode === "need"
                ? t("Planned Allocation (Pool)", "Planlanan Dağılım (Havuz)")
                : t("Paid to Suppliers", "Tedarikçilere Ödenen")
            }
            centerSol={donutCenterSol}
            emptyHint={
              donutMode === "need"
                ? t("No active balance in the pool", "Havuzda aktif bakiye yok")
                : t("No payments yet", "Henüz ödeme yok")
            }
            focusCategory={donutMode === "need" ? topNeed : null}
          />

          <p className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-xs text-zinc-400">
            ℹ️{" "}
            {t(
              "This breakdown is for information and allocation showcase only. Spending is not tied to a category: for example, even if the Medical Supplies share is low, a large receipt is paid from the lots in the pool in aging order as long as the shared pool has enough total balance.",
              "Bu dağılım yalnızca bilgilendirme ve tahsis vitrinidir. Harcamalar kategoriye bağlı değildir: örneğin Tıbbi Malzeme payı düşük olsa bile ortak havuzda yeterli toplam bakiye varsa büyük tutarlı bir fiş, havuzdaki lotlardan yaşlandırma sırasıyla düşülerek ödenir.",
            )}
          </p>
        </section>

        {/* Havuz lotları */}
        <section
          aria-label={t("Pool lots", "Havuz lotları")}
          className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6"
        >
          <h2 className="text-lg font-semibold">
            {t("Donation Lots in the Pool", "Havuzdaki Bağış Lotları")}
          </h2>
          <p className="mb-4 mt-1 text-sm text-zinc-400">
            {t("Active lot total:", "Aktif lot toplamı:")}{" "}
            <strong className="tabular-nums text-zinc-200">
              {formatSol(lotsTotalRemaining)} SOL
            </strong>
            .{" "}
            {t(
              "The lot total is automatically synced with the Devnet pool balance; spending is consumed in order by the aging and dust-sweep rules.",
              "Lot toplamı Devnet havuz bakiyesiyle otomatik eşitlenir; harcamalar yaşlandırma ve kırıntı süpürme kurallarıyla sırayla tüketilir.",
            )}
          </p>

          {lots.length === 0 ? (
            <p className="rounded-lg border border-dashed border-zinc-700 p-6 text-center text-sm text-zinc-500">
              {t("Loading pool information…", "Havuz bilgisi yükleniyor…")}
            </p>
          ) : (
            <ul className="space-y-3">
              {lots.map((lot) => {
                const ratio =
                  lot.initialSol > 0 ? lot.remainingSol / lot.initialSol : 0;
                return (
                  <li
                    key={lot.id}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="truncate text-sm font-medium">
                        {lot.donorLabel}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          lot.status === "active"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-zinc-800 text-zinc-500"
                        }`}
                      >
                        {lot.status === "active"
                          ? t("Active", "Aktif")
                          : t("Depleted", "Tükendi")}
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-emerald-400"
                        style={{ width: `${(ratio * 100).toFixed(1)}%` }}
                      />
                    </div>
                    <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs tabular-nums text-zinc-400">
                      <span>
                        {t("Remaining", "Kalan")} {formatSol(lot.remainingSol)} /{" "}
                        {formatSol(lot.initialSol)} SOL
                      </span>
                      <span>{new Date(lot.createdAt).toLocaleString(locale)}</span>
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Herkese açık ödeme defteri */}
      <section
        aria-label={t("Recent distributions", "Son dağıtımlar")}
        className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6"
      >
        <h2 className="text-lg font-semibold">
          {t("Recent Distributions (Public Ledger)", "Son Dağıtımlar (Açık Defter)")}
        </h2>
        <p className="mb-4 mt-1 text-sm text-zinc-400">
          {t(
            "Every payment is verifiable on Solana Devnet; the receipt digest is written on-chain.",
            "Her ödeme Solana Devnet'te doğrulanabilir; fiş özeti zincire yazılır.",
          )}
        </p>

        {payments.length === 0 ? (
          <p className="rounded-lg border border-dashed border-zinc-700 p-6 text-center text-sm text-zinc-500">
            {t("No approved payments yet.", "Henüz onaylanmış ödeme yok.")}
          </p>
        ) : (
          <ul className="space-y-3">
            {payments.slice(0, 8).map((payment) => {
              const meta = CATEGORY_META[payment.category];
              return (
                <li
                  key={payment.id}
                  className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{payment.supplierName}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.bgClass} ${meta.textClass}`}
                      >
                        {getCategoryLabel(payment.category, lang)}
                      </span>
                      <span className="text-xs text-zinc-500">
                        {payment.supplierDistrict}, {payment.supplierCity}
                      </span>
                    </div>
                    <span className="font-bold tabular-nums text-emerald-300">
                      {formatSol(payment.amountSol)} SOL
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    {t("Receipt:", "Fiş:")} {payment.receiptMerchant} ·{" "}
                    {new Date(payment.createdAt).toLocaleString(locale)} ·{" "}
                    {t("Source:", "Kaynak:")}{" "}
                    {payment.slices
                      .map(
                        (slice) =>
                          `${slice.donorLabel} (${formatSol(slice.amountSol)} SOL · ${
                            getAllocationReasonLabel(slice.reason, lang).split(" (")[0]
                          })`,
                      )
                      .join(", ")}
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

      {/* Rol giriş kartları */}
      <section
        aria-label={t("Role logins", "Rol girişleri")}
        className="grid grid-cols-1 gap-4 md:grid-cols-3"
      >
        {roleCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.role}
              type="button"
              onClick={() => openLogin(card.role)}
              className={`group flex flex-col rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 text-left hover:border-emerald-500/50 hover:bg-zinc-900 hover:shadow-lg hover:shadow-emerald-500/10 ${HOVER_LIFT}`}
            >
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-lg ring-1 ${card.accent}`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-lg font-semibold">{card.title}</h3>
              <p className="mt-1 text-sm text-zinc-400">{card.description}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-emerald-400">
                {t("Log in", "Giriş yap")}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </button>
          );
        })}
      </section>

      {/* Canlı Zincir İşlem Akışı */}
      <section
        aria-label={t("Live On-Chain Activity Feed", "Canlı Zincir İşlem Akışı")}
        className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Activity className="h-5 w-5 text-emerald-400" />
            {t("Live On-Chain Activity Feed", "Canlı Zincir İşlem Akışı")}
          </h2>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            {t("Live", "Canlı")}
          </span>
        </div>
        <p className="mb-4 mt-1 text-sm text-zinc-400">
          {t(
            "Donations, SOL payments approved through aging, and blocked suspicious receipts. Transactions from other tabs appear here without refreshing the page.",
            "Bağışlar, yaşlandırmayla onaylanan SOL ödemeleri ve engellenen şüpheli fişler. Diğer sekmelerdeki işlemler sayfa yenilemeden buraya düşer.",
          )}
        </p>

        {stats.blocked > 0 && (
          <div className="mb-3 flex items-start gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-4">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div className="text-sm">
              <p className="font-semibold text-rose-200">
                {t(
                  `${stats.blocked} suspicious ${
                    stats.blocked === 1 ? "receipt was" : "receipts were"
                  } blocked by AI`,
                  `${stats.blocked} şüpheli fiş AI tarafından engellendi`,
                )}
              </p>
              <p className="mt-0.5 text-xs text-rose-200/80">
                {stats.blockedTry > 0
                  ? t(
                      `Transactions worth ${formatTry(stats.blockedTry)} TL in total · `,
                      `Toplam ${formatTry(stats.blockedTry)} TL değerinde işlem · `,
                    )
                  : ""}
                {t(
                  "0 SOL left the pool for these transactions.",
                  "Bu işlemlerden havuzdan 0 SOL çıktı.",
                )}
              </p>
            </div>
          </div>
        )}

        {feedEvents.length === 0 ? (
          <p className="rounded-lg border border-dashed border-zinc-700 p-6 text-center text-sm text-zinc-500">
            {t(
              "No on-chain activity yet. Make a donation or get a receipt approved from the Volunteer window.",
              "Henüz zincir işlemi yok. Bir bağış yapın veya Gönüllü penceresinden fiş onaylatın.",
            )}
          </p>
        ) : (
          <ul className="space-y-3">
            {feedEvents.map((event, index) => {
              const isDonation = event.kind === "donation";
              return (
                <li
                  key={event.id}
                  className={`rounded-lg border p-4 ${
                    index === 0
                      ? "border-emerald-500/40 bg-emerald-500/5"
                      : "border-zinc-800 bg-zinc-950/60"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ${
                          isDonation
                            ? "bg-rose-500/10 text-rose-400 ring-rose-500/30"
                            : "bg-emerald-500/10 text-emerald-400 ring-emerald-500/30"
                        }`}
                      >
                        {isDonation ? (
                          <Heart className="h-4 w-4" />
                        ) : (
                          <ArrowUpRight className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-100">
                          {event.title}
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-400">
                          {event.detail}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-bold tabular-nums ${
                        isDonation ? "text-rose-300" : "text-emerald-300"
                      }`}
                    >
                      {isDonation ? "+" : "−"}
                      {formatSol(event.amountSol)} SOL
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3 pl-11 text-xs text-zinc-500">
                    <span>{new Date(event.createdAt).toLocaleString(locale)}</span>
                    <a
                      href={explorerTxUrl(event.txSignature)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
                    >
                      {shortAddress(event.txSignature, 8)}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}