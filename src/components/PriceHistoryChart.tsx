"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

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
  if (snapshots.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950/60 text-sm text-zinc-400">
        No price history recorded yet. Click Refresh Prices to capture a snapshot.
      </div>
    );
  }

  // Group snapshots by timestamp (minute precision) to show lowest & retail price trend
  const byTime = new Map<
    string,
    { label: string; timestamp: number; lowestPrice: number; retailPrice: number; storeName: string }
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
        lowestPrice: snap.price,
        retailPrice: snap.retailPrice,
        storeName: snap.storeName,
      });
    }
  }

  const data = Array.from(byTime.values()).sort(
    (a, b) => a.timestamp - b.timestamp
  );

  return (
    <div className="h-64 w-full rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
          <XAxis
            dataKey="label"
            stroke="#71717a"
            fontSize={12}
            tickLine={false}
          />
          <YAxis
            stroke="#71717a"
            fontSize={12}
            tickLine={false}
            tickFormatter={(v) => `$${v}`}
            domain={[0, "auto"]}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#18181b",
              borderColor: "#3f3f46",
              borderRadius: "0.75rem",
              color: "#f4f4f5",
              fontSize: "12px",
            }}
            formatter={(value, name) => {
              const numeric =
                typeof value === "number" ? value : Number(value ?? 0);
              return [
                `$${numeric.toFixed(2)}`,
                name === "lowestPrice" ? "Lowest Price" : "Retail Price",
              ];
            }}
          />
          {targetPrice !== null && (
            <ReferenceLine
              y={targetPrice}
              stroke="#10b981"
              strokeDasharray="4 4"
              label={{
                value: `Target $${targetPrice.toFixed(2)}`,
                fill: "#10b981",
                fontSize: 11,
                position: "insideTopRight",
              }}
            />
          )}
          <Line
            type="monotone"
            dataKey="retailPrice"
            stroke="#71717a"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
          />
          <Line
            type="monotone"
            dataKey="lowestPrice"
            stroke="#38bdf8"
            strokeWidth={2.5}
            dot={{ r: 4, fill: "#38bdf8" }}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
