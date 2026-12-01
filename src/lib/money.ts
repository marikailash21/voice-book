export const IST_OFFSET_MINUTES = 330;

/** Format integer paise as an Indian rupee string. */
export function formatMoney(paise: number, opts?: { compact?: boolean }): string {
  const rupees = (paise ?? 0) / 100;
  if (opts?.compact && Math.abs(rupees) >= 100000) {
    return `₹${(rupees / 100000).toFixed(2)}L`;
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

/** Show fine-grained gram/ml rates as paise without losing fractional paise. */
export function formatUnitRate(paise: number, unit: string): string {
  if (unit === "g" || unit === "ml") {
    const value = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(paise);
    return `${value} paise/${unit}`;
  }
  return `${formatMoney(paise)}/${unit}`;
}

/** "₹37.50" / "37.5" / "37" -> 3750 paise */
export function toPaise(input: string | number): number {
  const value = typeof input === "number" ? input : Number(String(input).replace(/[^0-9.\-]/g, ""));
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatQty(qty: number): string {
  const rounded = Math.round(qty * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

/** Start/end of an IST day range, `days` back from today inclusive. */
export function istRange(days: number): { from: Date; to: Date } {
  const now = new Date();
  const ist = new Date(now.getTime() + IST_OFFSET_MINUTES * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const d = ist.getUTCDate();

  const startUtc = Date.UTC(y, m, d - (days - 1), 0, 0, 0) - IST_OFFSET_MINUTES * 60 * 1000;
  const endUtc = Date.UTC(y, m, d + 1, 0, 0, 0) - IST_OFFSET_MINUTES * 60 * 1000;
  return { from: new Date(startUtc), to: new Date(endUtc) };
}

export function formatDate(value: string | Date, lang: "ta" | "en"): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(lang === "ta" ? "ta-IN" : "en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export function formatTime(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(date);
}
