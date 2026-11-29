// components/AidGlobe.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import createGlobe from "cobe";
import { useLanguage } from "@/components/LanguageProvider";

/* -------------------------------------------------------------------------- */
/*  Tipler                                                                    */
/* -------------------------------------------------------------------------- */

export interface AidGlobeHub {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

interface AidGlobeProps {
  hubs: AidGlobeHub[];
  /** Vurgulanacak Hub; null ise Türkiye genel görünümü */
  selectedHubId: string | null;
  className?: string;
}

/* -------------------------------------------------------------------------- */
/*  Sabitler ve yardımcılar                                                   */
/* -------------------------------------------------------------------------- */

/** Globe yönü ters/kaymış görünürse bu değeri (radyan) ayarlayın */
const PHI_OFFSET = 0;

/** Küre çerçevesi sabit kalır; harita bu ölçekle içeride yakınlaşır */
const GLOBE_SCALE = 2.4;
const GLOBE_OFFSET: [number, number] = [0, 0];

const MAP_SAMPLES = 36000;
const MAP_BRIGHTNESS = 7;

/** cobe marker üst sınırı (güvenli taraf); sınır noktaları buna göre kısılır */
const MAX_MARKERS = 64;

const BORDER_MARKER_SIZE = 0.014;
const HUB_SIZE_DEFAULT = 0.034;
const HUB_SIZE_IDLE = 0.03;
const HUB_SIZE_SELECTED = 0.06;

const TURKEY_CENTER = { lat: 38.9, lng: 35.2 };
const MIN_THETA = -0.8;
const MAX_THETA = 1.1;
const EASE = 0.08;
/** Yakınlaştırılmış haritada fare hareketi başına dönüş hassasiyeti (px / radyan) */
const DRAG_PX_PER_RADIAN = 480;
const SETTLE_TOLERANCE = 0.015;

/**
 * Türkiye'nin yaklaşık kıyı ve kara sınırı: [lat, lng], saat yönünde.
 * Trakya → Karadeniz → Doğu Anadolu/İran → Irak/Suriye → Akdeniz → Ege → Trakya.
 * Toplam 48 nokta.
 */
export const TURKEY_BORDER_POINTS: Array<[number, number]> = [
  // Trakya / Bulgaristan sınırı
  [41.72, 26.36], // Kapıkule
  [41.9, 26.8],
  [41.97, 27.4],
  [41.98, 28.03], // Karadeniz'e çıkış
  // Karadeniz kıyısı
  [41.23, 29.1], // Boğaz girişi
  [41.09, 31.12], // Akçakoca
  [41.75, 32.39], // Amasra
  [41.98, 33.77], // İnebolu
  [42.1, 34.95], // İnceburun
  [41.73, 35.96], // Bafra
  [41.29, 36.33], // Samsun
  [40.92, 38.39], // Giresun
  [41.0, 39.73], // Trabzon
  [41.51, 41.54], // Sarp
  // Doğu sınırı (Gürcistan / Ermenistan / Nahçıvan / İran)
  [41.5, 42.72], // Posof
  [40.51, 43.57], // Ani
  [40.05, 44.1], // Iğdır / Aras
  [39.7, 44.8], // Dilucu
  [39.43, 44.38], // Gürbulak
  [38.43, 44.37], // Kapıköy
  [37.97, 44.55],
  [37.15, 44.75], // Hakkâri güneydoğu ucu
  // Irak ve Suriye sınırı
  [37.25, 43.6], // Çukurca
  [37.1, 42.36], // Habur
  [37.08, 41.22], // Nusaybin
  [36.84, 40.03], // Ceylanpınar
  [36.71, 38.95], // Akçakale
  [36.83, 38.01], // Karkamış
  [36.72, 37.12], // Kilis
  [36.23, 36.58], // Reyhanlı
  [35.82, 35.93], // Hatay kıyısı (en güney)
  // Akdeniz kıyısı
  [36.59, 36.17], // İskenderun
  [36.77, 35.79], // Yumurtalık
  [36.57, 35.38], // Karataş
  [36.07, 32.84], // Anamur
  [36.54, 31.99], // Alanya
  [36.88, 30.7], // Antalya
  [36.2, 29.64], // Kaş
  [36.85, 28.27], // Marmaris
  // Ege kıyısı
  [37.03, 27.43], // Bodrum
  [37.86, 27.26], // Kuşadası
  [38.32, 26.3], // Çeşme
  [39.32, 26.69], // Ayvalık
  [39.48, 26.07], // Babakale
  [40.04, 26.18], // Seddülbahir
  [40.41, 26.67], // Gelibolu
  [40.72, 26.04], // Enez
  [41.27, 26.69], // Meriç / Yunanistan sınırı
];

/** Enlem/boylamı cobe'nin (phi, theta) açılarına çevirir */
function toAngles(lat: number, lng: number): [number, number] {
  return [
    Math.PI - ((lng * Math.PI) / 180 - Math.PI / 2) + PHI_OFFSET,
    (lat * Math.PI) / 180,
  ];
}

const TURKEY_ANGLES = toAngles(TURKEY_CENTER.lat, TURKEY_CENTER.lng);

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function normalizeAngle(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= 2 * Math.PI;
  while (value < -Math.PI) value += 2 * Math.PI;
  return value;
}

/* -------------------------------------------------------------------------- */
/*  Bileşen                                                                   */
/* -------------------------------------------------------------------------- */

export default function AidGlobe({
  hubs,
  selectedHubId,
  className = "",
}: AidGlobeProps) {
  const { t } = useLanguage();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pulseRef = useRef<HTMLDivElement>(null);

  const phiRef = useRef<number>(TURKEY_ANGLES[0]);
  const thetaRef = useRef<number>(TURKEY_ANGLES[1]);
  const targetRef = useRef<{ phi: number; theta: number }>({
    phi: TURKEY_ANGLES[0],
    theta: TURKEY_ANGLES[1],
  });
  /** Seçili Hub'ın küre merkezine geldiği açılar (seçim yoksa null) */
  const focusRef = useRef<{ phi: number; theta: number } | null>(null);
  const draggingRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [size, setSize] = useState(0);

  const selectedHub = hubs.find((hub) => hub.id === selectedHubId) ?? null;

  /* Çerçeve genişliğini izle (callback içinde setState: güvenli) */
  useEffect(() => {
    const element = wrapperRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const width = Math.round(entries[0]?.contentRect.width ?? 0);
      setSize((prev) => (prev === width ? prev : width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /* Seçilen şehre (veya Türkiye geneline) yumuşak odaklanma hedefi */
  useEffect(() => {
    const [phi, theta] = selectedHub
      ? toAngles(selectedHub.lat, selectedHub.lng)
      : TURKEY_ANGLES;
    const clampedTheta = clamp(theta, MIN_THETA, MAX_THETA);
    targetRef.current = { phi, theta: clampedTheta };
    focusRef.current = selectedHub ? { phi, theta: clampedTheta } : null;
  }, [selectedHub]);

  /* Globe: seçim veya boyut değişince işaretçi boyutları için yeniden kurulur */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const hubMarkers = hubs.map((hub) => ({
      location: [hub.lat, hub.lng] as [number, number],
      size:
        selectedHubId === null
          ? HUB_SIZE_DEFAULT
          : hub.id === selectedHubId
            ? HUB_SIZE_SELECTED
            : HUB_SIZE_IDLE,
    }));
    const borderMarkers = TURKEY_BORDER_POINTS.slice(
      0,
      Math.max(MAX_MARKERS - hubMarkers.length, 0),
    ).map(([lat, lng]) => ({
      location: [lat, lng] as [number, number],
      size: BORDER_MARKER_SIZE,
    }));

    const globe = createGlobe(canvas, {
      devicePixelRatio: dpr,
      width: size * dpr,
      height: size * dpr,
      phi: phiRef.current,
      theta: thetaRef.current,
      dark: 1,
      diffuse: 1.2,
      mapSamples: MAP_SAMPLES,
      mapBrightness: MAP_BRIGHTNESS,
      baseColor: [0.2, 0.22, 0.25],
      markerColor: [0.15, 1, 0.6],
      glowColor: [0.5, 0.1, 0.16],
      scale: GLOBE_SCALE,
      offset: GLOBE_OFFSET,
      // Sınır noktaları önce, Hub'lar en sonda (üstte) çizilir
      markers: [...borderMarkers, ...hubMarkers],
      onRender: (state) => {
        if (!draggingRef.current) {
          const target = targetRef.current;
          phiRef.current += normalizeAngle(target.phi - phiRef.current) * EASE;
          thetaRef.current += (target.theta - thetaRef.current) * EASE;
        }
        state.phi = phiRef.current;
        state.theta = thetaRef.current;

        // Nabız halkası: seçili Hub küre merkezine oturunca görünür
        const pulse = pulseRef.current;
        if (pulse) {
          const focus = focusRef.current;
          const settled =
            focus !== null &&
            !draggingRef.current &&
            Math.abs(normalizeAngle(focus.phi - phiRef.current)) <
              SETTLE_TOLERANCE &&
            Math.abs(focus.theta - thetaRef.current) < SETTLE_TOLERANCE;
          pulse.style.opacity = settled ? "1" : "0";
        }
      },
    });

    return () => {
      globe.destroy();
    };
  }, [hubs, selectedHubId, size]);

  /* ------------------------------ Sürükleme ------------------------------ */

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    draggingRef.current = true;
    lastPointerRef.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.style.cursor = "grabbing";
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    const dx = event.clientX - lastPointerRef.current.x;
    const dy = event.clientY - lastPointerRef.current.y;
    lastPointerRef.current = { x: event.clientX, y: event.clientY };
    phiRef.current += dx / DRAG_PX_PER_RADIAN;
    thetaRef.current = clamp(
      thetaRef.current + dy / DRAG_PX_PER_RADIAN,
      MIN_THETA,
      MAX_THETA,
    );
  };

  const endDrag = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    // Bıraktığı yerde kalsın (hedefe geri sıçramasın)
    targetRef.current = { phi: phiRef.current, theta: thetaRef.current };
    event.currentTarget.style.cursor = "grab";
  };

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 p-5 ${className}`}
      style={{
        backgroundImage:
          "radial-gradient(circle at 50% 55%, rgba(16,185,129,0.12), transparent 65%)",
      }}
    >
      {/* Üst rozetler */}
      <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-col items-start gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
          {t("2023 Earthquake Zone", "2023 Deprem Bölgesi")}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          {selectedHub
            ? t(
                `Selected Hub: ${selectedHub.label}`,
                `Seçili Hub: ${selectedHub.label}`,
              )
            : t(
                `${hubs.length} Verified Field Hubs`,
                `${hubs.length} Doğrulanmış Saha Hub'ı`,
              )}
        </span>
      </div>

      <div className="pt-14 sm:pt-10">
        {/* Dairesel çerçeve: kırmızı neon dış parlama + maskeleme */}
        <div
          ref={wrapperRef}
          className="relative mx-auto aspect-square w-full max-w-130 overflow-hidden rounded-full border border-rose-500/60 bg-zinc-950 shadow-[0_0_28px_rgba(244,63,94,0.5),0_0_80px_rgba(244,63,94,0.22)]"
        >
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={t(
              "3D Globe focused on Turkey: verified field Hub points in the earthquake zone",
              "Türkiye odaklı 3D Dünya: deprem bölgesindeki doğrulanmış saha Hub noktaları",
            )}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              width: "100%",
              height: "100%",
              cursor: "grab",
              touchAction: "pan-y",
              contain: "layout paint size",
            }}
          />

          {/* İç kırmızı kenar ışıklandırması */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_60px_rgba(244,63,94,0.45)]"
          />

          {/* Seçili Hub nabzı (Hub küre merkezine oturunca görünür) */}
          {selectedHub && (
            <div
              ref={pulseRef}
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -ml-5 -mt-5 h-10 w-10 transition-opacity duration-300"
              style={{ opacity: 0 }}
            >
              <span className="absolute inset-0 animate-ping rounded-full border-2 border-rose-400/80" />
            </div>
          )}
        </div>
      </div>

      <p className="pointer-events-none mt-4 text-center text-[11px] text-zinc-500">
        {t(
          "Drag to rotate · Glowing points are verified AFAD/NGO Hubs",
          "Sürükleyerek döndürün · Parlayan noktalar doğrulanmış AFAD/STK Hub'larıdır",
        )}
      </p>
    </div>
  );
}