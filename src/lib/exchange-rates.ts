import { REGIONS, getFallbackRates } from "@/lib/currency";

export interface ExchangeRatesResult {
  base: "USD";
  rates: Record<string, number>;
  updatedAt: string;
  source: "live" | "fallback";
}

interface CacheEntry {
  data: ExchangeRatesResult;
  expiresAt: number;
}

const LIVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FALLBACK_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

let cache: CacheEntry | null = null;

function mergeSupportedRates(rawRates: Record<string, unknown>): Record<string, number> {
  const fallback = getFallbackRates();
  const merged: Record<string, number> = { ...fallback, USD: 1 };

  for (const region of REGIONS) {
    if (region.currency === "USD") {
      merged.USD = 1;
      continue;
    }
    const candidate = rawRates[region.currency];
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0) {
      merged[region.currency] = candidate;
    }
  }

  return merged;
}

async function fetchOpenErApi(): Promise<ExchangeRatesResult> {
  const res = await fetch("https://open.er-api.com/v6/latest/USD", {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`open.er-api.com returned HTTP ${res.status}`);
  }
  const payload = (await res.json()) as {
    result?: string;
    rates?: Record<string, unknown>;
    time_last_update_utc?: string;
  };
  if (!payload.rates || typeof payload.rates !== "object") {
    throw new Error("open.er-api.com response missing rates");
  }

  return {
    base: "USD",
    rates: mergeSupportedRates(payload.rates),
    updatedAt: payload.time_last_update_utc
      ? new Date(payload.time_last_update_utc).toISOString()
      : new Date().toISOString(),
    source: "live",
  };
}

async function fetchFrankfurterApi(): Promise<ExchangeRatesResult> {
  const res = await fetch("https://api.frankfurter.dev/v1/latest?base=USD", {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`api.frankfurter.dev returned HTTP ${res.status}`);
  }
  const payload = (await res.json()) as {
    date?: string;
    rates?: Record<string, unknown>;
  };
  if (!payload.rates || typeof payload.rates !== "object") {
    throw new Error("api.frankfurter.dev response missing rates");
  }

  return {
    base: "USD",
    rates: mergeSupportedRates(payload.rates),
    updatedAt: payload.date
      ? new Date(`${payload.date}T00:00:00Z`).toISOString()
      : new Date().toISOString(),
    source: "live",
  };
}

export async function getExchangeRates(): Promise<ExchangeRatesResult> {
  const now = Date.now();
  if (cache && now < cache.expiresAt) {
    return cache.data;
  }

  try {
    const live = await fetchOpenErApi();
    cache = { data: live, expiresAt: now + LIVE_CACHE_TTL_MS };
    return live;
  } catch (primaryErr) {
    console.warn("Primary FX provider failed, trying fallback:", primaryErr);
  }

  try {
    const secondary = await fetchFrankfurterApi();
    cache = { data: secondary, expiresAt: now + LIVE_CACHE_TTL_MS };
    return secondary;
  } catch (secondaryErr) {
    console.warn("Secondary FX provider failed, using static fallback:", secondaryErr);
  }

  const fallback: ExchangeRatesResult = {
    base: "USD",
    rates: getFallbackRates(),
    updatedAt: new Date().toISOString(),
    source: "fallback",
  };
  cache = { data: fallback, expiresAt: now + FALLBACK_CACHE_TTL_MS };
  return fallback;
}
