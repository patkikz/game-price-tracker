export interface RegionConfig {
  code: string;
  name: string;
  currency: string;
  steamCC: string;
  locale: string;
  zeroDecimal?: boolean;
  fallbackRate: number;
}

export interface SteamRegionalPrice {
  appId: string;
  steamCC: string;
  currency: string;
  price: number;
  retailPrice: number;
  discountPercent: number;
  formatted: string;
  retailFormatted: string;
}

export const DEFAULT_REGION_CODE = "US";

export const REGIONS: readonly RegionConfig[] = [
  { code: "US", name: "United States", currency: "USD", steamCC: "us", locale: "en-US", fallbackRate: 1 },
  { code: "EU", name: "Eurozone", currency: "EUR", steamCC: "de", locale: "de-DE", fallbackRate: 0.92 },
  { code: "GB", name: "United Kingdom", currency: "GBP", steamCC: "gb", locale: "en-GB", fallbackRate: 0.79 },
  { code: "JP", name: "Japan", currency: "JPY", steamCC: "jp", locale: "ja-JP", zeroDecimal: true, fallbackRate: 155 },
  { code: "CA", name: "Canada", currency: "CAD", steamCC: "ca", locale: "en-CA", fallbackRate: 1.38 },
  { code: "AU", name: "Australia", currency: "AUD", steamCC: "au", locale: "en-AU", fallbackRate: 1.54 },
  { code: "PH", name: "Philippines", currency: "PHP", steamCC: "ph", locale: "en-PH", fallbackRate: 58 },
  { code: "SG", name: "Singapore", currency: "SGD", steamCC: "sg", locale: "en-SG", fallbackRate: 1.34 },
  { code: "MY", name: "Malaysia", currency: "MYR", steamCC: "my", locale: "ms-MY", fallbackRate: 4.45 },
  { code: "ID", name: "Indonesia", currency: "IDR", steamCC: "id", locale: "id-ID", zeroDecimal: true, fallbackRate: 16000 },
  { code: "TH", name: "Thailand", currency: "THB", steamCC: "th", locale: "th-TH", fallbackRate: 34.5 },
  { code: "VN", name: "Vietnam", currency: "VND", steamCC: "vn", locale: "vi-VN", zeroDecimal: true, fallbackRate: 25400 },
  { code: "BR", name: "Brazil", currency: "BRL", steamCC: "br", locale: "pt-BR", fallbackRate: 5.8 },
  { code: "IN", name: "India", currency: "INR", steamCC: "in", locale: "en-IN", fallbackRate: 84.5 },
  { code: "KR", name: "South Korea", currency: "KRW", steamCC: "kr", locale: "ko-KR", zeroDecimal: true, fallbackRate: 1400 },
  { code: "CN", name: "China", currency: "CNY", steamCC: "cn", locale: "zh-CN", fallbackRate: 7.25 },
  { code: "TW", name: "Taiwan", currency: "TWD", steamCC: "tw", locale: "zh-TW", fallbackRate: 32.5 },
  { code: "HK", name: "Hong Kong", currency: "HKD", steamCC: "hk", locale: "zh-HK", fallbackRate: 7.78 },
  { code: "PL", name: "Poland", currency: "PLN", steamCC: "pl", locale: "pl-PL", fallbackRate: 4.05 },
  { code: "MX", name: "Mexico", currency: "MXN", steamCC: "mx", locale: "es-MX", fallbackRate: 20.2 },
  { code: "NZ", name: "New Zealand", currency: "NZD", steamCC: "nz", locale: "en-NZ", fallbackRate: 1.68 },
  { code: "CH", name: "Switzerland", currency: "CHF", steamCC: "ch", locale: "de-CH", fallbackRate: 0.88 },
  { code: "NO", name: "Norway", currency: "NOK", steamCC: "no", locale: "nb-NO", fallbackRate: 11.0 },
  { code: "SE", name: "Sweden", currency: "SEK", steamCC: "se", locale: "sv-SE", fallbackRate: 10.8 },
] as const;

const REGION_BY_CODE = new Map<string, RegionConfig>(
  REGIONS.map((region) => [region.code, region])
);

const VALID_STEAM_CCS = new Set<string>(REGIONS.map((region) => region.steamCC));

const EUROZONE_COUNTRIES = new Set<string>([
  "DE", "FR", "ES", "IT", "NL", "BE", "AT", "PT", "FI", "IE",
  "GR", "SK", "SI", "EE", "LV", "LT", "LU", "MT", "CY", "HR",
]);

const TIMEZONE_TO_REGION: Record<string, string> = {
  "Asia/Manila": "PH",
  "Asia/Singapore": "SG",
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Kuching": "MY",
  "Asia/Jakarta": "ID",
  "Asia/Makassar": "ID",
  "Asia/Jayapura": "ID",
  "Asia/Pontianak": "ID",
  "Asia/Bangkok": "TH",
  "Asia/Ho_Chi_Minh": "VN",
  "Asia/Saigon": "VN",
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Asia/Shanghai": "CN",
  "Asia/Chongqing": "CN",
  "Asia/Urumqi": "CN",
  "Asia/Harbin": "CN",
  "Asia/Taipei": "TW",
  "Asia/Hong_Kong": "HK",
  "Asia/Kolkata": "IN",
  "Asia/Calcutta": "IN",
  "Europe/London": "GB",
  "Europe/Warsaw": "PL",
  "Europe/Zurich": "CH",
  "Europe/Oslo": "NO",
  "Europe/Stockholm": "SE",
  "Europe/Berlin": "EU",
  "Europe/Paris": "EU",
  "Europe/Madrid": "EU",
  "Europe/Rome": "EU",
  "Europe/Amsterdam": "EU",
  "Europe/Brussels": "EU",
  "Europe/Vienna": "EU",
  "Europe/Lisbon": "EU",
  "Europe/Helsinki": "EU",
  "Europe/Dublin": "EU",
  "Europe/Athens": "EU",
  "Europe/Bratislava": "EU",
  "Europe/Ljubljana": "EU",
  "Europe/Tallinn": "EU",
  "Europe/Riga": "EU",
  "Europe/Vilnius": "EU",
  "Europe/Luxembourg": "EU",
  "Europe/Malta": "EU",
  "Europe/Zagreb": "EU",
  "Pacific/Auckland": "NZ",
  "America/Sao_Paulo": "BR",
  "America/Fortaleza": "BR",
  "America/Recife": "BR",
  "America/Manaus": "BR",
  "America/Mexico_City": "MX",
  "America/Monterrey": "MX",
  "America/Tijuana": "MX",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/Edmonton": "CA",
  "America/Winnipeg": "CA",
  "America/Halifax": "CA",
  "America/Montreal": "CA",
};

const LANGUAGE_TO_REGION: Record<string, string> = {
  ja: "JP",
  ko: "KR",
  pl: "PL",
  vi: "VN",
  th: "TH",
  id: "ID",
  ms: "MY",
  pt: "BR",
  de: "EU",
  fr: "EU",
  it: "EU",
  nl: "EU",
  fi: "EU",
  el: "EU",
  zh: "CN",
};

export function getRegionByCode(code: string): RegionConfig {
  return REGION_BY_CODE.get(code.toUpperCase()) ?? REGION_BY_CODE.get(DEFAULT_REGION_CODE)!;
}

export function isValidSteamCC(cc: string): boolean {
  return VALID_STEAM_CCS.has(cc.toLowerCase());
}

export function getFallbackRates(): Record<string, number> {
  const rates: Record<string, number> = {};
  for (const region of REGIONS) {
    rates[region.currency] = region.fallbackRate;
  }
  return rates;
}

export function detectPreferredRegionCode(): string {
  if (typeof window === "undefined") {
    return DEFAULT_REGION_CODE;
  }

  const languages =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : [];

  // 1. Check explicit region subtags in browser languages (e.g. en-PH, de-DE)
  for (const lang of languages) {
    const parts = lang.split(/[-_]/);
    if (parts.length >= 2) {
      const country = parts[parts.length - 1].toUpperCase();
      if (country === "US") continue;
      if (REGION_BY_CODE.has(country)) {
        return country;
      }
      if (EUROZONE_COUNTRIES.has(country)) {
        return "EU";
      }
    }
  }

  // 2. Check resolved timezone
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) {
      if (tz in TIMEZONE_TO_REGION) {
        return TIMEZONE_TO_REGION[tz];
      }
      if (tz.startsWith("Australia/")) {
        return "AU";
      }
    }
  } catch {
    // Ignore Intl errors and fall back to language hints
  }

  // 3. Fallback to language-only hints
  for (const lang of languages) {
    const base = lang.split(/[-_]/)[0].toLowerCase();
    if (base in LANGUAGE_TO_REGION) {
      return LANGUAGE_TO_REGION[base];
    }
  }

  return DEFAULT_REGION_CODE;
}

export function convertUsdToLocal(usdAmount: number, rate: number): number {
  if (!Number.isFinite(usdAmount)) return 0;
  if (!Number.isFinite(rate) || rate <= 0) return usdAmount;
  return usdAmount * rate;
}

export function convertLocalToUsd(localAmount: number, rate: number): number {
  if (!Number.isFinite(localAmount)) return 0;
  if (!Number.isFinite(rate) || rate <= 0) return localAmount;
  return localAmount / rate;
}

export function formatCurrency(
  amount: number,
  region: RegionConfig,
  options?: { compact?: boolean }
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const compact = options?.compact ?? false;

  if (compact) {
    const abs = Math.abs(safeAmount);
    try {
      return new Intl.NumberFormat(region.locale, {
        style: "currency",
        currency: region.currency,
        notation: abs >= 10000 ? "compact" : "standard",
        maximumFractionDigits:
          abs >= 10000 ? 1 : region.zeroDecimal || Number.isInteger(safeAmount) ? 0 : 2,
        minimumFractionDigits: 0,
      }).format(safeAmount);
    } catch {
      return `${region.currency} ${Math.round(safeAmount)}`;
    }
  }

  const digits = region.zeroDecimal ? 0 : 2;
  try {
    return new Intl.NumberFormat(region.locale, {
      style: "currency",
      currency: region.currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(safeAmount);
  } catch {
    return `${region.currency} ${safeAmount.toFixed(digits)}`;
  }
}

export function formatUsdAsLocal(
  usdAmount: number,
  region: RegionConfig,
  rate: number,
  options?: { compact?: boolean }
): string {
  return formatCurrency(convertUsdToLocal(usdAmount, rate), region, options);
}

export function formatUsdExact(usdAmount: number): string {
  const safe = Number.isFinite(usdAmount) ? usdAmount : 0;
  return `$${safe.toFixed(2)} USD`;
}

export function getCurrencySymbol(region: RegionConfig): string {
  try {
    const parts = new Intl.NumberFormat(region.locale, {
      style: "currency",
      currency: region.currency,
    }).formatToParts(0);
    const symbolPart = parts.find((part) => part.type === "currency");
    return symbolPart?.value ?? region.currency;
  } catch {
    return region.currency;
  }
}
