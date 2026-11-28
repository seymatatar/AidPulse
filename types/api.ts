// types/api.ts
import type { PoolCategory } from "@/types";

export interface ApiError {
  ok: false;
  error: string;
}

export type ReceiptDecision = "APPROVED" | "REJECTED";

export type PaymentStatus = "paid" | "failed" | "skipped" | "not_applicable";

export interface ReceiptItem {
  name: string;
  priceTry: number;
  isAllowed: boolean;
  reason: string;
}

export interface MarketSource {
  title: string;
  url: string;
}

export interface MarketCheck {
  query: string;
  productName: string;
  /** Arama sonuçlarından çıkarılan yaklaşık referans fiyat (TL) */
  referencePriceTry: number | null;
  summaryTr: string;
  sources: MarketSource[];
}

export interface AuditReceiptRequest {
  imageBase64: string;
  mimeType: string;
  supplierName: string;
  /** Kayıtlı tedarikçinin 10 haneli VKN'si (fişteki VKN ile sunucuda karşılaştırılır) */
  supplierVkn: string;
  supplierPublicKey: string;
  category: PoolCategory;
}

export interface AuditReceiptResponse {
  ok: true;
  decision: ReceiptDecision;
  isReceipt: boolean;
  merchantName: string;
  /** Fişten okunan 10 haneli VKN (yalnızca rakamlar); okunamadıysa null */
  receiptVkn: string | null;
  /** supplierVkn gönderilmediyse null; aksi halde fiş VKN'si eşleşti mi */
  vknMatches: boolean | null;
  items: ReceiptItem[];
  totalTry: number;
  hasProhibitedItem: boolean;
  priceAnomalyWarning: string | null;
  rejectionReasons: string[];
  /** Ekranda gösterilecek karar özeti (piyasa referansı dahil) */
  summaryTr: string;
  /** Sesli bildirim için okunacak çok kısa (1 cümle) metin */
  voiceSummaryTr: string;
  marketCheck: MarketCheck | null;
  paymentStatus: PaymentStatus;
  paidAmountSol: number;
  txSignature: string | null;
  explorerUrl: string | null;
  paymentError: string | null;
  blockedAmountTry: number;
  receiptHash: string;
  auditLogId: string;
  dbSaved: boolean;
}

export type DeliveryMode = "field" | "cargo";

export interface DeliveryImage {
  base64: string;
  mimeType: string;
}

export interface VerifyDeliveryRequest {
  /** 1-3 arası fotoğraf */
  images: DeliveryImage[];
  /** Onaylanan fişteki ürün adları */
  expectedItems: string[];
  deliveryMode: DeliveryMode;
  trackingNumber?: string;
  gpsLabel?: string;
  supplierName: string | null;
  supplierPublicKey: string | null;
  auditLogId: string | null;
}

export interface VerifyDeliveryResponse {
  ok: true;
  /** Teslimat doğrulandı mı (fotoğraflarda yardım malzemesi var ve fişle tutarlı) */
  verified: boolean;
  matchesReceipt: boolean;
  /** Uyuşmazlık varsa kısa neden, yoksa null */
  mismatchReason: string | null;
  detectedItems: string[];
  summaryTr: string;
  /** Sesli bildirim için çok kısa (1 cümle) metin */
  voiceSummaryTr: string;
  dbSaved: boolean;
}