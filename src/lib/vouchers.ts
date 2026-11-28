// Digitalni vaučeri (QR) — zajedničke pomoćne funkcije.
// Stranka dobija link /v/<token>, vozač ga skenira u svojoj aplikaciji (/vozac).

export type VoucherStatus = "active" | "redeemed" | "paid" | "cancelled" | "expired";

export interface DigitalVoucher {
  id: string;
  code: string;
  token: string;
  amount: number;
  campaign: string | null;
  recipient: string | null;
  note: string | null;
  expires_at: string | null;
  status: Exclude<VoucherStatus, "expired">;
  created_by: string | null;
  created_at: string;
  redeemed_at: string | null;
  redeemed_by: string | null;
  paid_at: string | null;
  paid_cash_entry_id: string | null;
  cancelled_at: string | null;
}

export const STATUS_LABEL: Record<VoucherStatus, string> = {
  active: "Aktivan", redeemed: "Iskorišćen — čeka isplatu", paid: "Isplaćen vozaču", cancelled: "Poništen", expired: "Istekao",
};
export const STATUS_CLASS: Record<VoucherStatus, string> = {
  active: "bg-green-100 text-green-800 border-green-200",
  redeemed: "bg-amber-100 text-amber-800 border-amber-200",
  paid: "bg-blue-100 text-blue-800 border-blue-200",
  cancelled: "bg-gray-100 text-gray-600 border-gray-200",
  expired: "bg-red-100 text-red-700 border-red-200",
};

// Stvarni status za prikaz (aktivan kojem je prošao rok = istekao)
export function effectiveStatus(v: Pick<DigitalVoucher, "status" | "expires_at">): VoucherStatus {
  if (v.status === "active" && v.expires_at && v.expires_at < new Date().toISOString().slice(0, 10)) return "expired";
  return v.status;
}

const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
export function newToken(): string {
  return hex(crypto.getRandomValues(new Uint8Array(16)));   // 32 hex znaka — tajni deo linka
}
// Kratka oznaka za ljude (bez 0/O/1/I/L da se ne mešaju)
const ALPHA = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export function newCode(prefix = "VIP"): string {
  const r = crypto.getRandomValues(new Uint8Array(6));
  return `${prefix}-${Array.from(r, b => ALPHA[b % ALPHA.length]).join("")}`;
}
export function newDriverCode(): string {
  const r = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(r, b => ALPHA[b % ALPHA.length]).join("");
}

export const voucherUrl = (token: string) => `${window.location.origin}/v/${token}`;
export const driverPortalUrl = (code: string) => `${window.location.origin}/vozac?k=${code}`;

// Iz skeniranog teksta (link ili sam token) izvuci token
export function parseVoucherToken(text: string): string | null {
  const t = text.trim();
  const m = /\/v\/([a-f0-9]{32})/i.exec(t) ?? /^([a-f0-9]{32})$/i.exec(t);
  return m ? m[1].toLowerCase() : null;
}

// WhatsApp deljenje (telefon opciono, u formatu 06x... ili +381...)
export function whatsappUrl(text: string, phone?: string | null): string {
  let p = (phone || "").replace(/[^\d+]/g, "");
  if (p.startsWith("0")) p = "381" + p.slice(1);
  p = p.replace(/^\+/, "");
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export const fmtRsd = (n: number) => `${Math.round(n).toLocaleString("sr-RS")} RSD`;

// Lokalno zapamćen kod vozača (njegova aplikacija na telefonu)
const DRIVER_KEY = "vip_driver_code";
export function getSavedDriverCode(): string | null {
  try { return localStorage.getItem(DRIVER_KEY); } catch { return null; }
}
export function saveDriverCode(code: string | null) {
  try { code ? localStorage.setItem(DRIVER_KEY, code) : localStorage.removeItem(DRIVER_KEY); } catch { /* privatni prozor */ }
}

export const REDEEM_MESSAGES: Record<string, string> = {
  used: "Vaučer je već iskorišćen",
  expired: "Vaučeru je istekao rok",
  cancelled: "Vaučer je poništen",
  not_found: "Vaučer ne postoji",
  driver: "Vozač nije prepoznat — prijavi se ponovo svojim kodom",
};
