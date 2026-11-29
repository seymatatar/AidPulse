// lib/constants.ts
import { PublicKey } from "@solana/web3.js";
import type { AllocationReason, PoolCategory } from "@/types";
import type { Lang } from "@/components/LanguageProvider";

/* -------------------------------------------------------------------------- */
/*  Ağ ve kasa ayarları (yalnızca NEXT_PUBLIC_* değişkenleri)                 */
/* -------------------------------------------------------------------------- */

export const RPC_ENDPOINT: string =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.devnet.solana.com";

/** Temsili kur: 1 SOL = 6.000 TL */
export const SOL_TRY_RATE = 3571.4285714285716; // 1 SOL = 3571.4285714285716 TRY

function parseVaultKey(): PublicKey | null {
  const raw = process.env.NEXT_PUBLIC_VAULT_PUBLIC_KEY;
  if (!raw) return null;
  try {
    return new PublicKey(raw.trim());
  } catch {
    return null;
  }
}

/** Kasa (havuz) cüzdanının public key'i. Tanımsız/geçersizse null. */
export const VAULT_PUBKEY: PublicKey | null = parseVaultKey();

export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

export function explorerAddressUrl(address: string): string {
  return `https://explorer.solana.com/address/${address}?cluster=devnet`;
}

/* -------------------------------------------------------------------------- */
/*  Kategoriler                                                               */
/* -------------------------------------------------------------------------- */

export interface CategoryMeta {
  id: PoolCategory;
  /** Türkçe etiket (mevcut alan, değişmedi) */
  label: string;
  /** İngilizce etiket */
  labelEn: string;
  /** SVG halka rengi */
  hex: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
}

export const CATEGORY_ORDER: PoolCategory[] = [
  "water_food",
  "shelter",
  "clothing",
  "medical",
];

export const CATEGORY_META: Record<PoolCategory, CategoryMeta> = {
  water_food: {
    id: "water_food",
    label: "Su & Gıda",
    labelEn: "Water & Food",
    hex: "#22d3ee",
    textClass: "text-cyan-400",
    bgClass: "bg-cyan-500/10",
    borderClass: "border-cyan-500/50",
  },
  shelter: {
    id: "shelter",
    label: "Barınma",
    labelEn: "Shelter",
    hex: "#fbbf24",
    textClass: "text-amber-400",
    bgClass: "bg-amber-500/10",
    borderClass: "border-amber-500/50",
  },
  clothing: {
    id: "clothing",
    label: "Giyim",
    labelEn: "Clothing",
    hex: "#a78bfa",
    textClass: "text-violet-400",
    bgClass: "bg-violet-500/10",
    borderClass: "border-violet-500/50",
  },
  medical: {
    id: "medical",
    label: "Tıbbi Malzeme",
    labelEn: "Medical Supplies",
    hex: "#fb7185",
    textClass: "text-rose-400",
    bgClass: "bg-rose-500/10",
    borderClass: "border-rose-500/50",
  },
};

/** Aktif dile göre kategori etiketi döndürür. */
export function getCategoryLabel(category: PoolCategory, lang: Lang): string {
  const meta = CATEGORY_META[category];
  return lang === "en" ? meta.labelEn : meta.label;
}

/** Tedarikçi kaydında seçilebilen sektörler */
export const SUPPLIER_SECTORS: PoolCategory[] = [...CATEGORY_ORDER];

/** Hızlı bağış butonları (SOL) */
export const QUICK_AMOUNTS: number[] = [0.05, 0.1, 0.25, 0.5];

/* -------------------------------------------------------------------------- */
/*  Dağıtım nedenleri                                                         */
/* -------------------------------------------------------------------------- */

export const ALLOCATION_REASON_LABELS: Record<AllocationReason, string> = {
  aging_priority: "Yaşlandırma önceliği (uzun süredir bekleyen bağış)",
  dust_sweep: "Kırıntı süpürme (küçük bakiye önce kullanıldı)",
  balance_priority: "Bakiye önceliği",
};

export const ALLOCATION_REASON_LABELS_EN: Record<AllocationReason, string> = {
  aging_priority: "Aging priority (longest-waiting donation first)",
  dust_sweep: "Dust sweep (smallest balance used first)",
  balance_priority: "Balance priority",
};

/** Aktif dile göre dağıtım nedeni etiketi döndürür. */
export function getAllocationReasonLabel(
  reason: AllocationReason,
  lang: Lang,
): string {
  return lang === "en"
    ? ALLOCATION_REASON_LABELS_EN[reason]
    : ALLOCATION_REASON_LABELS[reason];
}

/* -------------------------------------------------------------------------- */
/*  Demo giriş verileri                                                       */
/* -------------------------------------------------------------------------- */

/** STK akreditasyon (davet) kodları → STK adı */
export const STK_CODES: Record<string, string> = {
  "AFAD-HTY-2026": "AFAD Hatay Koordinasyon",
  "AHBAP-34-09": "Ahbap İstanbul Saha Ekibi",
  "AKUT-TR-26": "AKUT Arama Kurtarma",
};

export const DEMO_STK_CODE = "AFAD-HTY-2026";
export const DEMO_SUPPLIER_VKN = "4829103756";
export const DEMO_SUPPLIER_NAME = "TEST TEDARIKCI A.S.";

/**
 * Demo modu: en son canlı bağış yapan cüzdanın lotuna dağıtımda öncelik verilir.
 * Böylece demo sırasında bağışçı kendi bağışının kullanıldığını görür.
 * Kapatmak için false yapın (algoritma saf yaşlandırma kurallarına döner).
 */
export const DEMO_FAVOR_LATEST_DONOR = true;

export function lookupStk(
  rawCode: string,
): { code: string; name: string } | null {
  const code = rawCode.trim().toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(STK_CODES, code)) return null;
  return { code, name: STK_CODES[code] };
}