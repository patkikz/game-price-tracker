import { NextResponse, connection } from "next/server";
import { getExchangeRates } from "@/lib/exchange-rates";

export async function GET() {
  await connection();
  const data = await getExchangeRates();
  return NextResponse.json(data);
}
