import type { SteamRegionalPrice } from "@/lib/currency";

interface SteamCacheEntry {
  value: SteamRegionalPrice | null;
  expiresAt: number;
}

interface SteamAppDetailsEntry {
  success?: boolean;
  data?:
    | {
        price_overview?: {
          currency?: string;
          initial?: number;
          final?: number;
          discount_percent?: number;
          initial_formatted?: string;
          final_formatted?: string;
        };
      }
    | unknown[];
}

const STEAM_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const CHUNK_SIZE = 20;

const steamPriceCache = new Map<string, SteamCacheEntry>();

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export async function getSteamRegionalPrices(
  steamCC: string,
  rawAppIds: string[]
): Promise<Record<string, SteamRegionalPrice>> {
  const cc = steamCC.toLowerCase();
  const uniqueIds = Array.from(
    new Set(rawAppIds.map((id) => id.trim()).filter((id) => /^\d+$/.test(id)))
  );

  if (uniqueIds.length === 0) {
    return {};
  }

  const now = Date.now();
  const results: Record<string, SteamRegionalPrice> = {};
  const uncachedIds: string[] = [];

  for (const appId of uniqueIds) {
    const key = `${cc}:${appId}`;
    const cached = steamPriceCache.get(key);
    if (cached && now < cached.expiresAt) {
      if (cached.value) {
        results[appId] = cached.value;
      }
    } else {
      uncachedIds.push(appId);
    }
  }

  const chunks = chunkArray(uncachedIds, CHUNK_SIZE);

  for (const chunk of chunks) {
    const url = `https://store.steampowered.com/api/appdetails?appids=${chunk.join(",")}&cc=${encodeURIComponent(cc)}&filters=price_overview`;
    try {
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "GamePriceTracker/1.0 (local-nextjs-app)",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        console.warn(`Steam appdetails returned HTTP ${res.status} for cc=${cc}`);
        continue;
      }

      const payload = (await res.json()) as Record<string, SteamAppDetailsEntry>;
      const expiresAt = Date.now() + STEAM_CACHE_TTL_MS;

      for (const appId of chunk) {
        const entry = payload?.[appId];
        const data = entry?.success === true && entry.data && !Array.isArray(entry.data)
          ? entry.data
          : null;
        const overview = data?.price_overview;

        if (
          overview &&
          typeof overview.final === "number" &&
          typeof overview.initial === "number" &&
          typeof overview.currency === "string" &&
          typeof overview.final_formatted === "string"
        ) {
          const parsed: SteamRegionalPrice = {
            appId,
            steamCC: cc,
            currency: overview.currency,
            price: overview.final / 100,
            retailPrice: overview.initial / 100,
            discountPercent:
              typeof overview.discount_percent === "number"
                ? overview.discount_percent
                : 0,
            formatted: overview.final_formatted,
            retailFormatted:
              typeof overview.initial_formatted === "string" &&
              overview.initial_formatted.length > 0
                ? overview.initial_formatted
                : overview.final_formatted,
          };
          steamPriceCache.set(`${cc}:${appId}`, { value: parsed, expiresAt });
          results[appId] = parsed;
        } else {
          steamPriceCache.set(`${cc}:${appId}`, { value: null, expiresAt });
        }
      }
    } catch (err) {
      console.warn(`Steam regional pricing fetch failed for cc=${cc}:`, err);
    }
  }

  return results;
}
