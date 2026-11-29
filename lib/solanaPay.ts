//solanaPay.ts

import { PublicKey } from "@solana/web3.js";

/** Solana Pay transfer isteği: solana:<adres>?memo=VKN-<10 haneli vkn> */
export function buildSolanaPayUri(recipient: string, vkn?: string): string {
  const base = `solana:${recipient}`;
  return vkn ? `${base}?memo=${encodeURIComponent(`VKN-${vkn}`)}` : base;
}

/** Okunan metin geçerli bir solana: URI'siyse alıcı adresini ve (varsa) VKN'yi döndürür */
export function parseSolanaPayUri(
  raw: string,
): { recipient: string; vkn: string | null } | null {
  const text = raw.trim();
  if (!text.toLowerCase().startsWith("solana:")) return null;
  const [recipient, query = ""] = text.slice(7).split("?");
  try {
    new PublicKey(recipient);
  } catch {
    return null;
  }
  const memo = new URLSearchParams(query).get("memo") ?? "";
  const match = /^VKN-(\d{10})$/.exec(memo);
  return { recipient, vkn: match ? match[1] : null };
}