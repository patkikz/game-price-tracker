import { NextRequest, NextResponse, connection } from "next/server";
import { searchCheapSharkGames } from "@/lib/cheapshark";
import { prisma } from "@/lib/db";

export async function GET(request: NextRequest) {
  await connection();

  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  try {
    const [results, trackedGames] = await Promise.all([
      searchCheapSharkGames(q, 12),
      prisma.game.findMany({
        select: { id: true, cheapSharkId: true },
      }),
    ]);

    const trackedMap = new Map(trackedGames.map((g) => [g.cheapSharkId, g.id]));

    return NextResponse.json({
      results: results.map((item) => ({
        ...item,
        trackedGameId: trackedMap.get(item.gameID) ?? null,
      })),
    });
  } catch (error) {
    console.error("Search error:", error);
    return NextResponse.json(
      { error: "Failed to search games on CheapShark" },
      { status: 502 }
    );
  }
}
