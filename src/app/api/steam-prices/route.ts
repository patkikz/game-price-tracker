import { NextRequest, NextResponse, connection } from "next/server";
import { isValidSteamCC } from "@/lib/currency";
import { getSteamRegionalPrices } from "@/lib/steam-pricing";

const MAX_APP_IDS = 40;

export async function GET(request: NextRequest) {
  await connection();

  const cc = request.nextUrl.searchParams.get("cc")?.trim().toLowerCase() ?? "us";
  if (!isValidSteamCC(cc)) {
    return NextResponse.json(
      { error: `Unsupported Steam country code: ${cc}` },
      { status: 400 }
    );
  }

  const appIdsParam = request.nextUrl.searchParams.get("appIds") ?? "";
  const appIds = Array.from(
    new Set(
      appIdsParam
        .split(",")
        .map((id) => id.trim())
        .filter((id) => /^\d+$/.test(id))
    )
  ).slice(0, MAX_APP_IDS);

  if (appIds.length === 0) {
    return NextResponse.json({ cc, prices: {} });
  }

  const prices = await getSteamRegionalPrices(cc, appIds);
  return NextResponse.json({ cc, prices });
}
