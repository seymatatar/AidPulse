// app/api/_lib/vault.ts
// Yalnızca sunucu tarafında kullanılır (VAULT_PRIVATE_KEY burada okunur).

import bs58 from "bs58";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";

const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
);

/** Veri taşımayan sistem hesabı için rent-exempt minimum (lamports) */
const RENT_EXEMPT_MIN_LAMPORTS = 890_880;
const FEE_BUFFER_LAMPORTS = 10_000;

export function getServerConnection(): Connection {
  const endpoint =
    process.env.SOLANA_RPC_URL?.trim() ||
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim() ||
    "https://api.devnet.solana.com";
  return new Connection(endpoint, "confirmed");
}

function decodeSecretKey(rawValue: string): Uint8Array {
  const raw = rawValue.trim().replace(/^["']|["']$/g, "");
  if (raw.startsWith("[")) {
    const parsed: unknown = JSON.parse(raw);
    if (
      !Array.isArray(parsed) ||
      !parsed.every((n): n is number => typeof n === "number")
    ) {
      throw new Error("JSON bayt dizisi geçersiz.");
    }
    return Uint8Array.from(parsed);
  }
  return bs58.decode(raw);
}

export function loadVaultKeypair(): Keypair {
  const raw = process.env.VAULT_PRIVATE_KEY;
  if (!raw || !raw.trim()) {
    throw new Error("VAULT_PRIVATE_KEY tanımlı değil (.env.local).");
  }

  let keypair: Keypair;
  try {
    keypair = Keypair.fromSecretKey(decodeSecretKey(raw));
  } catch {
    throw new Error(
      "VAULT_PRIVATE_KEY çözümlenemedi (Base58 metin veya JSON bayt dizisi olmalı).",
    );
  }

  const expected = process.env.NEXT_PUBLIC_VAULT_PUBLIC_KEY?.trim();
  if (expected && expected !== keypair.publicKey.toBase58()) {
    throw new Error(
      "VAULT_PRIVATE_KEY, NEXT_PUBLIC_VAULT_PUBLIC_KEY ile eşleşmiyor. Aynı cüzdanın anahtar çiftini kullanın.",
    );
  }
  return keypair;
}

export interface VaultPayment {
  signature: string;
  lamports: number;
  amountSol: number;
}

function formatSolTr(value: number): string {
  return value.toLocaleString("tr-TR", { maximumFractionDigits: 4 });
}

/** Ortak havuz cüzdanından alıcıya GERÇEK Devnet SOL transferi (+ SPL Memo) yapar. */
export async function payFromVault(
  recipient: PublicKey,
  amountSol: number,
  memo: string,
): Promise<VaultPayment> {
  const vault = loadVaultKeypair();
  const connection = getServerConnection();
  const lamports = Math.round(amountSol * LAMPORTS_PER_SOL);

  if (lamports <= 0) {
    throw new Error("Ödeme tutarı geçersiz.");
  }

  const balance = await connection.getBalance(vault.publicKey, "confirmed");
  const required = lamports + RENT_EXEMPT_MIN_LAMPORTS + FEE_BUFFER_LAMPORTS;
  if (balance < required) {
    const spendableSol =
      Math.max(balance - RENT_EXEMPT_MIN_LAMPORTS - FEE_BUFFER_LAMPORTS, 0) /
      LAMPORTS_PER_SOL;
    throw new Error(
      `Havuz bakiyesi yetersiz: ödeme ${formatSolTr(amountSol)} SOL, harcanabilir havuz ${formatSolTr(spendableSol)} SOL. Havuza Devnet SOL bağışlayın veya faucet.solana.com'dan havuz adresine SOL gönderin.`,
    );
  }

  const transaction = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: vault.publicKey,
      toPubkey: recipient,
      lamports,
    }),
    new TransactionInstruction({
      keys: [],
      programId: MEMO_PROGRAM_ID,
      data: Buffer.from(memo, "utf8"),
    }),
  );

  const signature = await sendAndConfirmTransaction(
    connection,
    transaction,
    [vault],
    { commitment: "confirmed" },
  );

  return { signature, lamports, amountSol: lamports / LAMPORTS_PER_SOL };
}