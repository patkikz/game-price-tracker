import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { recordGamePriceSnapshots } from "@/lib/cheapshark";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const game = await prisma.game.findUnique({ where: { id } });

    if (!game) {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }

    const { recordedCount } = await recordGamePriceSnapshots(
      game.id,
      game.cheapSharkId
    );

    await prisma.game.update({
      where: { id: game.id },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({
      refreshed: true,
      recordedCount,
    });
  } catch (error) {
    console.error("POST /api/games/[id]/refresh error:", error);
    return NextResponse.json(
      { error: "Failed to refresh game prices" },
      { status: 502 }
    );
  }
}
