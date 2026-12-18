import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ensureStoresSynced } from "@/lib/cheapshark";

const patchGameSchema = z.object({
  targetPrice: z.number().nonnegative().nullable(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const [game, storeMap] = await Promise.all([
      prisma.game.findUnique({
        where: { id },
        include: {
          snapshots: {
            orderBy: { recordedAt: "asc" },
          },
        },
      }),
      ensureStoresSynced(),
    ]);

    if (!game) {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }

    const latestByStore = new Map<string, (typeof game.snapshots)[number]>();
    for (const snap of game.snapshots) {
      const existing = latestByStore.get(snap.storeId);
      if (!existing || snap.recordedAt >= existing.recordedAt) {
        latestByStore.set(snap.storeId, snap);
      }
    }

    const currentDeals = Array.from(latestByStore.values())
      .sort((a, b) => a.price - b.price)
      .map((deal) => ({
        ...deal,
        storeIconUrl: storeMap.get(deal.storeId)?.iconUrl ?? "",
      }));

    return NextResponse.json({
      game: {
        ...game,
        currentDeals,
      },
    });
  } catch (error) {
    console.error("GET /api/games/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to load game details" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchGameSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid target price", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updated = await prisma.game.update({
      where: { id },
      data: { targetPrice: parsed.data.targetPrice },
    });

    return NextResponse.json({ game: updated });
  } catch (error) {
    console.error("PATCH /api/games/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update target price" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await prisma.game.delete({
      where: { id },
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/games/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete game" },
      { status: 500 }
    );
  }
}
