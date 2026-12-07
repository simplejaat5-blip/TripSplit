/**
 * Money helpers. Every amount in the app is an INTEGER number of minor units
 * (paise / cents). Floating point is never used for arithmetic.
 */
export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD", "JPY"];

/** Parse user input ("1,234.5", 99, "7") into integer minor units. Throws on bad input. */
export function toMinorUnits(value) {
  const raw = String(value ?? "").trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error("Enter a valid amount with at most 2 decimals.");
  }
  const [major, frac = ""] = raw.split(".");
  return parseInt(major, 10) * 100 + parseInt((frac + "00").slice(0, 2), 10);
}

/** Minor units -> plain decimal string for inputs ("1234.50"). */
export function fromMinorUnits(minor) {
  const n = Math.trunc(Number(minor) || 0);
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function formatMoney(minor, currency = "INR") {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
      minimumFractionDigits: Number(minor) % 100 === 0 ? 0 : 2
    }).format((Number(minor) || 0) / 100);
  } catch {
    return `${currency} ${fromMinorUnits(minor)}`;
  }
}
