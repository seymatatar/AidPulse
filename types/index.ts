// types/index.ts
// AidPulse AI - Tüm uygulamanın ortak TypeScript tipleri

export type ISODateString = string;
export type SolanaAddress = string;
export type TxSignature = string;

/* -------------------------------------------------------------------------- */
/*  Kategoriler                                                               */
/* -------------------------------------------------------------------------- */

export type PoolCategory = "water_food" | "shelter" | "clothing" | "medical";

export const POOL_CATEGORY_LABELS: Record<PoolCategory, string> = {
  water_food: "Su & Gıda",
  shelter: "Barınma",
  clothing: "Giyim",
  medical: "Tıbbi Malzeme",
};

/* -------------------------------------------------------------------------- */
/*  Afet bölgesi ve Doğrulanmış Dağıtım Noktası (Hub)                         */
/* -------------------------------------------------------------------------- */

export type DisasterSeverity = "low" | "moderate" | "high" | "critical";

export interface DisasterZone {
  id: string;
  name: string;
  province: string;
  district?: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  severity: DisasterSeverity;
  isActive: boolean;
  declaredAt: ISODateString;
}

export interface VerifiedHub {
  id: string;
  zoneId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  qrPayload: string;
  verifiedBy: string;
  verifiedAt: ISODateString;
  isActive: boolean;
}

/* -------------------------------------------------------------------------- */
/*  Tedarikçi                                                                 */
/* -------------------------------------------------------------------------- */

export interface Supplier {
  id: string;
  businessName: string;
  /** Vergi Kimlik Numarası (10 hane) */
  vkn: string;
  sector: PoolCategory;
  city: string;
  district: string;
  zoneId?: string;
  /** Otomatik üretilen Devnet cüzdanının public key'i */
  walletAddress: SolanaAddress;
  /** Ödeme QR kodunun içeriği */
  qrPayload: string;
  isVerified: boolean;
  createdAt: ISODateString;
}

/* -------------------------------------------------------------------------- */
/*  Tek bağış havuzu: lotlar, dağıtım dilimleri, bildirimler                  */
/* -------------------------------------------------------------------------- */

export type PoolLotStatus = "active" | "drained";

export interface PoolLot {
  id: string;
  donorWallet: string;
  donorLabel: string;
  initialSol: number;
  remainingSol: number;
  createdAt: ISODateString;
  status: PoolLotStatus;
  /** Canlı (zincirdeki) bağışlarda bağış işleminin imzası */
  txSignature?: TxSignature;
}

export type AllocationReason =
  | "aging_priority"
  | "dust_sweep"
  | "balance_priority";

export interface AllocationSlice {
  lotId: string;
  donorWallet: string;
  donorLabel: string;
  amountSol: number;
  reason: AllocationReason;
  drainedCompletely: boolean;
}

export interface DonorNotification {
  id: string;
  createdAt: ISODateString;
  donorWallet: string;
  amountSol: number;
  amountTry: number;
  supplierName: string;
  category: PoolCategory;
  receiptMerchant: string;
  txSignature: TxSignature;
  receiptHash: string;
  allocationReason: AllocationReason;
}

/** Onaylanıp ödemesi yapılan fiş (herkese açık şeffaflık defteri) */
export interface PaymentRecord {
  id: string;
  createdAt: ISODateString;
  supplierId: string;
  supplierName: string;
  supplierVkn: string;
  supplierWallet: SolanaAddress;
  supplierCity: string;
  supplierDistrict: string;
  category: PoolCategory;
  amountSol: number;
  amountTry: number;
  receiptMerchant: string;
  txSignature: TxSignature;
  receiptHash: string;
  slices: AllocationSlice[];
}

/** Ana ekrandaki canlı sayaçlar */
export interface AuditStats {
  /** Onaylanıp ödemesi yapılan fiş sayısı */
  deliveries: number;
  /** AI tarafından engellenen şüpheli işlem sayısı */
  blocked: number;
  blockedTry: number;
  paidSol: number;
}

/* -------------------------------------------------------------------------- */
/*  Rol oturumu                                                               */
/* -------------------------------------------------------------------------- */

export type UserRole = "donor" | "volunteer" | "supplier";

export interface ActiveUserSession {
  role: UserRole;
  displayName: string;
  stkCode?: string;
  stkName?: string;
  supplierVkn?: string;
  walletAddress?: string;
}

export type UserSession = ActiveUserSession | null;

/* -------------------------------------------------------------------------- */
/*  Eski (ileride kullanılacak) tipler                                        */
/* -------------------------------------------------------------------------- */

export interface Donation {
  id: string;
  donorWallet: SolanaAddress;
  amountSol: number;
  txSignature: TxSignature;
  createdAt: ISODateString;
}

export type AIAuditVerdict = "approved" | "rejected" | "needs_review";

export interface AIPriceCheck {
  itemName: string;
  quantity: number;
  paidUnitPriceTRY: number;
  marketUnitPriceTRY: number;
  deviationPct: number;
  sourceUrl?: string;
}

export interface AIAuditResult {
  verdict: AIAuditVerdict;
  confidence: number;
  vknMatches: boolean;
  categoryMatches: boolean;
  priceChecks: AIPriceCheck[];
  receiptTotalTRY: number;
  totalDeviationPct: number;
  reasons: string[];
  checkedAt: ISODateString;
}

export type ClaimStatus =
  | "pending_audit"
  | "rejected"
  | "paid"
  | "delivered"
  | "flagged"
  | "finalized";

export interface ClaimItem {
  name: string;
  quantity: number;
  unitPriceTRY: number;
}

export interface DeliveryProof {
  hubId: string;
  hubQrPayload: string;
  photoUrl: string;
  capturedAt: ISODateString;
  lat?: number;
  lng?: number;
  syncedFromOffline: boolean;
}

export interface ClaimFlag {
  id: string;
  claimId: string;
  flaggedBy: string;
  reason: string;
  createdAt: ISODateString;
}

export interface Claim {
  id: string;
  category: PoolCategory;
  supplierId: string;
  supplierWallet: SolanaAddress;
  volunteerId?: string;
  items: ClaimItem[];
  totalTRY: number;
  amountLamports: number;
  receiptImageUrl: string;
  basketImageUrl: string;
  receiptHash: string;
  aiAudit?: AIAuditResult;
  status: ClaimStatus;
  paymentTxSignature?: TxSignature;
  memoTxSignature?: TxSignature;
  delivery?: DeliveryProof;
  challengeWindowEndsAt?: ISODateString;
  flags: ClaimFlag[];
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type OfflineQueueStatus = "queued" | "syncing" | "failed" | "synced";

export interface OfflineQueuedDelivery {
  id: string;
  claimId: string;
  hubId: string;
  hubQrPayload: string;
  photoBlob: Blob;
  photoMimeType: string;
  capturedAt: ISODateString;
  lat?: number;
  lng?: number;
  status: OfflineQueueStatus;
  attempts: number;
  lastError?: string;
  createdAt: ISODateString;
}