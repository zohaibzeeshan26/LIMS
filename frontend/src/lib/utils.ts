import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCompactCount(count: number): string {
  if (!Number.isFinite(count) || count < 0) return '0';
  if (count <= 9999) return count.toLocaleString('en-US');
  if (count < 1_000_000) {
    const k = count / 1000;
    return k >= 100 ? `${Math.round(k)}k` : `${Number(k.toFixed(1))}k`;
  }
  const m = count / 1_000_000;
  return m >= 100 ? `${Math.round(m)}M` : `${Number(m.toFixed(1))}M`;
}
