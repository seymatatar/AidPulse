// lib/allocation.ts
// Yaşlandırmalı & kırıntı süpürmeli dağıtım algoritması + Devnet havuz eşitlemesi (saf fonksiyonlar).

import type { Lang } from "@/components/LanguageProvider";
import type { AllocationReason, AllocationSlice, PoolLot } from "@/types";

/** Bu değerin altındaki (veya eşit) bakiyeler "kırıntı" sayılır */
export const DUST_THRESHOLD_SOL = 0.05;
/** Bu süreden uzun bekleyen küçük bakiyeler de kırıntı sayılır */
export const DUST_WAIT_HOURS = 72;
export const DUST_SMALL_BALANCE_SOL = 0.1;
/** Yaşlandırma skoru: bekleme saati başına eklenen puan */
export const AGING_WEIGHT_PER_HOUR = 0.04;
/** Demo önceliği verilen cüzdanın lotuna eklenen puan */
export const PRIORITY_BONUS = 5;

/**
 * Havuz cüzdanında harcanamaz bırakılan tutar (rent-exempt minimum + ücret payı).
 * Sunucu tarafındaki kontrolden (app/api/_lib/vault.ts) biraz daha temkinlidir;
 * böylece lot toplamı hiçbir zaman sunucunun ödeyebileceğinden fazla görünmez.
 */
export const VAULT_RESERVE_SOL = 0.001;
/** Havuz cüzdanında lotlara yansımamış bakiyeyi temsil eden lotun kimliği */
export const VAULT_LOT_ID = "lot-vault-balance";
/** Bu cüzdan adı, Devnet havuz bakiyesinden gelen "ortak havuz" lotlarını işaretler */
export const POOL_VAULT_WALLET = "pool-vault";
/** Eşitleme toleransı (SOL): işlem ücretlerinden kaynaklanan küçük farklar yok sayılır */
const RECONCILE_TOLERANCE_SOL = 0.0005;

const EPSILON = 1e-9;
const HOUR_MS = 3_600_000;

function round9(value: number): number {
  return Math.round(value * 1e9) / 1e9;
}

export function getWaitingHours(lot: PoolLot, nowMs: number): number {
  const created = Date.parse(lot.createdAt);
  if (!Number.isFinite(created)) return 0;
  return Math.max(0, (nowMs - created) / HOUR_MS);
}

export function isDustLot(lot: PoolLot, nowMs: number): boolean {
  if (lot.status !== "active" || lot.remainingSol <= EPSILON) return false;
  if (lot.remainingSol <= DUST_THRESHOLD_SOL + EPSILON) return true;
  return (
    getWaitingHours(lot, nowMs) >= DUST_WAIT_HOURS &&
    lot.remainingSol <= DUST_SMALL_BALANCE_SOL
  );
}

export function isDemoLot(lot: PoolLot): boolean {
  return lot.donorWallet.startsWith("demo-");
}

export function totalRemainingSol(lots: PoolLot[]): number {
  return round9(
    lots.reduce(
      (sum, lot) => (lot.status === "active" ? sum + lot.remainingSol : sum),
      0,
    ),
  );
}

/** Havuz cüzdanının harcanabilir bakiyesi (rezerv düşülmüş) */
export function getSpendableSol(vaultSol: number): number {
  return round9(Math.max(vaultSol - VAULT_RESERVE_SOL, 0));
}

/** Demo için hazır 3 örnek lot */
export function createDemoLots(nowMs: number): PoolLot[] {
  const make = (index: number, sol: number, hoursAgo: number): PoolLot => ({
    id: `lot-demo-${index}`,
    donorWallet: `demo-donor-${index}`,
    donorLabel: `Example Donor ${index}`,
    initialSol: sol,
    remainingSol: sol,
    createdAt: new Date(nowMs - hoursAgo * HOUR_MS).toISOString(),
    status: "active",
  });
  return [make(1, 1.35, 96), make(2, 1.55, 18), make(3, 2.8952, 2)];
}

export function createLiveLot(params: {
  id: string;
  donorWallet: string;
  donorLabel: string;
  amountSol: number;
  nowMs: number;
  txSignature?: string;
}): PoolLot {
  return {
    id: params.id,
    donorWallet: params.donorWallet,
    donorLabel: params.donorLabel,
    initialSol: round9(params.amountSol),
    remainingSol: round9(params.amountSol),
    createdAt: new Date(params.nowMs).toISOString(),
    status: "active",
    txSignature: params.txSignature,
  };
}

/**
 * Kayıtlı örnek/havuz/bağışçı etiketlerini aktif dile göre biçimlendirir.
 * Böylece dil değiştiğinde eski veya Türkçe kayıtlı etiketler de tutarlı görünür.
 */
export function formatLotDonorLabel(label: string, lang: Lang): string {
  const trimmed = label.trim();

  const trExampleMatch = /^Örnek Bağışçı\s+(\d+)$/i.exec(trimmed);
  if (trExampleMatch) {
    return lang === "en"
      ? `Example Donor ${trExampleMatch[1]}`
      : `Örnek Bağışçı ${trExampleMatch[1]}`;
  }

  const enExampleMatch = /^Example Donor\s+(\d+)$/i.exec(trimmed);
  if (enExampleMatch) {
    return lang === "en"
      ? `Example Donor ${enExampleMatch[1]}`
      : `Örnek Bağışçı ${enExampleMatch[1]}`;
  }

  if (
    trimmed === "Ortak Havuz Bakiyesi" ||
    trimmed === "Shared Pool Balance"
  ) {
    return lang === "en" ? "Shared Pool Balance" : "Ortak Havuz Bakiyesi";
  }

  const trDonorMatch = /^Bağışçı\s+(.+)$/i.exec(trimmed);
  if (trDonorMatch) {
    return lang === "en"
      ? `Donor ${trDonorMatch[1]}`
      : `Bağışçı ${trDonorMatch[1]}`;
  }

  const enDonorMatch = /^Donor\s+(.+)$/i.exec(trimmed);
  if (enDonorMatch) {
    return lang === "en"
      ? `Donor ${enDonorMatch[1]}`
      : `Bağışçı ${enDonorMatch[1]}`;
  }

  return label;
}

/* -------------------------------------------------------------------------- */
/*  Devnet havuz bakiyesi ile lot toplamının eşitlenmesi                      */
/* -------------------------------------------------------------------------- */

export interface ReconcileResult {
  lots: PoolLot[];
  changed: boolean;
}

/**
 * Aktif lot toplamını, Devnet havuz cüzdanının harcanabilir bakiyesine eşitler.
 */
export function reconcileLotsWithVault(
  lots: PoolLot[],
  vaultSol: number,
  nowMs: number,
): ReconcileResult {
  const spendable = getSpendableSol(vaultSol);
  const activeTotal = totalRemainingSol(lots);
  const diff = round9(spendable - activeTotal);

  if (Math.abs(diff) <= RECONCILE_TOLERANCE_SOL) {
    return { lots, changed: false };
  }

  const updated: PoolLot[] = lots.map((lot) => ({ ...lot }));

  // Zincirde fazlalık var: ortak havuz lotuna ekle
  if (diff > 0) {
    const existing = updated.find(
      (lot) => lot.id === VAULT_LOT_ID && lot.status === "active",
    );
    if (existing) {
      existing.remainingSol = round9(existing.remainingSol + diff);
      existing.initialSol = round9(existing.initialSol + diff);
    } else {
      const idTaken = updated.some((lot) => lot.id === VAULT_LOT_ID);
      updated.push({
        id: idTaken ? `${VAULT_LOT_ID}-${nowMs.toString(36)}` : VAULT_LOT_ID,
        donorWallet: POOL_VAULT_WALLET,
        donorLabel: "Shared Pool Balance",
        initialSol: diff,
        remainingSol: diff,
        createdAt: new Date(nowMs).toISOString(),
        status: "active",
      });
    }
    return { lots: updated, changed: true };
  }

  // Lotlar zincirden fazla: kes
  let toCut = round9(-diff);

  const cut = (lot: PoolLot, amount: number, rebase: boolean) => {
    const take = round9(Math.min(lot.remainingSol, amount));
    lot.remainingSol = round9(lot.remainingSol - take);
    if (rebase) {
      lot.initialSol = Math.max(round9(lot.initialSol - take), lot.remainingSol);
    }
    if (lot.remainingSol <= EPSILON) {
      lot.remainingSol = 0;
      lot.status = "drained";
    }
    toCut = round9(toCut - take);
  };

  // 1) Ortak havuz lotları
  for (const lot of updated) {
    if (toCut <= EPSILON) break;
    if (lot.donorWallet === POOL_VAULT_WALLET && lot.status === "active") {
      cut(lot, toCut, true);
    }
  }

  // 2) Demo lotlar: en büyükten başla (kırıntı/eski lot hikâyesi korunur)
  const demoLots = updated
    .filter((lot) => isDemoLot(lot) && lot.status === "active")
    .sort((a, b) => b.remainingSol - a.remainingSol);
  for (const lot of demoLots) {
    if (toCut <= EPSILON) break;
    cut(lot, toCut, true);
  }

  // 3) Gerçek bağış lotları: en yeniden başla
  const realLots = updated
    .filter(
      (lot) =>
        !isDemoLot(lot) &&
        lot.donorWallet !== POOL_VAULT_WALLET &&
        lot.status === "active",
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  for (const lot of realLots) {
    if (toCut <= EPSILON) break;
    cut(lot, toCut, false);
  }

  return { lots: updated, changed: true };
}

/* -------------------------------------------------------------------------- */
/*  Dağıtım                                                                   */
/* -------------------------------------------------------------------------- */

export interface AllocateOptions {
  /** Demo: bu cüzdanın aktif lotlarına öncelik puanı eklenir */
  priorityWallet?: string | null;
}

export interface AllocationResult {
  lots: PoolLot[];
  slices: AllocationSlice[];
  allocatedSol: number;
  /** Lotlar yetmezse karşılanamayan tutar */
  shortfallSol: number;
}

export function allocateFromPool(
  lots: PoolLot[],
  requiredSol: number,
  nowMs: number = Date.now(),
  options: AllocateOptions = {},
): AllocationResult {
  const updated: PoolLot[] = lots.map((lot) => ({ ...lot }));
  const slices: AllocationSlice[] = [];
  const target = round9(Math.max(requiredSol, 0));
  let needed = target;
  let guard = 0;

  while (needed > EPSILON && guard < 1000) {
    guard += 1;

    const active = updated.filter(
      (lot) => lot.status === "active" && lot.remainingSol > EPSILON,
    );
    if (active.length === 0) break;

    let pick: PoolLot;
    let reason: AllocationReason;

    const dustLots = active
      .filter((lot) => isDustLot(lot, nowMs))
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

    if (dustLots.length > 0) {
      pick = dustLots[0];
      reason = "dust_sweep";
    } else {
      const maxRemaining = Math.max(...active.map((lot) => lot.remainingSol));
      let bestScore = -Infinity;
      pick = active[0];
      reason = "balance_priority";

      for (const lot of active) {
        const balanceTerm = lot.remainingSol / maxRemaining;
        const agingTerm = AGING_WEIGHT_PER_HOUR * getWaitingHours(lot, nowMs);
        const bonus =
          options.priorityWallet && lot.donorWallet === options.priorityWallet
            ? PRIORITY_BONUS
            : 0;
        const score = balanceTerm + agingTerm + bonus;
        if (score > bestScore) {
          bestScore = score;
          pick = lot;
          reason =
            bonus === 0 && agingTerm >= balanceTerm
              ? "aging_priority"
              : "balance_priority";
        }
      }
    }

    const take = round9(Math.min(pick.remainingSol, needed));
    pick.remainingSol = round9(pick.remainingSol - take);
    const drainedCompletely = pick.remainingSol <= EPSILON;
    if (drainedCompletely) {
      pick.remainingSol = 0;
      pick.status = "drained";
    }
    needed = round9(needed - take);

    slices.push({
      lotId: pick.id,
      donorWallet: pick.donorWallet,
      donorLabel: pick.donorLabel,
      amountSol: take,
      reason,
      drainedCompletely,
    });
  }

  return {
    lots: updated,
    slices,
    allocatedSol: round9(target - needed),
    shortfallSol: needed,
  };
}