// components/PoolDonut.tsx
"use client";

import { useMemo, useState } from "react";
import type { KeyboardEvent } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  SOL_TRY_RATE,
  getCategoryLabel,
} from "@/lib/constants";
import { formatPercent, formatSol, formatTry } from "@/lib/format";
import type { PoolCategory } from "@/types";

const SIZE = 320;
const CENTER = SIZE / 2;
const RADIUS = 112;
const STROKE = 34;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 4;

interface Segment {
  id: PoolCategory;
  share: number;
  length: number;
  offset: number;
}

interface PoolDonutProps {
  /** Kategori bazında tutar (SOL): dilim oranlarını ve legend tutarlarını belirler */
  ledger: Record<PoolCategory, number>;
  /** Halkanın ortasındaki başlık */
  centerLabel: string;
  /** Halkanın ortasındaki toplam (SOL) */
  centerSol: number;
  /** Hiç veri yokken gösterilen ipucu */
  emptyHint?: string;
  focusCategory?: PoolCategory | null;
}

export default function PoolDonut({
  ledger,
  centerLabel,
  centerSol,
  emptyHint,
  focusCategory = null,
}: PoolDonutProps) {
  const { lang, t } = useLanguage();
  const [hovered, setHovered] = useState<PoolCategory | null>(null);
  const [selected, setSelected] = useState<PoolCategory | null>(null);

  const resolvedEmptyHint = emptyHint ?? t("No data yet", "Henüz veri yok");
  const ledgerTotal = CATEGORY_ORDER.reduce((sum, id) => sum + ledger[id], 0);

  const segments = useMemo<Segment[]>(() => {
    const result: Segment[] = [];
    let offset = 0;
    for (const id of CATEGORY_ORDER) {
      const share = ledgerTotal > 0 ? ledger[id] / ledgerTotal : 0;
      const length = share * CIRCUMFERENCE;
      result.push({ id, share, length, offset });
      offset += length;
    }
    return result;
  }, [ledger, ledgerTotal]);

  const visibleCount = segments.filter((s) => s.length > 0).length;
  const gap = visibleCount > 1 ? GAP : 0;

  const activeId = hovered ?? selected ?? focusCategory;
  const activeSegment = segments.find((s) => s.id === activeId) ?? null;
  const activeMeta = activeSegment ? CATEGORY_META[activeSegment.id] : null;

  const toggleSelected = (id: PoolCategory) => {
    setSelected((prev) => (prev === id ? null : id));
  };

  const handleKeyDown = (
    event: KeyboardEvent<SVGCircleElement>,
    id: PoolCategory,
  ) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggleSelected(id);
    }
  };

  return (
    <div className="w-full">
      <div className="relative mx-auto w-full max-w-xs">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="h-auto w-full"
          role="group"
          aria-label={t(
            "Category distribution donut chart",
            "Kategori dağılımı halka grafiği",
          )}
        >
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="none"
            stroke="#27272a"
            strokeWidth={STROKE}
          />

          {segments.map((segment) => {
            if (segment.length <= 0) return null;
            const meta = CATEGORY_META[segment.id];
            const label = getCategoryLabel(segment.id, lang);
            const isActive = activeId === segment.id;
            const visible = Math.max(segment.length - gap, 0);
            return (
              <circle
                key={segment.id}
                cx={CENTER}
                cy={CENTER}
                r={RADIUS}
                fill="none"
                stroke={meta.hex}
                strokeWidth={isActive ? STROKE + 8 : STROKE}
                strokeDasharray={`${visible} ${CIRCUMFERENCE - visible}`}
                strokeDashoffset={-(segment.offset + gap / 2)}
                transform={`rotate(-90 ${CENTER} ${CENTER})`}
                opacity={activeId === null || isActive ? 1 : 0.35}
                className="cursor-pointer outline-hidden transition-all duration-200"
                tabIndex={0}
                role="button"
                aria-label={`${label}: ${formatPercent(segment.share)}`}
                aria-pressed={selected === segment.id}
                onMouseEnter={() => setHovered(segment.id)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(segment.id)}
                onBlur={() => setHovered(null)}
                onClick={() => toggleSelected(segment.id)}
                onKeyDown={(event) => handleKeyDown(event, segment.id)}
              />
            );
          })}
        </svg>

        {/* Halkanın ortası */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
          <span className="text-xs font-medium text-zinc-400">{centerLabel}</span>
          <span className="mt-1 text-2xl font-bold tabular-nums sm:text-3xl">
            {formatSol(centerSol)} SOL
          </span>
          <span className="text-sm tabular-nums text-zinc-400">
            ≈ {formatTry(centerSol * SOL_TRY_RATE)} TL
          </span>
          <div className="mt-2 flex min-h-7 items-center justify-center">
            {activeSegment && activeMeta ? (
              <span
                className="rounded-md px-2 py-1 text-xs font-semibold"
                style={{
                  color: activeMeta.hex,
                  backgroundColor: `${activeMeta.hex}26`,
                }}
              >
                {getCategoryLabel(activeSegment.id, lang)} ·{" "}
                {formatSol(ledger[activeSegment.id])} SOL ·{" "}
                {formatPercent(activeSegment.share)}
              </span>
            ) : (
              <span className="text-[11px] text-zinc-600">
                {ledgerTotal > 0
                  ? t("Tap a slice", "Bir dilime dokunun")
                  : resolvedEmptyHint}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Açıklama (legend) */}
      <div className="mt-6 grid grid-cols-2 gap-2">
        {segments.map((segment) => {
          const meta = CATEGORY_META[segment.id];
          const label = getCategoryLabel(segment.id, lang);
          const isActive = activeId === segment.id;
          return (
            <button
              key={segment.id}
              type="button"
              onMouseEnter={() => setHovered(segment.id)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => toggleSelected(segment.id)}
              aria-pressed={selected === segment.id}
              className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                isActive
                  ? `${meta.borderClass} ${meta.bgClass}`
                  : "border-zinc-800 bg-zinc-900/60 hover:border-zinc-700"
              }`}
            >
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: meta.hex }}
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{label}</span>
                <span className="block text-xs tabular-nums text-zinc-400">
                  {formatSol(ledger[segment.id])} SOL ·{" "}
                  {formatPercent(segment.share)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}