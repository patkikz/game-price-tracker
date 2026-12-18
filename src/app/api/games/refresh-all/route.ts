import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { recordGamePriceSnapshots } from "@/lib/cheapshark";

export async function POST() {
  try {
    const games = await prisma.game.findMany({
      select: { id: true, cheapSharkId: true, title: true },
    });

    let refreshedCount = 0;
    let totalSnapshots = 0;

    for (const game of games) {
      try {
        const { recordedCount } = await recordGamePriceSnapshots(
          game.id,
          game.cheapSharkId
        );
        await prisma.game.update({
          where: { id: game.id },
          data: { updatedAt: new Date() },
        });
        refreshedCount += 1;
        totalSnapshots += recordedCount;
      } catch (err) {
        console.error(`Failed refreshing ${game.title}:`, err);
      }
    }

    return NextResponse.json({
      refreshedCount,
      totalGames: games.length,
      totalSnapshots,
    });
  } catch (error) {
    console.error("POST /api/games/refresh-all error:", error);
    return NextResponse.json(
      { error: "Failed to refresh tracked games" },
      { status: 500 }
    );
  }
}
