import { prisma } from "@/lib/db";

const CHEAPSHARK_BASE_URL = "https://www.cheapshark.com/api/1.0";

export interface CheapSharkSearchResult {
  gameID: string;
  steamAppID: string | null;
  cheapest: string;
  cheapestDealID: string;
  external: string;
  internalName: string;
  thumb: string;
}

export interface CheapSharkGameDeal {
  storeID: string;
  dealID: string;
  price: string;
  retailPrice: string;
  savings: string;
}

export interface CheapSharkGameDetail {
  info: {
    title: string;
    steamAppID: string | null;
    thumb: string;
  };
  cheapestPriceEver: {
    price: string;
    date: number;
  };
  deals: CheapSharkGameDeal[];
}

export interface CheapSharkStore {
  storeID: string;
  storeName: string;
  isActive: number;
  images: {
    banner: string;
    logo: string;
    icon: string;
  };
}

export interface CheapSharkDealItem {
  internalName: string;
  title: string;
  dealID: string;
  storeID: string;
  gameID: string;
  salePrice: string;
  normalPrice: string;
  isOnSale: string;
  savings: string;
  steamAppID: string | null;
  thumb: string;
}

async function fetchCheapShark<T>(path: string): Promise<T> {
  const res = await fetch(`${CHEAPSHARK_BASE_URL}${path}`, {
    headers: {
      Accept: "application/json",
      "User-Agent": "GamePriceTracker/1.0 (local-nextjs-app)",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `CheapShark API error (${res.status}) for ${path}${body ? `: ${body}` : ""}`
    );
  }

  return res.json() as Promise<T>;
}

const SEARCH_CACHE_TTL_MS = 2 * 60 * 1000;
const searchCache = new Map<
  string,
  { results: CheapSharkSearchResult[]; expiresAt: number }
>();

const NON_BASE_GAME_PATTERN =
  /\b(dlc|soundtrack|ost|artbook|art book|season pass|expansion pass|expansion|bundle|interactive map|strategy guide|upgrade pack|starter pack|booster pack|skin pack|costume pack|weapon pack|map pack|character pack|voice pack|music pack|digital artbook|supporter pack|demo|beta|test server|dedicated server|sdk|mod tools|benchmark|playtest)\b/i;

const NON_BASE_SUFFIX_PATTERN =
  /(\s+-\s+|\s*:\s*)(official\s+)?(soundtrack|ost|artbook|digital artbook|season pass|dlc)\b/i;

const EDITION_SUFFIX_PATTERN =
  /(\s*[:\-–—]?\s*\b(digital\s+deluxe|deluxe|ultimate|gold|complete|goty|game of the year|collector'?s|definitive|enhanced|standard|special)\s*(edition)?\b)+\s*$/i;

export function isLikelyBaseGame(title: string): boolean {
  const trimmed = title.trim();
  if (!trimmed) return false;
  if (NON_BASE_GAME_PATTERN.test(trimmed)) return false;
  if (NON_BASE_SUFFIX_PATTERN.test(trimmed)) return false;
  return true;
}

function normalizeBaseTitle(title: string): string {
  return title
    .replace(EDITION_SUFFIX_PATTERN, "")
    .replace(/[:\-–—\s]+$/, "")
    .trim()
    .toLowerCase();
}

function filterAndRankBaseGames(
  rawResults: CheapSharkSearchResult[],
  query: string,
  limit: number
): CheapSharkSearchResult[] {
  const baseCandidates = rawResults.filter((item) =>
    isLikelyBaseGame(item.external)
  );

  // Track exact base titles so redundant Deluxe/Gold/Ultimate editions can be dropped
  const exactBaseTitles = new Set(
    baseCandidates.map((item) => item.external.trim().toLowerCase())
  );

  const dedupedByBase = new Map<string, CheapSharkSearchResult>();
  for (const item of baseCandidates) {
    const rawLower = item.external.trim().toLowerCase();
    const baseKey = normalizeBaseTitle(item.external) || rawLower;
    const isEditionVariant = rawLower !== baseKey;

    if (isEditionVariant && exactBaseTitles.has(baseKey)) {
      continue;
    }

    const existing = dedupedByBase.get(baseKey);
    if (!existing) {
      dedupedByBase.set(baseKey, item);
    } else if (
      (!existing.steamAppID && item.steamAppID) ||
      (item.external.length < existing.external.length &&
        Boolean(item.steamAppID) === Boolean(existing.steamAppID))
    ) {
      dedupedByBase.set(baseKey, item);
    }
  }

  const queryLower = query.trim().toLowerCase();
  const queryTokens = queryLower.split(/\s+/).filter(Boolean);

  const scoreItem = (item: CheapSharkSearchResult): number => {
    const titleLower = item.external.trim().toLowerCase();
    let score = 0;
    if (titleLower === queryLower) score += 1000;
    else if (titleLower.startsWith(queryLower)) score += 400;
    else if (titleLower.includes(queryLower)) score += 200;

    if (
      queryTokens.length > 0 &&
      queryTokens.every((token) => titleLower.includes(token))
    ) {
      score += 150;
    }
    if (item.steamAppID) score += 50;
    score -= item.external.length * 0.5;
    return score;
  };

  return Array.from(dedupedByBase.values())
    .sort((a, b) => scoreItem(b) - scoreItem(a))
    .slice(0, limit);
}

export async function searchCheapSharkGames(
  query: string,
  limit = 12
): Promise<CheapSharkSearchResult[]> {
  const normalizedQuery = query.trim();
  const cacheKey = `${normalizedQuery.toLowerCase()}:${limit}`;
  const now = Date.now();
  const cached = searchCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.results;
  }

  const fetchLimit = Math.min(Math.max(limit * 3, 36), 60);
  const params = new URLSearchParams({
    title: normalizedQuery,
    limit: String(fetchLimit),
  });
  const rawResults = await fetchCheapShark<CheapSharkSearchResult[]>(
    `/games?${params.toString()}`
  );
  const filtered = filterAndRankBaseGames(rawResults, normalizedQuery, limit);

  if (searchCache.size >= 100) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(cacheKey, {
    results: filtered,
    expiresAt: now + SEARCH_CACHE_TTL_MS,
  });

  return filtered;
}

export async function getCheapSharkGameDetail(
  cheapSharkId: string
): Promise<CheapSharkGameDetail> {
  const params = new URLSearchParams({ id: cheapSharkId });
  return fetchCheapShark<CheapSharkGameDetail>(`/games?${params.toString()}`);
}

export async function getCheapSharkDeals(limit = 12): Promise<CheapSharkDealItem[]> {
  const params = new URLSearchParams({
    sortBy: "Deal Rating",
    pageSize: String(limit),
    onSale: "1",
  });
  return fetchCheapShark<CheapSharkDealItem[]>(`/deals?${params.toString()}`);
}

export function getDealRedirectUrl(dealId: string): string {
  return `https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(dealId)}`;
}

/**
 * Ensures Store rows exist in SQLite so we can resolve storeID -> storeName & iconUrl.
 * Refreshes from CheapShark only if the table is empty.
 */
export async function ensureStoresSynced(): Promise<Map<string, { name: string; iconUrl: string }>> {
  const existing = await prisma.store.findMany();
  if (existing.length > 0) {
    return new Map(
      existing.map((s) => [s.cheapSharkStoreId, { name: s.name, iconUrl: s.iconUrl }])
    );
  }

  const stores = await fetchCheapShark<CheapSharkStore[]>("/stores");
  for (const store of stores) {
    const iconUrl = store.images?.icon
      ? `https://www.cheapshark.com${store.images.icon}`
      : "";
    await prisma.store.upsert({
      where: { cheapSharkStoreId: store.storeID },
      update: {
        name: store.storeName,
        isActive: store.isActive === 1,
        iconUrl,
      },
      create: {
        cheapSharkStoreId: store.storeID,
        name: store.storeName,
        isActive: store.isActive === 1,
        iconUrl,
      },
    });
  }

  const synced = await prisma.store.findMany();
  return new Map(
    synced.map((s) => [s.cheapSharkStoreId, { name: s.name, iconUrl: s.iconUrl }])
  );
}

/**
 * Fetches latest deals for a tracked game from CheapShark and records PriceSnapshots.
 */
export async function recordGamePriceSnapshots(gameId: string, cheapSharkId: string) {
  const [detail, storeMap] = await Promise.all([
    getCheapSharkGameDetail(cheapSharkId),
    ensureStoresSynced(),
  ]);

  const now = new Date();
  const snapshotsData = detail.deals.map((deal) => {
    const price = Number.parseFloat(deal.price);
    const retailPrice = Number.parseFloat(deal.retailPrice);
    const storeInfo = storeMap.get(deal.storeID);
    return {
      gameId,
      storeId: deal.storeID,
      storeName: storeInfo?.name ?? `Store #${deal.storeID}`,
      price: Number.isFinite(price) ? price : 0,
      retailPrice: Number.isFinite(retailPrice) ? retailPrice : 0,
      isOnSale: price < retailPrice,
      dealUrl: getDealRedirectUrl(deal.dealID),
      recordedAt: now,
    };
  });

  if (snapshotsData.length > 0) {
    await prisma.priceSnapshot.createMany({
      data: snapshotsData,
    });
  }

  return {
    detail,
    recordedCount: snapshotsData.length,
  };
}
