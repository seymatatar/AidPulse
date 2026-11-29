// RealQr.tsx


"use client";

import { QRCodeSVG } from "qrcode.react";

interface RealQrProps {
  value: string;
  size?: number;
}

/** Gerçek, taranabilir QR. Beyaz zemin + boşluk, koyu temada okunabilirlik için şart. */
export default function RealQr({ value, size = 148 }: RealQrProps) {
  return (
    <div
      className="rounded-md bg-white"
      style={{ width: size, height: size, padding: 12 }}
    >
      <QRCodeSVG
        value={value}
        size={size - 24}
        level="M"
        bgColor="#ffffff"
        fgColor="#000000"
        role="img"
        aria-label="Solana Pay ödeme QR kodu"
      />
    </div>
  );
}