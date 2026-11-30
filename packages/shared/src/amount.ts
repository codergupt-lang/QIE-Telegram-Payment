import { formatUnits, parseUnits } from "viem";

const DECIMAL = /^\d+(\.\d+)?$/;

/** Parse a user-typed decimal amount into base units. Returns null if invalid or zero. */
export function parseAmount(input: string, decimals: number): bigint | null {
  const s = input.trim().replace(/,/g, "");
  if (!DECIMAL.test(s)) return null;
  const frac = s.split(".")[1];
  if (frac && frac.length > decimals) return null;
  const v = parseUnits(s, decimals);
  return v > 0n ? v : null;
}

/** Format base units for display, trimming trailing zeros and capping fraction digits. */
export function formatAmount(units: bigint, decimals: number, maxFraction = 6): string {
  const [int, frac = ""] = formatUnits(units, decimals).split(".");
  const f = frac.slice(0, maxFraction).replace(/0+$/, "");
  const intGrouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return f ? `${intGrouped}.${f}` : intGrouped;
}
