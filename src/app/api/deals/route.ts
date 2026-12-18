import { NextResponse } from "next/server";
import { connection } from "next/server";
import {
  ensureStoresSynced,
  getCheapSharkDeals,
  getDealRedirectUrl,
} from "@/lib/cheapshark";
import { prisma } from "@/lib/db";

export async function GET() {
  await connection();
  try {
    const [deals, storeMap, trackedGames] = await Promise.all([
      getCheapSharkDeals(12),
      ensureStoresSynced(),
      prisma.game.findMany({
        select: { id: true, cheapSharkId: true },
      }),
    ]);

    const trackedMap = new Map(trackedGames.map((g) => [g.cheapSharkId, g.id]));

    return NextResponse.json({
      deals: deals.map((deal) => {
        const store = storeMap.get(deal.storeID);
        return {
          ...deal,
          storeName: store?.name ?? `Store #${deal.storeID}`,
          storeIconUrl: store?.iconUrl ?? "",
          dealUrl: getDealRedirectUrl(deal.dealID),
          trackedGameId: trackedMap.get(deal.gameID) ?? null,
        };
      }),
    });
  } catch (error) {
    console.error("Deals fetch error:", error);
    return NextResponse.json(
      { error: "Failed to load featured deals" },
      { status: 502 }
    );
  }
}
