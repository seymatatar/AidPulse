// components/FakeQr.tsx
"use client";

import { useMemo } from "react";

const N = 25;

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Köşe konumlandırma desenleri için hücre değeri; desen dışıysa null */
function finderCell(row: number, col: number): boolean | null {
  const regions: Array<[number, number]> = [
    [0, 0],
    [0, N - 7],
    [N - 7, 0],
  ];
  for (const [r0, c0] of regions) {
    const lr = row - r0;
    const lc = col - c0;
    if (lr >= -1 && lr <= 7 && lc >= -1 && lc <= 7) {
      if (lr < 0 || lr > 6 || lc < 0 || lc > 6) return false; // ayırıcı boşluk
      const outer = lr === 0 || lr === 6 || lc === 0 || lc === 6;
      const inner = lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
      return outer || inner;
    }
  }
  return null;
}

function buildPath(value: string): string {
  let state = hashString(value) || 1;
  const next = (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };

  let path = "";
  for (let row = 0; row < N; row += 1) {
    for (let col = 0; col < N; col += 1) {
      const finder = finderCell(row, col);
      const filled = finder !== null ? finder : next() % 100 < 48;
      if (filled) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  return path;
}

interface FakeQrProps {
  value: string;
  size?: number;
}

/** Demo amaçlı, taranamaz QR simülasyonu (değerden deterministik üretilir) */
export default function FakeQr({ value, size = 128 }: FakeQrProps) {
  const path = useMemo(() => buildPath(value), [value]);

  return (
    <svg
      viewBox={`-2 -2 ${N + 4} ${N + 4}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Demo ödeme QR kodu simülasyonu"
      className="rounded-md"
    >
      <rect x={-2} y={-2} width={N + 4} height={N + 4} fill="#fafafa" />
      <path d={path} fill="#09090b" />
    </svg>
  );
}