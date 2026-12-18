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

export async function searchCheapSharkGames(
  query: string,
  limit = 12
): Promise<CheapSharkSearchResult[]> {
  const params = new URLSearchParams({
    title: query,
    limit: String(limit),
  });
  return fetchCheapShark<CheapSharkSearchResult[]>(`/games?${params.toString()}`);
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
