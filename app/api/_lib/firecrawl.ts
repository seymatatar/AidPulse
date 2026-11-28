// app/api/_lib/firecrawl.ts
// Yalnızca sunucu tarafında kullanılır (FIRECRAWL_API_KEY burada okunur).

import type { MarketCheck } from "@/types/api";

const FIRECRAWL_SEARCH_URL = "https://api.firecrawl.dev/v1/search";
const TIMEOUT_MS = 4000;

interface FirecrawlItem {
  url?: string;
  title?: string;
  description?: string;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function extractPrices(text: string): number[] {
  const prices: number[] = [];
  const pattern = /(\d+(?:[.,]\d{1,2})?)\s?(?:TL|₺)/gi;
  let match: RegExpExecArray | null = pattern.exec(text);
  while (match !== null) {
    const value = Number.parseFloat(match[1].replace(",", "."));
    if (Number.isFinite(value) && value >= 1 && value <= 20_000) {
      prices.push(value);
    }
    match = pattern.exec(text);
  }
  return prices;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * Ana ürün için kısa bir piyasa fiyatı araması yapar.
 * Anahtar yoksa, zaman aşımı veya hata olursa null döner; akışı ASLA bozmaz.
 */
export async function firecrawlMarketCheck(
  productName: string,
): Promise<MarketCheck | null> {
  const apiKey = process.env.FIRECRAWL_API_KEY?.trim();
  if (!apiKey || !productName.trim()) return null;

  const query = `${productName.trim()} fiyatı TL`;
  try {
    const response = await fetch(FIRECRAWL_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ query, limit: 3, lang: "tr", country: "TR" }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return null;

    const json = (await response.json()) as { data?: FirecrawlItem[] };
    const results = Array.isArray(json.data) ? json.data : [];
    if (results.length === 0) return null;

    const prices = results.flatMap((item) =>
      extractPrices(`${item.title ?? ""} ${item.description ?? ""}`),
    );
    const reference = median(prices);
    const roundedReference =
      reference === null ? null : Math.round(reference * 100) / 100;

    const sources = results
      .filter((item): item is FirecrawlItem & { url: string } => Boolean(item.url))
      .map((item) => ({
        title: (item.title ?? hostOf(item.url)).slice(0, 120),
        url: item.url,
      }));

    const summaryTr =
      roundedReference !== null
        ? `Piyasa referansı (${productName}): yaklaşık ${roundedReference.toLocaleString("tr-TR")} TL (${hostOf(sources[0]?.url ?? "")} vb. kaynaklar).`
        : `Piyasa araması yapıldı (${productName}); net bir referans fiyat bulunamadı.`;

    return {
      query,
      productName,
      referencePriceTry: roundedReference,
      summaryTr,
      sources,
    };
  } catch {
    return null;
  }
}