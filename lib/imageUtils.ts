// lib/imageUtils.ts
// Fotoğrafı yüklemeden önce küçültüp JPEG base64'e çevirir (hız + istek boyutu).

export interface PreparedImage {
  base64: string;
  mimeType: string;
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("Dosya okunamadı."));
    reader.readAsDataURL(blob);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Görsel çözümlenemedi."));
    image.src = src;
  });
}

export async function prepareImage(
  file: File,
  maxDimension = 1600,
  quality = 0.85,
): Promise<PreparedImage> {
  const original = await readAsDataUrl(file);
  const fallback: PreparedImage = {
    base64: original.split(",")[1] ?? "",
    mimeType: file.type || "image/jpeg",
  };

  try {
    const image = await loadImage(original);
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    const scale = longest > 0 ? Math.min(1, maxDimension / longest) : 1;
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return fallback;

    context.drawImage(image, 0, 0, width, height);
    const jpeg = canvas.toDataURL("image/jpeg", quality);
    const base64 = jpeg.split(",")[1];
    if (!base64) return fallback;
    return { base64, mimeType: "image/jpeg" };
  } catch {
    return fallback;
  }
}