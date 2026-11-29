// components/ImagePicker.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Camera, X } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";

interface ImagePickerProps {
  id: string;
  title: string;
  description: string;
  onFileChange: (file: File | null) => void;
}

export default function ImagePicker({
  id,
  title,
  description,
  onFileChange,
}: ImagePickerProps) {
  const { t } = useLanguage();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileInfo, setFileInfo] = useState("");
  const urlRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Bileşen kapanırken önizleme URL'sini serbest bırak
  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;

    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }

    if (file) {
      const url = URL.createObjectURL(file);
      urlRef.current = url;
      setPreviewUrl(url);
      setFileInfo(`${file.name} · ${(file.size / 1024).toFixed(0)} KB`);
    } else {
      setPreviewUrl(null);
      setFileInfo("");
    }
    onFileChange(file);
  };

  const handleClear = () => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    if (inputRef.current) inputRef.current.value = "";
    setPreviewUrl(null);
    setFileInfo("");
    onFileChange(null);
  };

  return (
    <div>
      <p className="text-sm font-semibold">{title}</p>
      <p className="mb-2 text-xs text-zinc-400">{description}</p>

      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleChange}
        className="peer sr-only"
      />

      {previewUrl ? (
        <div className="relative overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt={t(`${title} preview`, `${title} önizlemesi`)}
            className="max-h-64 w-full object-contain"
          />
          <button
            type="button"
            onClick={handleClear}
            aria-label={t("Remove photo", "Fotoğrafı kaldır")}
            className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-900/90 text-zinc-200 ring-1 ring-zinc-700 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
          <p className="border-t border-zinc-800 px-3 py-2 text-xs text-zinc-400">
            {fileInfo}
          </p>
        </div>
      ) : (
        <label
          htmlFor={id}
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-700 bg-zinc-950/60 px-4 py-8 text-center transition-colors hover:border-emerald-500/60 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-400"
        >
          <Camera className="h-6 w-6 text-emerald-400" />
          <span className="text-sm font-medium">
            {t(
              "Take photo or choose file",
              "Fotoğraf çek veya dosya seç",
            )}
          </span>
          <span className="text-xs text-zinc-500">
            {t(
              "Opens camera on mobile, file picker on desktop",
              "Mobilde kamera açılır, masaüstünde dosya seçici",
            )}
          </span>
        </label>
      )}
    </div>
  );
}