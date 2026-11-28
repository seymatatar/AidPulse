// lib/format.ts

export function formatSol(value: number, maxDigits = 4): string {
  return value.toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxDigits,
  });
}

export function formatTry(value: number): string {
  return Math.round(value).toLocaleString("tr-TR");
}

/** 0-1 arası oranı "%12,5" biçiminde yazar */
export function formatPercent(ratio: number): string {
  return `%${(ratio * 100).toLocaleString("tr-TR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}`;
}

export function shortAddress(address: string, edge = 4): string {
  if (address.length <= edge * 2 + 3) return address;
  return `${address.slice(0, edge)}…${address.slice(-edge)}`;
}