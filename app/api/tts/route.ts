// app/api/tts/route.ts
import { NextResponse } from "next/server";
import { asRecord, asString } from "../_lib/coerce";

export const maxDuration = 30;

const DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM";
const DEFAULT_TRANSLATE_MODEL = "gemini-2.5-flash";
const MAX_TEXT_LENGTH = 600;

type TtsLang = "en" | "tr";

const TRANSLATE_SYSTEM_PROMPT =
  "You translate short Turkish voice notifications for a disaster-relief " +
  "transparency app into natural, concise English that is easy to listen to. " +
  "Keep every number, amount, currency (TL, SOL), name and ID unchanged. " +
  "Do not add or remove information. Return ONLY the English text, with no " +
  "quotes, labels or explanations.";

/** Türkçe özeti İngilizceye çevirir. Başarısız olursa null döner. */
async function translateToEnglish(text: string): Promise<string | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiKey) return null;

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_TRANSLATE_MODEL;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": geminiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: TRANSLATE_SYSTEM_PROMPT }] },
          contents: [{ role: "user", parts: [{ text }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 400 },
        }),
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      },
    );

    if (!response.ok) {
      console.error("[tts] Gemini çeviri HTTP", response.status);
      return null;
    }

    const data = asRecord(await response.json());
    const candidates = data.candidates;
    if (!Array.isArray(candidates) || candidates.length === 0) return null;

    const content = asRecord(asRecord(candidates[0]).content);
    const parts = content.parts;
    if (!Array.isArray(parts)) return null;

    const translated = parts
      .map((part) => asString(asRecord(part).text))
      .join("")
      .trim();

    return translated ? translated.slice(0, MAX_TEXT_LENGTH) : null;
  } catch (err) {
    console.error(
      "[tts] çeviri hatası:",
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}

/** 204 yanıtı: istemci tarayıcı sesine düşer. İngilizce modda çevrilmiş metni başlıkla iletir. */
function fallbackResponse(lang: TtsLang, spokenText: string): Response {
  if (lang === "en" && spokenText) {
    return new Response(null, {
      status: 204,
      headers: { "X-TTS-Text": encodeURIComponent(spokenText) },
    });
  }
  return new Response(null, { status: 204 });
}

/**
 * 200 + audio/mpeg → ses üretildi.
 * 204 → anahtar yok / kota / servis hatası; istemci tarayıcı sesine düşer.
 * Gövde: { text: string, lang?: "en" | "tr" } (lang yoksa "tr").
 */
export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();

  let text = "";
  let lang: TtsLang = "tr";
  try {
    const body = asRecord(await request.json());
    text = asString(body.text).trim();
    lang = asString(body.lang).trim().toLowerCase() === "en" ? "en" : "tr";
  } catch {
    return NextResponse.json(
      { ok: false, error: "Geçersiz istek gövdesi." },
      { status: 400 },
    );
  }
  if (!text) {
    return NextResponse.json(
      { ok: false, error: "Seslendirilecek metin boş." },
      { status: 400 },
    );
  }
  text = text.slice(0, MAX_TEXT_LENGTH);

  // İngilizce modda önce çeviri (başarısızsa orijinal metinle devam edilir)
  if (lang === "en") {
    const translated = await translateToEnglish(text);
    if (translated) text = translated;
  }

  if (!apiKey) {
    return fallbackResponse(lang, text);
  }

  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim() || DEFAULT_VOICE_ID;

  try {
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_64`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: { stability: 0.5, similarity_boost: 0.75 },
        }),
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      },
    );

    if (!response.ok) {
      console.error("[tts] ElevenLabs HTTP", response.status);
      return fallbackResponse(lang, text);
    }

    const audio = await response.arrayBuffer();
    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[tts] hata:", err instanceof Error ? err.message : err);
    return fallbackResponse(lang, text);
  }
}