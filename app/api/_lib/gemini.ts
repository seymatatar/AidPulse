// app/api/_lib/gemini.ts
// Yalnızca sunucu tarafında kullanılır (GEMINI_API_KEY burada okunur).

const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
] as const;

export class GeminiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiError";
  }
}

export interface GeminiPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

interface GeminiApiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
}

export function resolveGeminiEndpoint(
  apiKey?: string,
  model: string = GEMINI_MODELS[0],
): string {
  void apiKey;
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

function postToGemini(
  url: string,
  apiKey: string,
  body: string,
  timeoutMs: number,
): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-goog-api-key": apiKey,
    },
    body,
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJsonLoose(text: string): unknown {
  const cleaned = text.replace(/```json|```/gi, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        // aşağıda hata fırlatılır
      }
    }
    throw new GeminiError("Gemini yanıtı JSON olarak çözümlenemedi.");
  }
}

/** Gemini'ye (metin + görsel) gönderir; 503/429 olursa otomatik yedek modele geçer. */
export async function callGeminiJson(
  parts: GeminiPart[],
  timeoutMs = 40_000,
): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiError("GEMINI_API_KEY tanımlı değil (.env.local).");
  }

  const buildBody = (withThinkingConfig: boolean): string =>
    JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
        ...(withThinkingConfig ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    });

  const perAttemptTimeout = Math.min(timeoutMs, 20_000);
  let lastStatus = 0;

  for (const model of GEMINI_MODELS) {
    const url = resolveGeminiEndpoint(apiKey, model);
    let response: Response;

    try {
      response = await postToGemini(url, apiKey, buildBody(true), perAttemptTimeout);
      if (response.status === 400) {
        response = await postToGemini(url, apiKey, buildBody(false), perAttemptTimeout);
      }
    } catch (err) {
      console.warn(`[gemini] ${model} bağlantı/zaman aşımı:`, err);
      continue;
    }

    if (response.ok) {
      let data: GeminiApiResponse;
      try {
        data = (await response.json()) as GeminiApiResponse;
      } catch {
        throw new GeminiError("Gemini yanıtı okunamadı.");
      }

      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .map((part) => part.text ?? "")
        .join("")
        .trim();
      if (!text) {
        throw new GeminiError("Gemini boş yanıt döndürdü.");
      }
      return parseJsonLoose(text);
    }

    lastStatus = response.status;
    const detail = await response.text().catch(() => "");
    console.warn(`[gemini] ${model} HTTP ${response.status}:`, detail.slice(0, 250));

    // Yetki hatasıysa diğer modelleri boşuna deneme
    if (response.status === 401 || response.status === 403) {
      throw new GeminiError(
        `Gemini yetki hatası (HTTP ${response.status}). API anahtarını kontrol edin.`,
      );
    }

    // 503 (yoğunluk), 429 (kota), 500 veya 404 ise kısa bekleyip sonraki modele geç
    await sleep(600);
  }

  if (lastStatus === 503 || lastStatus === 429) {
    throw new GeminiError(
      `Gemini sunucuları şu an yoğun (HTTP ${lastStatus}). Birkaç saniye sonra tekrar deneyin.`,
    );
  }
  throw new GeminiError(
    `Gemini isteği başarısız oldu (HTTP ${lastStatus || "timeout"}).`,
  );
}