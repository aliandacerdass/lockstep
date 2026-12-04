const USDC_DECIMALS = 6;
const UNIT = 10n ** BigInt(USDC_DECIMALS);

const group = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Exact USDC formatting from 6-decimal base units: 2 decimals, half-up, thousands separators. */
export function formatUsdc(value: bigint): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const cents = (abs * 100n + UNIT / 2n) / UNIT;
  const whole = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, "0");
  return `${negative ? "−" : ""}${group(whole.toString())}.${frac}`;
}

/** Same as formatUsdc but for plain numbers already in USDC (used by the stress test). */
export function formatUsdcNumber(value: number): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatPct(ratio: number | null, digits = 1): string {
  if (ratio === null || !Number.isFinite(ratio)) return "–";
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function formatInt(value: bigint | number): string {
  return group(value.toString());
}

export function shortHex(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 2) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

/** Parse a decimal USDC string ("12.5") into base units; null if invalid. */
export function parseUsdc(input: string): bigint | null {
  const s = input.trim();
  if (!/^\d+(\.\d{0,6})?$/.test(s)) return null;
  const [whole = "0", frac = ""] = s.split(".");
  return BigInt(whole) * UNIT + BigInt(frac.padEnd(USDC_DECIMALS, "0"));
}

/** Plain-input form of a base-unit amount, e.g. 60300210n -> "60.30021". */
export function usdcToInput(value: bigint): string {
  const whole = value / UNIT;
  const frac = (value % UNIT).toString().padStart(USDC_DECIMALS, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export function timeAgo(unixSeconds: number, now: number): string {
  if (!unixSeconds) return "never";
  const d = now - unixSeconds;
  if (d < 0) return "just now";
  return `${formatDuration(d)} ago`;
}

export function formatUtc(unixSeconds: number): string {
  if (!unixSeconds) return "–";
  return `${new Date(unixSeconds * 1000).toISOString().replace("T", " ").slice(0, 19)} UTC`;
}
