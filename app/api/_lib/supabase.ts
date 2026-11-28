// app/api/_lib/supabase.ts
// Yalnızca sunucu tarafında kullanılır (SUPABASE_SERVICE_ROLE_KEY burada okunur).

import { createClient } from "@supabase/supabase-js";

function buildClient(url: string, key: string) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type ServerClient = ReturnType<typeof buildClient>;

let cachedClient: ServerClient | null = null;

function getClient(): ServerClient | null {
  if (cachedClient) return cachedClient;
  const url = (
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  )?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  cachedClient = buildClient(url, key);
  return cachedClient;
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Supabase zaman aşımı")), ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

export interface InsertResult {
  saved: boolean;
  error?: string;
}

/** Satırı yazmaya çalışır; hiçbir koşulda hata fırlatmaz. */
export async function tryInsert(
  table: string,
  row: Record<string, unknown>,
): Promise<InsertResult> {
  const client = getClient();
  if (!client) {
    return { saved: false, error: "Supabase yapılandırılmadı." };
  }
  try {
    const result = await withTimeout(client.from(table).insert(row), 5000);
    if (result.error) {
      console.error(`[supabase] ${table} yazılamadı:`, result.error.message);
      return { saved: false, error: result.error.message };
    }
    return { saved: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Bilinmeyen hata";
    console.error(`[supabase] ${table} istisna:`, message);
    return { saved: false, error: message };
  }
}