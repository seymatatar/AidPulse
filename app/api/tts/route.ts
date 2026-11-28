// app/api/tts/route.ts
import { NextResponse } from "next/server";
import { asRecord, asString } from "../_lib/coerce";



export const maxDuration = 30;

const DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM";

/**
 * 200 + audio/mpeg → ses üretildi.
 * 204 → anahtar yok / kota / servis hatası; istemci tarayıcı sesine düşer.
 */
export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    return new Response(null, { status: 204 });
  }

  let text = "";
  try {
    const body = asRecord(await request.json());
    text = asString(body.text).trim();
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
  text = text.slice(0, 600);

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
      return new Response(null, { status: 204 });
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
    return new Response(null, { status: 204 });
  }
}