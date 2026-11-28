// components/views/VolunteerView.tsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Circle,
  ExternalLink,
  Loader2,
  Lock,
  MapPin,
  PackageCheck,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Truck,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from "lucide-react";
import ImagePicker from "@/components/ImagePicker";
import { useAppState } from "@/components/AppStateProvider";
import { ALLOCATION_REASON_LABELS, CATEGORY_META } from "@/lib/constants";
import { formatSol, shortAddress } from "@/lib/format";
import { prepareImage } from "@/lib/imageUtils";
import type { PaymentRecord } from "@/types";
import type {
  ApiError,
  AuditReceiptResponse,
  DeliveryMode,
  VerifyDeliveryResponse,
} from "@/types/api";

/* -------------------------------------------------------------------------- */
/*  Yardımcılar                                                               */
/* -------------------------------------------------------------------------- */

type StepStatus = "pending" | "active" | "done" | "skipped" | "failed";
type SpeechState = "idle" | "loading" | "playing";
type GpsSource = "device" | "fallback";

interface PhotoEntry {
  id: string;
  file: File;
  url: string;
}

const MAX_PHOTOS = 3;
const FALLBACK_GPS_LABEL = "Hatay, Defne Hub (36.202°K, 36.157°D)";
const FROZEN_CLASS = "pointer-events-none opacity-50";

const PIPELINE_TITLES: string[] = [
  "Gemini Vision fişi okuyor",
  "Firecrawl fiyat/kapsam denetliyor",
  "Solana Devnet hazine ödemesi tetikleniyor",
];

function money(value: number): string {
  return value.toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatCoords(lat: number, lng: number): string {
  const latLabel = `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? "K" : "G"}`;
  const lngLabel = `${Math.abs(lng).toFixed(3)}°${lng >= 0 ? "D" : "B"}`;
  return `${latLabel}, ${lngLabel}`;
}

function newPhotoId(): string {
  return `ph-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function StepRow({
  status,
  title,
  detail,
}: {
  status: StepStatus;
  title: string;
  detail: string;
}) {
  let icon: React.ReactNode;
  if (status === "active") {
    icon = <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />;
  } else if (status === "done") {
    icon = <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
  } else if (status === "failed") {
    icon = <XCircle className="h-4 w-4 text-rose-400" />;
  } else if (status === "skipped") {
    icon = <Circle className="h-4 w-4 text-zinc-600" />;
  } else {
    icon = <Circle className="h-4 w-4 text-zinc-700" />;
  }

  return (
    <li
      className={`flex items-start gap-3 rounded-lg border p-3 transition-colors ${
        status === "active"
          ? "border-emerald-500/50 bg-emerald-500/5"
          : "border-zinc-800 bg-zinc-950/60"
      }`}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div>
        <p
          className={`text-sm font-medium ${
            status === "pending" ? "text-zinc-500" : "text-zinc-100"
          }`}
        >
          {title}
        </p>
        <p className="text-xs text-zinc-500">{detail}</p>
      </div>
    </li>
  );
}

function FlowArrow({ delay }: { delay: string }) {
  return (
    <span
      aria-hidden="true"
      className="animate-pulse font-mono text-emerald-400"
      style={{ animationDelay: delay }}
    >
      ──▶
    </span>
  );
}

/** 1-3 fotoğraf seçici (küçük resim önizlemeli) */
function PhotoPicker({
  inputId,
  photos,
  disabled,
  onAdd,
  onRemove,
}: {
  inputId: string;
  photos: PhotoEntry[];
  disabled: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
}) {
  const full = photos.length >= MAX_PHOTOS;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {photos.map((photo) => (
          <div
            key={photo.id}
            className="relative h-20 w-20 overflow-hidden rounded-lg border border-zinc-700 bg-zinc-950"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.url}
              alt="Teslimat fotoğrafı"
              className="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={() => onRemove(photo.id)}
              disabled={disabled}
              aria-label="Fotoğrafı kaldır"
              className="absolute right-1 top-1 rounded-full bg-zinc-950/80 p-0.5 text-zinc-200 hover:bg-rose-500 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}

        {!full && (
          <label
            htmlFor={inputId}
            className={`flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-zinc-600 bg-zinc-950/60 text-[11px] text-zinc-400 hover:border-emerald-500/60 ${
              disabled ? "pointer-events-none opacity-50" : ""
            }`}
          >
            <Camera className="h-5 w-5 text-emerald-400" />
            Fotoğraf ekle
          </label>
        )}
        <input
          id={inputId}
          type="file"
          accept="image/*"
          multiple
          disabled={disabled || full}
          className="sr-only"
          onChange={(event) => {
            const input = event.currentTarget;
            const files = Array.from(input.files ?? []);
            input.value = "";
            onAdd(files);
          }}
        />
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        {photos.length}/{MAX_PHOTOS} fotoğraf (en az 1, en fazla 3)
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Bileşen                                                                   */
/* -------------------------------------------------------------------------- */

export default function VolunteerView() {
  const {
    session,
    suppliers,
    recordApprovedPayment,
    recordRejectedAudit,
    refreshVaultBalance,
    refreshSupplierBalances,
  } = useAppState();

  // Tedarikçi seçimi
  const [selectedId, setSelectedId] = useState("");
  const [vknQuery, setVknQuery] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [districtFilter, setDistrictFilter] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  // Fiş denetimi
  const [running, setRunning] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [auditResult, setAuditResult] = useState<AuditReceiptResponse | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [lastPayment, setLastPayment] = useState<PaymentRecord | null>(null);

  // Kilitli teslimat kanıtı
  const [deliveryTab, setDeliveryTab] = useState<DeliveryMode>("field");
  const [fieldPhotos, setFieldPhotos] = useState<PhotoEntry[]>([]);
  const [cargoPhotos, setCargoPhotos] = useState<PhotoEntry[]>([]);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [gpsLabel, setGpsLabel] = useState("");
  const [gpsSource, setGpsSource] = useState<GpsSource | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [deliveryRunning, setDeliveryRunning] = useState(false);
  const [deliveryResult, setDeliveryResult] =
    useState<VerifyDeliveryResponse | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);

  // Teslimat uyuşmazlığı: STK yaptırımı / gönüllü hesabı dondurma
  const [deliveryDisputed, setDeliveryDisputed] = useState(false);
  const [disputeAt, setDisputeAt] = useState<string | null>(null);

  // Sesli bildirim
  const [speech, setSpeech] = useState<SpeechState>("idle");
  const [speechHint, setSpeechHint] = useState<string | null>(null);

  const stepTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<{ text: string; url: string } | null>(null);
  const photoUrlsRef = useRef<string[]>([]);

  const clearStepTimers = useCallback(() => {
    for (const timer of stepTimersRef.current) clearTimeout(timer);
    stepTimersRef.current = [];
  }, []);

  /* ---------------------------- Sesli bildirim ---------------------------- */

  const stopSpeech = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeech("idle");
  }, []);

  const speak = useCallback(
    async (text: string) => {
      if (typeof window === "undefined" || !text) return;
      stopSpeech();
      setSpeechHint(null);
      setSpeech("loading");

      try {
        let url: string | null = null;
        const cached = audioCacheRef.current;

        if (cached && cached.text === text) {
          url = cached.url;
        } else {
          const response = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text }),
          });
          const contentType = response.headers.get("content-type") ?? "";
          if (response.status === 200 && contentType.includes("audio")) {
            const blob = await response.blob();
            url = URL.createObjectURL(blob);
            if (cached) URL.revokeObjectURL(cached.url);
            audioCacheRef.current = { text, url };
          }
        }

        if (url) {
          const audio = new Audio(url);
          audioRef.current = audio;
          audio.onended = () => setSpeech("idle");
          audio.onerror = () => setSpeech("idle");
          try {
            await audio.play();
            setSpeech("playing");
          } catch {
            setSpeech("idle");
            setSpeechHint(
              "Tarayıcı otomatik oynatmayı engelledi. “Sesli Dinle” düğmesine basın.",
            );
          }
          return;
        }
      } catch {
        // Ağ hatası: tarayıcı sesine düşülür
      }

      // Yedek: tarayıcının kendi Türkçe konuşma sentezi
      if ("speechSynthesis" in window) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "tr-TR";
        utterance.onend = () => setSpeech("idle");
        utterance.onerror = () => setSpeech("idle");
        window.speechSynthesis.speak(utterance);
        setSpeech("playing");
      } else {
        setSpeech("idle");
      }
    },
    [stopSpeech],
  );

  // Panelden çıkarken zamanlayıcıları, sesi ve fotoğraf URL'lerini temizle
  useEffect(() => {
    return () => {
      for (const timer of stepTimersRef.current) clearTimeout(timer);
      if (audioRef.current) audioRef.current.pause();
      if (audioCacheRef.current) URL.revokeObjectURL(audioCacheRef.current.url);
      for (const url of photoUrlsRef.current) URL.revokeObjectURL(url);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  /* ------------------------------ Seçimler -------------------------------- */

  const selectedSupplier =
    suppliers.find((supplier) => supplier.id === selectedId) ?? null;

  const cities = Array.from(new Set(suppliers.map((s) => s.city))).sort((a, b) =>
    a.localeCompare(b, "tr"),
  );
  const districts = Array.from(
    new Set(
      suppliers
        .filter((s) => cityFilter === "" || s.city === cityFilter)
        .map((s) => s.district),
    ),
  ).sort((a, b) => a.localeCompare(b, "tr"));

  const filteredSuppliers = suppliers.filter(
    (s) =>
      (cityFilter === "" || s.city === cityFilter) &&
      (districtFilter === "" || s.district === districtFilter),
  );
  const listedSuppliers =
    selectedSupplier && !filteredSuppliers.some((s) => s.id === selectedSupplier.id)
      ? [selectedSupplier, ...filteredSuppliers]
      : filteredSuppliers;

  const trimmedQuery = vknQuery.trim();
  const queryIsNumeric = /^[\d\s.-]*$/.test(trimmedQuery);
  const queryDigits = trimmedQuery.replace(/\D/g, "");
  let vknHint: string | null = null;
  if (trimmedQuery.length > 0) {
    if (queryIsNumeric) {
      if (queryDigits.length < 10) {
        vknHint = `10 haneli VKN girin (${queryDigits.length}/10)`;
      } else if (!suppliers.some((s) => s.vkn === queryDigits)) {
        vknHint = "Bu VKN ile kayıtlı tedarikçi bulunamadı.";
      }
    } else {
      vknHint = "Yapıştırılan kod kayıtlı bir tedarikçiyle eşleşmedi.";
    }
  }

  const resetDeliveryOutcome = () => {
    setDeliveryResult(null);
    setDeliveryError(null);
  };

  const resetResults = () => {
    clearStepTimers();
    stopSpeech();
    setSpeechHint(null);
    setAuditResult(null);
    setAuditError(null);
    setLastPayment(null);
    setActiveStep(0);
    resetDeliveryOutcome();
  };

  const handleSelectSupplier = (id: string) => {
    // Uyuşmazlık sürerken tedarikçi/fiş değişikliğiyle yaptırım aşılamaz
    if (deliveryDisputed) return;
    setSelectedId(id);
    resetResults();
  };

  /** VKN yazılınca veya QR/ödeme kodu yapıştırılınca tedarikçiyi anında seçer */
  const handleVknQueryChange = (raw: string) => {
    if (deliveryDisputed) return;
    setVknQuery(raw);
    const trimmed = raw.trim();
    if (!trimmed) return;

    let found =
      suppliers.find(
        (s) =>
          s.qrPayload === trimmed ||
          s.walletAddress === trimmed ||
          trimmed.includes(s.walletAddress),
      ) ?? null;

    if (!found && /^[\d\s.-]+$/.test(trimmed)) {
      const digits = trimmed.replace(/\D/g, "");
      if (digits.length === 10) {
        found = suppliers.find((s) => s.vkn === digits) ?? null;
      }
    }

    if (found) {
      if (found.id !== selectedId) handleSelectSupplier(found.id);
      setCityFilter("");
      setDistrictFilter("");
      setVknQuery(found.vkn);
    }
  };

  const handleCityChange = (city: string) => {
    if (deliveryDisputed) return;
    setCityFilter(city);
    setDistrictFilter("");
  };

  /** QR okutma simülasyonu: listedeki bir sonraki tedarikçiyi seçer */
  const handleSimulateScan = () => {
    if (deliveryDisputed) return;
    const pool = listedSuppliers.length > 0 ? listedSuppliers : suppliers;
    if (pool.length === 0) return;
    const currentIndex = pool.findIndex((s) => s.id === selectedId);
    const next = pool[(currentIndex + 1) % pool.length];
    handleSelectSupplier(next.id);
    setVknQuery(next.vkn);
  };

  const handleReceiptChange = (file: File | null) => {
    if (deliveryDisputed) return;
    setReceiptFile(file);
    resetResults();
  };

  const canAudit =
    selectedSupplier !== null &&
    receiptFile !== null &&
    !running &&
    !deliveryDisputed;

  /* --------------------------- Fiş denetimi (AI) -------------------------- */

  async function handleAudit() {
    if (!selectedSupplier || !receiptFile || running || deliveryDisputed) return;

    resetResults();
    setRunning(true);
    stepTimersRef.current = [
      setTimeout(() => setActiveStep(1), 3500),
      setTimeout(() => setActiveStep(2), 6500),
    ];

    try {
      const image = await prepareImage(receiptFile);
      const response = await fetch("/api/audit-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: image.base64,
          mimeType: image.mimeType,
          supplierName: selectedSupplier.businessName,
          supplierVkn: selectedSupplier.vkn,
          supplierPublicKey: selectedSupplier.walletAddress,
          category: selectedSupplier.sector,
        }),
      });

      let data: AuditReceiptResponse | ApiError;
      try {
        data = (await response.json()) as AuditReceiptResponse | ApiError;
      } catch {
        throw new Error(`Sunucu yanıtı okunamadı (HTTP ${response.status}).`);
      }
      if (!data.ok) throw new Error(data.error);

      setAuditResult(data);

      if (data.decision === "REJECTED") {
        // Sayaç: engellenen şüpheli işlem (tüm pencerelere yayılır)
        recordRejectedAudit(data.blockedAmountTry);
      } else if (data.paymentStatus === "paid" && data.txSignature) {
        // Yaşlandırmalı dağıtım + bağışçı bildirimleri + PAYMENT_RECEIVED (yan sekmelere anlık)
        const payment = recordApprovedPayment({
          supplier: selectedSupplier,
          amountSol: data.paidAmountSol,
          receiptMerchant: data.merchantName,
          txSignature: data.txSignature,
          receiptHash: data.receiptHash,
        });
        setLastPayment(payment);
      }

      // Canlı bakiyeleri hemen güncelle
      void refreshVaultBalance();
      void refreshSupplierBalances();

      // Kısa sesli bildirim
      void speak(data.voiceSummaryTr);
    } catch (err) {
      setAuditError(
        err instanceof Error ? err.message : "Denetim sırasında bir hata oluştu.",
      );
    } finally {
      clearStepTimers();
      setRunning(false);
    }
  }

  /* ------------------------- Teslimat kanıtı (Adım 4) --------------------- */

  const approved = auditResult?.decision === "APPROVED";
  const activePhotos = deliveryTab === "field" ? fieldPhotos : cargoPhotos;
  const canVerifyDelivery =
    approved &&
    !deliveryRunning &&
    activePhotos.length > 0 &&
    (deliveryTab === "field" || trackingNumber.trim().length > 0);

  const addPhotos = (tab: DeliveryMode, files: File[]) => {
    const current = tab === "field" ? fieldPhotos : cargoPhotos;
    const room = Math.max(MAX_PHOTOS - current.length, 0);
    const accepted = files
      .filter((file) => file.type.startsWith("image/"))
      .slice(0, room);
    if (accepted.length === 0) return;

    const entries: PhotoEntry[] = accepted.map((file) => {
      const url = URL.createObjectURL(file);
      photoUrlsRef.current.push(url);
      return { id: newPhotoId(), file, url };
    });

    if (tab === "field") {
      setFieldPhotos((prev) => [...prev, ...entries]);
    } else {
      setCargoPhotos((prev) => [...prev, ...entries]);
    }
    resetDeliveryOutcome();
  };

  const removePhoto = (tab: DeliveryMode, id: string) => {
    const list = tab === "field" ? fieldPhotos : cargoPhotos;
    const entry = list.find((photo) => photo.id === id);
    if (entry) {
      URL.revokeObjectURL(entry.url);
      photoUrlsRef.current = photoUrlsRef.current.filter((u) => u !== entry.url);
    }
    if (tab === "field") {
      setFieldPhotos((prev) => prev.filter((photo) => photo.id !== id));
    } else {
      setCargoPhotos((prev) => prev.filter((photo) => photo.id !== id));
    }
    resetDeliveryOutcome();
  };

  const handleTabChange = (tab: DeliveryMode) => {
    setDeliveryTab(tab);
    resetDeliveryOutcome();
  };

  const applyFallbackGps = () => {
    setGpsLabel(FALLBACK_GPS_LABEL);
    setGpsSource("fallback");
    setGpsLoading(false);
  };

  const handleGpsVerify = () => {
    if (gpsLoading) return;
    setGpsLoading(true);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      applyFallbackGps();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsLabel(
          formatCoords(position.coords.latitude, position.coords.longitude),
        );
        setGpsSource("device");
        setGpsLoading(false);
      },
      () => {
        // İzin verilmedi / konum alınamadı: demo Hub konumu
        applyFallbackGps();
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  };

  async function handleVerifyDelivery() {
    if (!auditResult || !approved || deliveryRunning) return;
    if (activePhotos.length === 0) return;
    if (deliveryTab === "cargo" && trackingNumber.trim().length === 0) return;

    setDeliveryRunning(true);
    setDeliveryError(null);
    setDeliveryResult(null);

    try {
      const prepared = await Promise.all(
        activePhotos.map((photo) => prepareImage(photo.file)),
      );
      const expectedItems = auditResult.items
        .filter((item) => item.isAllowed)
        .map((item) => item.name);

      const response = await fetch("/api/verify-delivery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          images: prepared.map((image) => ({
            base64: image.base64,
            mimeType: image.mimeType,
          })),
          expectedItems,
          deliveryMode: deliveryTab,
          trackingNumber:
            deliveryTab === "cargo" ? trackingNumber.trim() : undefined,
          gpsLabel:
            deliveryTab === "field" && gpsLabel ? gpsLabel : undefined,
          supplierName: selectedSupplier?.businessName ?? null,
          supplierPublicKey: selectedSupplier?.walletAddress ?? null,
          auditLogId: auditResult.auditLogId,
        }),
      });

      let data: VerifyDeliveryResponse | ApiError;
      try {
        data = (await response.json()) as VerifyDeliveryResponse | ApiError;
      } catch {
        throw new Error(`Sunucu yanıtı okunamadı (HTTP ${response.status}).`);
      }
      if (!data.ok) throw new Error(data.error);
      setDeliveryResult(data);

      // Uyuşmazlık: yaptırım başlar; doğrulama: yaptırım otomatik kalkar
      const disputed = !data.verified || !data.matchesReceipt;
      if (disputed) {
        if (!deliveryDisputed) setDisputeAt(new Date().toISOString());
        setDeliveryDisputed(true);
      } else {
        setDeliveryDisputed(false);
        setDisputeAt(null);
      }

      void speak(data.voiceSummaryTr);
    } catch (err) {
      setDeliveryError(
        err instanceof Error
          ? err.message
          : "Teslimat doğrulanırken bir hata oluştu.",
      );
    } finally {
      setDeliveryRunning(false);
    }
  }

  /* ------------------------------ Adım durumları -------------------------- */

  function getStepStatus(index: number): StepStatus {
    if (running) {
      if (index < activeStep) return "done";
      return index === activeStep ? "active" : "pending";
    }
    if (!auditResult) return "pending";
    if (index === 0) return "done";
    if (index === 1) return auditResult.marketCheck ? "done" : "skipped";
    if (auditResult.paymentStatus === "paid") return "done";
    if (auditResult.paymentStatus === "failed") return "failed";
    return "skipped";
  }

  function getStepDetail(index: number): string {
    if (running) {
      return [
        "Fiş kalemleri, VKN, toplam ve yasaklı ürünler çıkarılıyor",
        "Piyasa fiyatı ve kapsam kontrol ediliyor",
        "Kasadan tedarikçi cüzdanına transfer hazırlanıyor",
      ][index];
    }
    if (!auditResult) return "";
    if (index === 0) return `${auditResult.items.length} kalem okundu`;
    if (index === 1) {
      return auditResult.marketCheck
        ? "Piyasa referansı özete eklendi"
        : "Atlandı (anahtar yok, zaman aşımı veya ret)";
    }
    if (auditResult.paymentStatus === "paid") return "Ödeme zincirde onaylandı";
    if (auditResult.paymentStatus === "failed") return "Ödeme gönderilemedi";
    if (auditResult.decision === "REJECTED") {
      return "Fiş reddedildi: 0 SOL transfer edildi";
    }
    return "Ödeme yapılmadı";
  }

  const showPipeline = running || auditResult !== null;
  const showTransferFlow =
    approved &&
    auditResult !== null &&
    auditResult.paymentStatus === "paid" &&
    auditResult.txSignature !== null;

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Saha Gönüllüsü Paneli
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400 sm:text-base">
            Kasada fiş okutun, AI denetimine gönderin ve sahada teslimatı
            kanıtlayın.
          </p>
        </div>
        <span className="inline-flex flex-col items-end gap-0.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-sm font-semibold text-emerald-300">
          <span className="inline-flex items-center gap-1.5">
            <BadgeCheck className="h-4 w-4" />
            STK Akreditasyon Rozeti
          </span>
          <span className="font-mono text-[11px] font-normal text-emerald-200/80">
            {session?.stkName ?? "Doğrulanmış Gönüllü"}
            {session?.stkCode ? ` · ${session.stkCode}` : ""}
          </span>
        </span>
      </section>

      {/* 1. Tedarikçi seçimi (uyuşmazlık sürerken değiştirilemez) */}
      <section
        
        className={`rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6 ${
          deliveryDisputed ? FROZEN_CLASS : ""
        }`}
      >
        <h2 className="text-lg font-semibold">1. Tedarikçiyi seç</h2>

        {suppliers.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-zinc-700 bg-zinc-950/60 p-6 text-center text-sm text-zinc-400">
            Henüz kayıtlı tedarikçi yok. Bir tedarikçi, giriş ekranından
            &quot;Yeni İşletme Kaydı&quot; ile kayıt olduğunda burada görünür.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {/* VKN ile Ara / QR Yapıştır */}
            <div>
              <label
                htmlFor="vkn-search"
                className="mb-1 block text-xs font-medium text-zinc-400"
              >
                10 haneli VKN ile Ara / QR Yapıştır
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="vkn-search"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={vknQuery}
                  disabled={running || deliveryDisputed}
                  onChange={(event) => handleVknQueryChange(event.target.value)}
                  placeholder="Örn. 4829103756 veya aidpulse:pay:…"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 py-2.5 pl-9 pr-3 font-mono text-sm outline-hidden focus:border-emerald-500 disabled:opacity-60"
                />
              </div>
              {vknHint && <p className="mt-1 text-xs text-amber-300">{vknHint}</p>}
            </div>

            {/* Şehir / İlçe filtresi */}
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={cityFilter}
                onChange={(event) => handleCityChange(event.target.value)}
                aria-label="Şehir filtresi"
                disabled={running || deliveryDisputed}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm outline-hidden focus:border-emerald-500 disabled:opacity-60"
              >
                <option value="">Tüm şehirler</option>
                {cities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
              <select
                value={districtFilter}
                onChange={(event) => {
                  if (!deliveryDisputed) setDistrictFilter(event.target.value);
                }}
                aria-label="İlçe filtresi"
                disabled={running || deliveryDisputed}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm outline-hidden focus:border-emerald-500 disabled:opacity-60"
              >
                <option value="">Tüm ilçeler</option>
                {districts.map((district) => (
                  <option key={district} value={district}>
                    {district}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <select
                value={selectedId}
                onChange={(event) => {
                  if (deliveryDisputed) return;
                  handleSelectSupplier(event.target.value);
                  const picked = suppliers.find((s) => s.id === event.target.value);
                  setVknQuery(picked ? picked.vkn : "");
                }}
                aria-label="Kayıtlı tedarikçi"
                disabled={running || deliveryDisputed}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 outline-hidden focus:border-emerald-500 disabled:opacity-60"
              >
                <option value="">
                  {listedSuppliers.length === 0
                    ? "Bu filtreyle tedarikçi bulunamadı"
                    : "Kayıtlı tedarikçilerden seçin…"}
                </option>
                {listedSuppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.businessName} · {supplier.district}, {supplier.city} ·{" "}
                    {CATEGORY_META[supplier.sector].label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleSimulateScan}
                disabled={running || deliveryDisputed}
                className="flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm font-medium hover:border-emerald-500/60 disabled:opacity-60"
              >
                <ScanLine className="h-4 w-4 text-emerald-400" />
                QR Okut (Simülasyon)
              </button>
            </div>

            {selectedSupplier && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">
                <p className="font-semibold">{selectedSupplier.businessName}</p>
                <p className="mt-0.5 text-xs text-zinc-400">
                  VKN {selectedSupplier.vkn} · {selectedSupplier.district},{" "}
                  {selectedSupplier.city} ·{" "}
                  {CATEGORY_META[selectedSupplier.sector].label} · Cüzdan{" "}
                  <span className="font-mono">
                    {shortAddress(selectedSupplier.walletAddress, 6)}
                  </span>
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2-3. Kasa fişi + AI denetim (uyuşmazlık sürerken kilitli) */}
      <div className="space-y-3">
        {deliveryDisputed && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-100"
          >
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <p>Önceki teslimat uyuşmazlığı giderilmeden yeni fiş onaylanamaz</p>
          </div>
        )}

        <section
          
          className={`rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6 ${
            deliveryDisputed ? FROZEN_CLASS : ""
          }`}
        >
          <ImagePicker
            id="receipt-upload"
            title="2. Kasa Fişi Yükle / Kamera ile Çek"
            description="Fişin tamamının (işletme VKN'si dahil) net göründüğü bir fotoğraf yükleyin."
            onFileChange={handleReceiptChange}
          />

          <div className="mt-6 border-t border-zinc-800 pt-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              3. AI Denetim & Otomatik Ödeme
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              Gemini Vision fişi okur, fişteki VKN kayıtlı tedarikçiyle
              karşılaştırılır, kurallar ve piyasa fiyatı kontrol edilir;
              onaylanırsa kasadan tedarikçiye Devnet SOL otomatik gönderilir ve
              tutar havuz lotlarından düşülür.
            </p>

            <button
              type="button"
              onClick={handleAudit}
              disabled={!canAudit}
              className="mt-4 flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 py-3 font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              {running ? "Denetleniyor…" : "AI Denetime Gönder"}
            </button>

            {!canAudit && !running && !auditResult && !deliveryDisputed && (
              <p className="mt-2 text-xs text-zinc-500">
                Göndermek için bir tedarikçi seçin ve kasa fişi fotoğrafı ekleyin.
              </p>
            )}

            {/* Canlı adım adım animasyon */}
            {showPipeline && (
              <ol className="mt-5 space-y-2">
                {PIPELINE_TITLES.map((title, index) => (
                  <StepRow
                    key={title}
                    status={getStepStatus(index)}
                    title={title}
                    detail={getStepDetail(index)}
                  />
                ))}
              </ol>
            )}

            {auditError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{auditError}</p>
              </div>
            )}

            {/* Sonuç kartı */}
            {auditResult && (
              <div className="mt-6 space-y-4">
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                    approved
                      ? "border-emerald-500/50 bg-emerald-500/10"
                      : "border-rose-500/50 bg-rose-500/10"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {approved ? (
                      <ShieldCheck className="h-8 w-8 text-emerald-400" />
                    ) : (
                      <ShieldX className="h-8 w-8 text-rose-400" />
                    )}
                    <div>
                      <span
                        className={`inline-block rounded-md px-2.5 py-0.5 text-sm font-bold tracking-wider ${
                          approved
                            ? "bg-emerald-500 text-zinc-950"
                            : "bg-rose-500 text-zinc-950"
                        }`}
                      >
                        {approved ? "ONAY" : "RED"}
                      </span>
                      <p className="mt-1 text-sm text-zinc-200">
                        {auditResult.merchantName} ·{" "}
                        <strong className="tabular-nums">
                          {money(auditResult.totalTry)} TL
                        </strong>
                      </p>
                      {auditResult.vknMatches !== null && (
                        <p
                          className={`mt-0.5 text-xs ${
                            auditResult.vknMatches
                              ? "text-emerald-300"
                              : "text-rose-300"
                          }`}
                        >
                          Fiş VKN: {auditResult.receiptVkn ?? "okunamadı"} ·{" "}
                          {auditResult.vknMatches
                            ? "kayıtlı tedarikçiyle eşleşti ✓"
                            : "eşleşmedi ✗"}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {speech === "playing" ? (
                      <button
                        type="button"
                        onClick={stopSpeech}
                        className="flex items-center gap-2 rounded-lg border border-zinc-600 bg-zinc-900 px-3 py-2 text-sm font-medium hover:border-zinc-500"
                      >
                        <VolumeX className="h-4 w-4" />
                        Durdur
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void speak(auditResult.voiceSummaryTr)}
                        disabled={speech === "loading"}
                        className="flex items-center gap-2 rounded-lg border border-zinc-600 bg-zinc-900 px-3 py-2 text-sm font-medium hover:border-emerald-500/60 disabled:opacity-60"
                      >
                        {speech === "loading" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Volume2 className="h-4 w-4 text-emerald-400" />
                        )}
                        {speech === "loading" ? "Ses hazırlanıyor…" : "Sesli Dinle"}
                      </button>
                    )}
                  </div>
                </div>

                {speechHint && <p className="text-xs text-amber-300">{speechHint}</p>}

                <p className="text-sm leading-relaxed text-zinc-200">
                  {auditResult.summaryTr}
                </p>

                {/* Fişten okunan kalemler */}
                {auditResult.items.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold">Fişten okunan kalemler</h3>
                    <ul className="mt-2 space-y-2">
                      {auditResult.items.map((item, index) => (
                        <li
                          key={`${item.name}-${index}`}
                          className="flex items-start justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3"
                        >
                          <div className="flex items-start gap-2">
                            {item.isAllowed ? (
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                            ) : (
                              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                            )}
                            <div>
                              <p className="text-sm font-medium">{item.name}</p>
                              {item.reason && (
                                <p className="text-xs text-zinc-500">{item.reason}</p>
                              )}
                            </div>
                          </div>
                          <span className="whitespace-nowrap text-sm tabular-nums text-zinc-300">
                            {money(item.priceTry)} TL
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* (a) Blockchain Transfer Akış Animasyonu */}
                {showTransferFlow && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                      Blockchain Transfer Akışı
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm sm:flex-nowrap">
                      <span className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-semibold">
                        AidPulse Havuz
                      </span>
                      <FlowArrow delay="0s" />
                      <span className="relative rounded-lg border border-emerald-500/60 bg-emerald-500/15 px-3 py-2 font-semibold tabular-nums text-emerald-200">
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 animate-ping rounded-lg bg-emerald-400/15"
                        />
                        <span className="relative">
                          ✓ {formatSol(auditResult.paidAmountSol)} SOL · Devnet
                        </span>
                      </span>
                      <FlowArrow delay="0.6s" />
                      <span className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-center font-semibold">
                        İşletme
                        {selectedSupplier && (
                          <span className="block text-[11px] font-normal text-zinc-400">
                            {selectedSupplier.businessName}
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                )}

                {/* Ödeme kutusu */}
                {auditResult.paymentStatus === "paid" &&
                  auditResult.txSignature &&
                  auditResult.explorerUrl && (
                    <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm">
                      <p className="font-semibold text-emerald-200">
                        {formatSol(auditResult.paidAmountSol)} SOL tedarikçiye
                        gönderildi
                      </p>
                      <a
                        href={auditResult.explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1 break-all font-mono text-xs text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
                      >
                        {shortAddress(auditResult.txSignature, 8)}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        Solana Explorer&apos;da görüntüle
                      </a>
                    </div>
                  )}

                {/* (b) Yaşlandırma Algoritması Dökümü */}
                {lastPayment && lastPayment.slices.length > 0 && (
                  <div className="rounded-lg border border-zinc-700 bg-zinc-950/60 p-4">
                    <h3 className="text-sm font-semibold">
                      Yaşlandırma Algoritması Dökümü
                    </h3>
                    <p className="mt-1 text-xs text-zinc-500">
                      Bu ödeme havuzdaki hangi bağış lotlarından çekildi?
                    </p>
                    <ul className="mt-3 space-y-3">
                      {lastPayment.slices.map((slice) => {
                        const share =
                          lastPayment.amountSol > 0
                            ? Math.min(slice.amountSol / lastPayment.amountSol, 1)
                            : 0;
                        return (
                          <li key={slice.lotId} className="text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>
                                {slice.donorLabel}
                                {slice.drainedCompletely && (
                                  <span className="ml-2 rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-400">
                                    Lot sıfırlandı
                                  </span>
                                )}
                              </span>
                              <span className="tabular-nums text-emerald-300">
                                {formatSol(slice.amountSol)} SOL ·{" "}
                                {(share * 100).toFixed(0)}%
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                              <div
                                className="h-full rounded-full bg-emerald-400"
                                style={{ width: `${(share * 100).toFixed(1)}%` }}
                              />
                            </div>
                            <p className="mt-1 text-xs text-zinc-500">
                              {ALLOCATION_REASON_LABELS[slice.reason]}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="mt-3 text-xs text-zinc-500">
                      Tedarikçi ve bağışçılar bu ödemeyi kendi portallarında anında
                      duyuru olarak görür.
                    </p>
                  </div>
                )}

                {auditResult.decision === "APPROVED" &&
                  auditResult.paymentStatus !== "paid" && (
                    <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <p>
                        Fiş onaylandı ancak ödeme yapılamadı.{" "}
                        {auditResult.paymentError ?? ""}
                      </p>
                    </div>
                  )}

                {auditResult.decision === "REJECTED" && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-100">
                    <p className="font-semibold">
                      0 SOL transfer edildi
                      {auditResult.blockedAmountTry > 0
                        ? ` · Engellenen tutar: ${money(auditResult.blockedAmountTry)} TL`
                        : ""}
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-rose-200/90">
                      {auditResult.rejectionReasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <p className="text-xs text-zinc-600">
                  Fiş özeti (SHA-256): {auditResult.receiptHash.slice(0, 16)}… ·
                  Kayıt:{" "}
                  {auditResult.dbSaved
                    ? "Supabase'e yazıldı"
                    : "Supabase'e yazılmadı (yapılandırma/tablo yok)"}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 4. Kilitli Teslimat Kanıtı */}
      <div className="space-y-3">
        {!approved && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100"
          >
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <strong>Kilitli:</strong> Teslimat kanıtı yüklemek için önce 3.
              adımda fişin AI denetiminden <strong>ONAY</strong> alması gerekir.
            </p>
          </div>
        )}

        <section
          
          className={`rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6 ${
            approved ? "" : FROZEN_CLASS
          }`}
        >
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <PackageCheck className="h-5 w-5 text-emerald-400" />
            4. Teslimat Kanıtı
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Onaylanan fişteki ürünlerin teslim edildiğini fotoğrafla kanıtlayın.
          </p>

          {/* Sekmeler */}
          <div
            role="tablist"
            aria-label="Teslimat yöntemi"
            className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={deliveryTab === "field"}
              disabled={!approved}
              onClick={() => handleTabChange("field")}
              className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
                deliveryTab === "field"
                  ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
                  : "border-zinc-700 bg-zinc-950/60 text-zinc-300 hover:border-zinc-600"
              }`}
            >
              <MapPin className="h-4 w-4" />
              Sahada Bizzat Teslim
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={deliveryTab === "cargo"}
              disabled={!approved}
              onClick={() => handleTabChange("cargo")}
              className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
                deliveryTab === "cargo"
                  ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
                  : "border-zinc-700 bg-zinc-950/60 text-zinc-300 hover:border-zinc-600"
              }`}
            >
              <Truck className="h-4 w-4" />
              Kargo ile Afet Hub&apos;ına Gönderim
            </button>
          </div>

          {deliveryTab === "field" ? (
            <div className="mt-5 space-y-4" role="tabpanel">
              <div>
                <button
                  type="button"
                  onClick={handleGpsVerify}
                  disabled={!approved || gpsLoading}
                  className="flex items-center justify-center gap-2 rounded-lg border border-zinc-600 bg-zinc-950 px-4 py-2.5 text-sm font-medium hover:border-emerald-500/60 disabled:opacity-60"
                >
                  {gpsLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MapPin className="h-4 w-4 text-emerald-400" />
                  )}
                  {gpsLoading ? "Konum alınıyor…" : "GPS Doğrula"}
                </button>
                {gpsLabel && (
                  <p className="mt-2 text-sm text-emerald-300">
                    <MapPin className="mr-1 inline h-3.5 w-3.5" />
                    {gpsLabel}
                    <span className="ml-2 text-xs text-zinc-500">
                      {gpsSource === "device"
                        ? "(cihaz konumu)"
                        : "(konum izni yok: demo Hub konumu)"}
                    </span>
                  </p>
                )}
              </div>

              <PhotoPicker
                inputId="delivery-photos-field"
                photos={fieldPhotos}
                disabled={!approved || deliveryRunning}
                onAdd={(files) => addPhotos("field", files)}
                onRemove={(id) => removePhoto("field", id)}
              />

              <p className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-xs text-zinc-400">
                💡 Tüm kolileri açmanıza gerek yok. Kapalı kolilerin veya
                paletlerin genel görünümü, şeffaf ambalajlı ürünler (su vb.) ya
                da 1 örnek açık koli yeterlidir.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-4" role="tabpanel">
              <div>
                <label
                  htmlFor="tracking-number"
                  className="mb-1 block text-xs font-medium text-zinc-400"
                >
                  Kargo Takip No
                </label>
                <input
                  id="tracking-number"
                  type="text"
                  autoComplete="off"
                  value={trackingNumber}
                  disabled={!approved || deliveryRunning}
                  onChange={(event) => {
                    setTrackingNumber(event.target.value);
                    resetDeliveryOutcome();
                  }}
                  placeholder="Örn. YK1234567890"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 font-mono text-sm outline-hidden focus:border-emerald-500 disabled:opacity-60"
                />
              </div>

              <PhotoPicker
                inputId="delivery-photos-cargo"
                photos={cargoPhotos}
                disabled={!approved || deliveryRunning}
                onAdd={(files) => addPhotos("cargo", files)}
                onRemove={(id) => removePhoto("cargo", id)}
              />

              <p className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-xs text-zinc-400">
                💡 Kargoya verilen kolilerin ve kargo fişinin/etiketinin
                fotoğrafını ekleyin. Kapalı kolileri açmanız gerekmez.
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={handleVerifyDelivery}
            disabled={!canVerifyDelivery}
            className="mt-5 flex items-center justify-center gap-2 rounded-lg border border-emerald-500/60 bg-emerald-500/10 px-5 py-3 font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {deliveryRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <PackageCheck className="h-4 w-4" />
            )}
            {deliveryRunning ? "Teslimat doğrulanıyor…" : "Teslimatı AI ile Doğrula"}
          </button>

          {approved && deliveryTab === "cargo" && trackingNumber.trim() === "" && (
            <p className="mt-2 text-xs text-zinc-500">
              Doğrulamak için kargo takip numarasını girin.
            </p>
          )}

          {deliveryError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{deliveryError}</p>
            </div>
          )}

          {deliveryResult && (
            <div
              role={deliveryResult.verified ? "status" : "alert"}
              className={`mt-4 rounded-xl border p-4 ${
                deliveryResult.verified
                  ? "border-emerald-500/50 bg-emerald-500/10"
                  : "border-rose-500/60 bg-rose-500/10"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-sm font-bold tracking-wider ${
                    deliveryResult.verified
                      ? "bg-emerald-500 text-zinc-950"
                      : "bg-rose-500 text-zinc-950"
                  }`}
                >
                  {!deliveryResult.verified && (
                    <AlertTriangle className="h-4 w-4" />
                  )}
                  {deliveryResult.verified ? "TESLİMAT DOĞRULANDI" : "UYUŞMAZLIK"}
                </span>

                {speech === "playing" ? (
                  <button
                    type="button"
                    onClick={stopSpeech}
                    className="flex items-center gap-2 rounded-lg border border-zinc-600 bg-zinc-900 px-3 py-1.5 text-sm font-medium hover:border-zinc-500"
                  >
                    <VolumeX className="h-4 w-4" />
                    Durdur
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void speak(deliveryResult.voiceSummaryTr)}
                    disabled={speech === "loading"}
                    className="flex items-center gap-2 rounded-lg border border-zinc-600 bg-zinc-900 px-3 py-1.5 text-sm font-medium hover:border-emerald-500/60 disabled:opacity-60"
                  >
                    {speech === "loading" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-emerald-400" />
                    )}
                    Sesli Dinle
                  </button>
                )}
              </div>

              {!deliveryResult.verified && (
                <p className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm font-semibold text-rose-100">
                  ⚠ Teslimat görseli onaylanan fiş ile uyuşmuyor.
                  {deliveryResult.mismatchReason
                    ? ` ${deliveryResult.mismatchReason}`
                    : ""}
                </p>
              )}

              <p className="mt-3 text-sm text-zinc-200">
                {deliveryResult.summaryTr}
              </p>

              {deliveryResult.detectedItems.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {deliveryResult.detectedItems.map((item, index) => (
                    <span
                      key={`${item}-${index}`}
                      className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              )}

              <p className="mt-3 text-xs text-zinc-500">
                Kayıt:{" "}
                {deliveryResult.dbSaved
                  ? "Supabase'e yazıldı"
                  : "Supabase'e yazılmadı (yapılandırma/tablo yok)"}
              </p>
            </div>
          )}

          {/* STK Yaptırımı & Hesap Dondurma (uyuşmazlık kartının hemen altında) */}
          {deliveryDisputed && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-rose-500/50 bg-linear-to-br from-rose-500/15 via-zinc-950 to-zinc-950 p-4 shadow-[0_0_28px_rgba(244,63,94,0.15)]"
            >
              <p className="flex items-center gap-2 font-semibold text-rose-200">
                <ShieldAlert className="h-5 w-5 shrink-0 text-rose-400" />
                STK Yaptırımı &amp; Hesap Dondurma Aktif
              </p>
              <ul className="mt-3 space-y-2 text-sm text-zinc-200">
                <li className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                  <span>
                    Teslimat uyuşmazlığı kaydı,{" "}
                    <strong className="text-rose-200">
                      {session?.stkName ?? "akredite STK"}
                    </strong>
                    {session?.stkCode && (
                      <span className="ml-1 font-mono text-xs text-rose-300">
                        ({session.stkCode})
                      </span>
                    )}{" "}
                    koordinatörüne otomatik olarak iletildi.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                  <span>
                    Yeni fiş onaylama yetkiniz geçici olarak askıya alındı.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                  <span className="text-zinc-300">
                    Askıyı kaldırmak için onaylanan fişle uyuşan teslimat
                    fotoğrafını yükleyip{" "}
                    <strong>&quot;Teslimatı AI ile Doğrula&quot;</strong> deyin;
                    doğrulama başarılı olunca 2-3. adımlar otomatik açılır.
                  </span>
                </li>
              </ul>
              {disputeAt && (
                <p className="mt-3 text-[11px] text-zinc-500">
                  Uyuşmazlık zamanı: {new Date(disputeAt).toLocaleString("tr-TR")}
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}