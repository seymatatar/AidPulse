// lib/liveStore.ts
// Sekmeler/pencereler arası canlı senkron (localStorage + BroadcastChannel + storage olayı).
// Rol oturumu (userSession) ise sessionStorage'da, yani pencereye özeldir.

import { Keypair } from "@solana/web3.js";
import { createDemoLots } from "@/lib/allocation";
import type {
  AuditStats,
  DonorNotification,
  PaymentRecord,
  PoolLot,
  Supplier,
  UserSession,
} from "@/types";

export const STORAGE_KEY = "aidpulse-live-v8";
export const SESSION_KEY = "aidpulse-session-v5";
export const CHANNEL_NAME = "aidpulse-live-sync";
const STATE_VERSION = 8;

/* -------------------------------------------------------------------------- */
/*  Paylaşılan durum                                                          */
/* -------------------------------------------------------------------------- */

export interface SharedState {
  version: number;
  lots: PoolLot[];
  suppliers: Supplier[];
  notifications: DonorNotification[];
  payments: PaymentRecord[];
  stats: AuditStats;
  /** Demo: en son canlı bağış yapan cüzdan (dağıtımda öncelik alır) */
  focusDonorWallet: string | null;
  /**
   * Bir ödeme akışı sürerken (ms epoch) lot/havuz eşitlemesi durdurulur;
   * zincirdeki düşüş ile lot düşüşünün çift sayılmasını önler. 0 = kilit yok.
   */
  paymentLockUntil: number;
}

export type LiveSignal =
  | {
      type: "PAYMENT_RECEIVED";
      paymentId: string;
      supplierVkn: string;
      amountSol: number;
    }
  | { type: "STATE_CHANGED" };

export interface MutationResult {
  state: SharedState;
  signal?: LiveSignal;
}

const EMPTY_STATE: SharedState = {
  version: STATE_VERSION,
  lots: [],
  suppliers: [],
  notifications: [],
  payments: [],
  stats: { deliveries: 0, blocked: 0, blockedTry: 0, paidSol: 0 },
  focusDonorWallet: null,
  paymentLockUntil: 0,
};

let cache: SharedState | null = null;
let cacheRaw: string | null = null;
let wired = false;
let channel: BroadcastChannel | null = null;

const sharedListeners = new Set<() => void>();
const signalListeners = new Set<(signal: LiveSignal) => void>();

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

/* -------------------------------------------------------------------------- */
/*  Başlangıç (seed) verileri                                                 */
/* -------------------------------------------------------------------------- */

function createSeedSuppliers(nowMs: number): Supplier[] {
  const definitions: Array<{
    name: string;
    vkn: string;
    city: string;
    district: string;
    sector: Supplier["sector"];
  }> = [
    {
      name: "TEST TEDARIKCI A.S.",
      vkn: "4829103756",
      city: "Hatay",
      district: "Defne",
      sector: "water_food",
    },
    {
      name: "Kadıköy Tekstil Ltd. Şti.",
      vkn: "1760293845",
      city: "İstanbul",
      district: "Kadıköy",
      sector: "clothing",
    },
    {
      name: "Şahinbey Çadır & Barınma A.Ş.",
      vkn: "3095716284",
      city: "Gaziantep",
      district: "Şahinbey",
      sector: "shelter",
    },
    {
      name: "Antakya Medikal Ltd. Şti.",
      vkn: "5207341968",
      city: "Hatay",
      district: "Antakya",
      sector: "medical",
    },
  ];

  return definitions.map((def, index) => {
    const walletAddress = Keypair.generate().publicKey.toBase58();
    return {
      id: `sup-seed-${index + 1}`,
      businessName: def.name,
      vkn: def.vkn,
      sector: def.sector,
      city: def.city,
      district: def.district,
      walletAddress,
      qrPayload: `aidpulse:pay:${walletAddress}`,
      isVerified: true,
      createdAt: new Date(nowMs).toISOString(),
    };
  });
}

function createSeedState(nowMs: number): SharedState {
  return {
    version: STATE_VERSION,
    lots: createDemoLots(nowMs),
    suppliers: createSeedSuppliers(nowMs),
    notifications: [],
    payments: [],
    stats: { deliveries: 0, blocked: 0, blockedTry: 0, paidSol: 0 },
    focusDonorWallet: null,
    paymentLockUntil: 0,
  };
}

/* -------------------------------------------------------------------------- */
/*  Depolama okuma/yazma                                                      */
/* -------------------------------------------------------------------------- */

function isSharedState(value: unknown): value is SharedState {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record.version === STATE_VERSION &&
    Array.isArray(record.lots) &&
    Array.isArray(record.suppliers) &&
    Array.isArray(record.notifications) &&
    Array.isArray(record.payments) &&
    typeof record.paymentLockUntil === "number" &&
    typeof record.stats === "object" &&
    record.stats !== null
  );
}

function readStorage(): { raw: string; state: SharedState } | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isSharedState(parsed) ? { raw, state: parsed } : null;
  } catch {
    return null;
  }
}

function writeStorage(state: SharedState): string | null {
  try {
    const raw = JSON.stringify(state);
    window.localStorage.setItem(STORAGE_KEY, raw);
    return raw;
  } catch {
    return null;
  }
}

function ensureInit(): SharedState {
  if (cache) return cache;
  const stored = readStorage();
  if (stored) {
    cache = stored.state;
    cacheRaw = stored.raw;
    return stored.state;
  }
  const seed = createSeedState(Date.now());
  cache = seed;
  cacheRaw = writeStorage(seed);
  return seed;
}

/** Başka bir pencere yazdıysa önbelleği günceller; değişiklik olduysa true döner */
function refreshFromStorage(): boolean {
  const stored = readStorage();
  if (!stored || stored.raw === cacheRaw) return false;
  cache = stored.state;
  cacheRaw = stored.raw;
  return true;
}

function notifyShared(): void {
  for (const listener of sharedListeners) listener();
}

function emitSignal(signal: LiveSignal): void {
  for (const listener of signalListeners) listener(signal);
}

function wire(): void {
  if (wired || !isBrowser()) return;
  wired = true;

  // Yedek yol: storage olayı (diğer pencerelerde localStorage değişince)
  window.addEventListener("storage", (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    if (refreshFromStorage()) notifyShared();
  });

  // Ana yol: BroadcastChannel (anlık)
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<LiveSignal>) => {
      if (refreshFromStorage()) notifyShared();
      const signal = event.data;
      if (signal && signal.type === "PAYMENT_RECEIVED") emitSignal(signal);
    };
  }
}

/* -------------------------------------------------------------------------- */
/*  useSyncExternalStore API'si (paylaşılan durum)                            */
/* -------------------------------------------------------------------------- */

export function subscribeShared(listener: () => void): () => void {
  wire();
  sharedListeners.add(listener);
  return () => {
    sharedListeners.delete(listener);
  };
}

export function getSharedSnapshot(): SharedState {
  if (!isBrowser()) return EMPTY_STATE;
  return ensureInit();
}

export function getSharedServerSnapshot(): SharedState {
  return EMPTY_STATE;
}

export function subscribeSignals(
  listener: (signal: LiveSignal) => void,
): () => void {
  wire();
  signalListeners.add(listener);
  return () => {
    signalListeners.delete(listener);
  };
}

/**
 * En güncel durumu okuyup değiştirir, kaydeder ve tüm pencerelere yayınlar.
 * Mutator aynı state nesnesini döndürür ve sinyal vermezse hiçbir şey yazılmaz/yayınlanmaz.
 */
export function mutateShared(
  mutator: (state: SharedState) => MutationResult,
): void {
  if (!isBrowser()) return;
  wire();
  ensureInit();
  refreshFromStorage();

  const current = cache ?? EMPTY_STATE;
  const { state: next, signal } = mutator(current);

  if (next === current && !signal) return;

  cache = next;
  cacheRaw = writeStorage(next);
  notifyShared();

  const message: LiveSignal = signal ?? { type: "STATE_CHANGED" };
  channel?.postMessage(message);
  if (signal) emitSignal(signal);
}

/* -------------------------------------------------------------------------- */
/*  Rol oturumu (sessionStorage: pencereye özel)                              */
/* -------------------------------------------------------------------------- */

let sessionRaw: string | null | undefined = undefined;
let sessionCache: UserSession = null;
const sessionListeners = new Set<() => void>();

function parseSession(raw: string | null): UserSession {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const record = value as Record<string, unknown>;
    const role = record.role;
    if (role !== "donor" && role !== "volunteer" && role !== "supplier") {
      return null;
    }
    if (typeof record.displayName !== "string") return null;
    return {
      role,
      displayName: record.displayName,
      stkCode: typeof record.stkCode === "string" ? record.stkCode : undefined,
      stkName: typeof record.stkName === "string" ? record.stkName : undefined,
      supplierVkn:
        typeof record.supplierVkn === "string" ? record.supplierVkn : undefined,
      walletAddress:
        typeof record.walletAddress === "string"
          ? record.walletAddress
          : undefined,
    };
  } catch {
    return null;
  }
}

export function subscribeSession(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export function getSessionSnapshot(): UserSession {
  if (!isBrowser()) return null;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(SESSION_KEY);
  } catch {
    raw = null;
  }
  if (raw === sessionRaw) return sessionCache;
  sessionRaw = raw;
  sessionCache = parseSession(raw);
  return sessionCache;
}

export function getSessionServerSnapshot(): UserSession {
  return null;
}

export function setSession(session: UserSession): void {
  if (!isBrowser()) return;
  try {
    if (session) {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      window.sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // sessionStorage kullanılamıyorsa oturum kalıcı olmaz
  }
  for (const listener of sessionListeners) listener();
}