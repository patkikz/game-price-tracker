import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ensureStoresSynced, recordGamePriceSnapshots } from "@/lib/cheapshark";

const createGameSchema = z.object({
  cheapSharkId: z.string().min(1),
  title: z.string().min(1),
  thumb: z.string().url().or(z.string().min(1)),
  steamAppId: z.string().nullable().optional(),
  targetPrice: z.number().nonnegative().nullable().optional(),
});

export async function GET() {
  try {
    const [games, storeMap] = await Promise.all([
      prisma.game.findMany({
        orderBy: { updatedAt: "desc" },
        include: {
          snapshots: {
            orderBy: { recordedAt: "desc" },
          },
        },
      }),
      ensureStoresSynced(),
    ]);

    const enriched = games.map((game) => {
      // Latest snapshot per store
      const latestByStore = new Map<string, (typeof game.snapshots)[number]>();
      for (const snap of game.snapshots) {
        if (!latestByStore.has(snap.storeId)) {
          latestByStore.set(snap.storeId, snap);
        }
      }

      const currentDeals = Array.from(latestByStore.values())
        .sort((a, b) => a.price - b.price)
        .map((deal) => ({
          ...deal,
          storeIconUrl: storeMap.get(deal.storeId)?.iconUrl ?? "",
        }));

      const lowestDeal = currentDeals[0] ?? null;
      const allTimeLowestTracked =
        game.snapshots.length > 0
          ? Math.min(...game.snapshots.map((s) => s.price))
          : null;

      const savingsPercent =
        lowestDeal && lowestDeal.retailPrice > 0
          ? Math.round(
              ((lowestDeal.retailPrice - lowestDeal.price) /
                lowestDeal.retailPrice) *
                100
            )
          : 0;

      const targetMet =
        game.targetPrice !== null &&
        lowestDeal !== null &&
        lowestDeal.price <= game.targetPrice;

      // Chronological lowest-price sparkline (last 12 timestamp buckets)
      const byMinute = new Map<string, { ts: number; price: number }>();
      for (const snap of game.snapshots) {
        const key = snap.recordedAt.toISOString().slice(0, 16);
        const existing = byMinute.get(key);
        if (!existing || snap.price < existing.price) {
          byMinute.set(key, {
            ts: snap.recordedAt.getTime(),
            price: snap.price,
          });
        }
      }
      const sparkline = Array.from(byMinute.values())
        .sort((a, b) => a.ts - b.ts)
        .slice(-12)
        .map((point) => point.price);

      return {
        id: game.id,
        cheapSharkId: game.cheapSharkId,
        steamAppId: game.steamAppId,
        title: game.title,
        thumb: game.thumb,
        targetPrice: game.targetPrice,
        createdAt: game.createdAt,
        updatedAt: game.updatedAt,
        lowestPrice: lowestDeal?.price ?? null,
        retailPrice: lowestDeal?.retailPrice ?? null,
        lowestStoreName: lowestDeal?.storeName ?? null,
        lowestDealUrl: lowestDeal?.dealUrl ?? null,
        savingsPercent,
        targetMet,
        allTimeLowestTracked,
        storeCount: currentDeals.length,
        snapshotCount: game.snapshots.length,
        sparkline,
        currentDeals,
      };
    });

    return NextResponse.json({ games: enriched });
  } catch (error) {
    console.error("GET /api/games error:", error);
    return NextResponse.json(
      { error: "Failed to load tracked games" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createGameSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid game payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { cheapSharkId, title, thumb, steamAppId, targetPrice } = parsed.data;

    const existing = await prisma.game.findUnique({
      where: { cheapSharkId },
    });

    if (existing) {
      return NextResponse.json(
        { game: existing, alreadyTracked: true },
        { status: 200 }
      );
    }

    const game = await prisma.game.create({
      data: {
        cheapSharkId,
        title,
        thumb,
        steamAppId: steamAppId ?? null,
        targetPrice: targetPrice ?? null,
      },
    });

    try {
      await recordGamePriceSnapshots(game.id, game.cheapSharkId);
    } catch (snapError) {
      console.error("Initial snapshot error:", snapError);
    }

    return NextResponse.json({ game, alreadyTracked: false }, { status: 201 });
  } catch (error) {
    console.error("POST /api/games error:", error);
    return NextResponse.json(
      { error: "Failed to track game" },
      { status: 500 }
    );
  }
}
