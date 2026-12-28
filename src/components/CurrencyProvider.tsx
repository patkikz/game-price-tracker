"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  DEFAULT_REGION_CODE,
  REGIONS,
  convertLocalToUsd,
  convertUsdToLocal,
  detectPreferredRegionCode,
  formatCurrency,
  formatUsdAsLocal,
  getCurrencySymbol,
  getFallbackRates,
  getRegionByCode,
  type RegionConfig,
  type SteamRegionalPrice,
} from "@/lib/currency";

const STORAGE_KEY = "gpt:regionCode";
const VALID_REGION_CODES = new Set<string>(REGIONS.map((r) => r.code));
const listeners = new Set<() => void>();
let cachedDetectedCode: string | null = null;

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function getServerSnapshot(): string {
  return DEFAULT_REGION_CODE;
}

function getClientSnapshot(): string {
  if (typeof window === "undefined") {
    return DEFAULT_REGION_CODE;
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)?.toUpperCase();
    if (stored && VALID_REGION_CODES.has(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }

  if (cachedDetectedCode === null) {
    cachedDetectedCode = detectPreferredRegionCode();
  }
  return cachedDetectedCode;
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      callback();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    listeners.delete(callback);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function writeRegionCode(code: string) {
  const normalized = code.toUpperCase();
  const validCode = VALID_REGION_CODES.has(normalized)
    ? normalized
    : DEFAULT_REGION_CODE;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, validCode);
    }
  } catch {
    // Ignore storage access errors
  }
  cachedDetectedCode = validCode;
  notifyListeners();
}

interface CurrencyContextValue {
  region: RegionConfig;
  regionCode: string;
  setRegionCode: (code: string) => void;
  regions: readonly RegionConfig[];
  rate: number;
  ratesSource: "live" | "fallback";
  ratesUpdatedAt: string | null;
  currencySymbol: string;
  isUsd: boolean;
  usdToLocal: (usdAmount: number) => number;
  localToUsd: (localAmount: number) => number;
  formatUsd: (usdAmount: number, options?: { compact?: boolean }) => string;
  formatLocal: (localAmount: number, options?: { compact?: boolean }) => string;
  getSteamPrice: (steamAppId: string | null | undefined) => SteamRegionalPrice | null;
  fetchSteamPricesForAppIds: (
    appIds: (string | null | undefined)[]
  ) => Promise<void>;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const regionCode = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  const [rates, setRates] = useState<Record<string, number>>(() =>
    getFallbackRates()
  );
  const [ratesSource, setRatesSource] = useState<"live" | "fallback">("fallback");
  const [ratesUpdatedAt, setRatesUpdatedAt] = useState<string | null>(null);
  const [steamPrices, setSteamPrices] = useState<
    Record<string, SteamRegionalPrice>
  >({});
  const requestedSteamKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    fetch("/api/exchange-rates")
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          rates?: Record<string, number>;
          source?: "live" | "fallback";
          updatedAt?: string;
        };
      })
      .then((data) => {
        if (!active || !data?.rates) return;
        setRates((prev) => ({ ...prev, ...data.rates }));
        setRatesSource(data.source === "live" ? "live" : "fallback");
        setRatesUpdatedAt(data.updatedAt ?? null);
      })
      .catch(() => {
        // Keep fallback rates silently on network failure
      });

    return () => {
      active = false;
    };
  }, []);

  const region = useMemo(() => getRegionByCode(regionCode), [regionCode]);
  const isUsd = region.currency === "USD";
  const rate = isUsd ? 1 : (rates[region.currency] ?? region.fallbackRate);
  const currencySymbol = useMemo(() => getCurrencySymbol(region), [region]);

  const setRegionCode = useCallback((code: string) => {
    writeRegionCode(code);
  }, []);

  const usdToLocal = useCallback(
    (usdAmount: number) => convertUsdToLocal(usdAmount, rate),
    [rate]
  );

  const localToUsd = useCallback(
    (localAmount: number) => convertLocalToUsd(localAmount, rate),
    [rate]
  );

  const formatUsd = useCallback(
    (usdAmount: number, options?: { compact?: boolean }) =>
      formatUsdAsLocal(usdAmount, region, rate, options),
    [region, rate]
  );

  const formatLocal = useCallback(
    (localAmount: number, options?: { compact?: boolean }) =>
      formatCurrency(localAmount, region, options),
    [region]
  );

  const getSteamPrice = useCallback(
    (steamAppId: string | null | undefined): SteamRegionalPrice | null => {
      if (!steamAppId) return null;
      const key = `${region.steamCC}:${steamAppId.trim()}`;
      return steamPrices[key] ?? null;
    },
    [region.steamCC, steamPrices]
  );

  const fetchSteamPricesForAppIds = useCallback(
    async (appIds: (string | null | undefined)[]) => {
      const cc = region.steamCC;
      const toFetch: string[] = [];
      const seenInBatch = new Set<string>();

      for (const rawId of appIds) {
        if (!rawId) continue;
        const id = rawId.trim();
        if (!/^\d+$/.test(id) || seenInBatch.has(id)) continue;
        seenInBatch.add(id);

        const key = `${cc}:${id}`;
        if (!requestedSteamKeysRef.current.has(key)) {
          requestedSteamKeysRef.current.add(key);
          toFetch.push(id);
        }
      }

      if (toFetch.length === 0) return;

      try {
        // Respect API cap of 40 IDs per request
        for (let i = 0; i < toFetch.length; i += 40) {
          const batch = toFetch.slice(i, i + 40);
          const res = await fetch(
            `/api/steam-prices?cc=${encodeURIComponent(cc)}&appIds=${batch.join(",")}`
          );
          if (!res.ok) continue;
          const data = (await res.json()) as {
            cc?: string;
            prices?: Record<string, SteamRegionalPrice>;
          };
          if (!data.prices) continue;

          const entries = Object.entries(data.prices);
          if (entries.length === 0) continue;

          setSteamPrices((prev) => {
            const next = { ...prev };
            for (const [appId, price] of entries) {
              next[`${cc}:${appId}`] = price;
            }
            return next;
          });
        }
      } catch {
        // Degrade gracefully to FX-converted USD prices
      }
    },
    [region.steamCC]
  );

  const value = useMemo<CurrencyContextValue>(
    () => ({
      region,
      regionCode: region.code,
      setRegionCode,
      regions: REGIONS,
      rate,
      ratesSource,
      ratesUpdatedAt,
      currencySymbol,
      isUsd,
      usdToLocal,
      localToUsd,
      formatUsd,
      formatLocal,
      getSteamPrice,
      fetchSteamPricesForAppIds,
    }),
    [
      region,
      setRegionCode,
      rate,
      ratesSource,
      ratesUpdatedAt,
      currencySymbol,
      isUsd,
      usdToLocal,
      localToUsd,
      formatUsd,
      formatLocal,
      getSteamPrice,
      fetchSteamPricesForAppIds,
    ]
  );

  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    throw new Error("useCurrency must be used within a CurrencyProvider");
  }
  return ctx;
}
