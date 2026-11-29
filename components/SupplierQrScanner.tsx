// SupplierQrScanner.tsx



"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

interface Props {
  onResult: (text: string) => void;
  onClose: () => void;
}

const REGION_ID = "aidpulse-qr-reader";

export default function SupplierQrScanner({ onResult, onClose }: Props) {
  const [error, setError] = useState<string | null>(null);
  const onResultRef = useRef(onResult);
  const doneRef = useRef(false);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    let cancelled = false;
    let started = false;
    let scanner: { stop: () => Promise<void>; clear: () => void } | null = null;

    (async () => {
      try {
        // Dinamik import: sunucu tarafında "document yok" hatasını önler
        const mod = await import("html5-qrcode");
        if (cancelled) return;
        const instance = new mod.Html5Qrcode(REGION_ID);
        scanner = instance;
        await instance.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (text: string) => {
            if (cancelled || doneRef.current) return;
            doneRef.current = true;
            onResultRef.current(text);
          },
          () => {},
        );
        started = true;
        if (cancelled) {
          await instance.stop();
          instance.clear();
        }
      } catch {
        if (!cancelled) {
          setError(
            "Kamera açılamadı. Tarayıcıda kamera iznini verdiğinizden emin olun (adres çubuğundaki kamera simgesi).",
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      if (scanner && started) {
        const s = scanner;
        s.stop()
          .then(() => s.clear())
          .catch(() => {});
      }
    };
  }, []);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs text-zinc-400">
          Tedarikçinin ödeme QR&apos;ını kameraya gösterin
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Kamerayı kapat"
          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div id={REGION_ID} className="overflow-hidden rounded-lg" />
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
    </div>
  );
}