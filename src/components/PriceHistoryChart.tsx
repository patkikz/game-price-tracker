"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useCurrency } from "./CurrencyProvider";

export interface SnapshotPoint {
  id: string;
  storeName: string;
  price: number;
  retailPrice: number;
  recordedAt: string;
}

interface PriceHistoryChartProps {
  snapshots: SnapshotPoint[];
  targetPrice: number | null;
}

export function PriceHistoryChart({
  snapshots,
  targetPrice,
}: PriceHistoryChartProps) {
  const { isUsd, rate, usdToLocal, formatLocal } = useCurrency();

  if (snapshots.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-xl border border-slate-800/80 bg-[#0b101d] text-sm text-slate-400">
        No price history recorded yet. Click Refresh Prices to capture a snapshot.
      </div>
    );
  }

  // Group snapshots by timestamp (minute precision) to show lowest & retail price trend
  const byTime = new Map<
    string,
    {
      label: string;
      timestamp: number;
      lowestPrice: number;
      retailPrice: number;
      storeName: string;
    }
  >();

  for (const snap of snapshots) {
    const dt = new Date(snap.recordedAt);
    const key = dt.toISOString().slice(0, 16);
    const existing = byTime.get(key);
    if (!existing || snap.price < existing.lowestPrice) {
      byTime.set(key, {
        label: dt.toLocaleString(undefined, {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        timestamp: dt.getTime(),
        lowestPrice: usdToLocal(snap.price),
        retailPrice: usdToLocal(snap.retailPrice),
        storeName: snap.storeName,
      });
    }
  }

  const data = Array.from(byTime.values()).sort(
    (a, b) => a.timestamp - b.timestamp
  );
  const localTarget = targetPrice !== null ? usdToLocal(targetPrice) : null;

  return (
    <div className="space-y-2">
      <div className="h-64 w-full rounded-xl border border-slate-800/80 bg-[#0b101d] p-4">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
            <defs>
              <linearGradient id="obsidianPriceFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.34} />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
            <XAxis
              dataKey="label"
              stroke="#94a3b8"
              fontSize={12}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              stroke="#94a3b8"
              fontSize={12}
              tickLine={false}
              axisLine={false}
              width={68}
              tickFormatter={(v) => formatLocal(Number(v), { compact: true })}
              domain={[0, "auto"]}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#0f1422",
                borderColor: "rgba(56,189,248,0.35)",
                borderRadius: "0.75rem",
                color: "#f1f5f9",
                fontSize: "12px",
                boxShadow: "0 12px 30px rgba(0,0,0,0.5)",
              }}
              formatter={(value, name) => {
                const numeric =
                  typeof value === "number" ? value : Number(value ?? 0);
                return [
                  formatLocal(numeric),
                  name === "lowestPrice" ? "Lowest Price" : "Retail Price",
                ];
              }}
            />
            {localTarget !== null && (
              <ReferenceLine
                y={localTarget}
                stroke="#34d399"
                strokeDasharray="4 4"
                strokeWidth={2}
                label={{
                  value: `Target ${formatLocal(localTarget)}`,
                  fill: "#34d399",
                  fontSize: 12,
                  position: "insideTopRight",
                }}
              />
            )}
            <Area
              type="monotone"
              dataKey="retailPrice"
              stroke="#64748b"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              fill="transparent"
              dot={false}
            />
            <Area
              type="monotone"
              dataKey="lowestPrice"
              stroke="#38bdf8"
              strokeWidth={2.5}
              fill="url(#obsidianPriceFill)"
              dot={{ r: 3.5, fill: "#0f1422", stroke: "#38bdf8", strokeWidth: 2 }}
              activeDot={{ r: 5.5, fill: "#38bdf8", stroke: "#070a12", strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {!isUsd && (
        <p className="text-xs text-slate-400">
          Historical prices converted from USD at current rate (1 USD ≈ {formatLocal(rate)}).
        </p>
      )}
    </div>
  );
}
