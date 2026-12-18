"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  ExternalLink,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { PriceHistoryChart, SnapshotPoint } from "./PriceHistoryChart";

interface StoreDeal {
  id: string;
  storeId: string;
  storeName: string;
  storeIconUrl: string;
  price: number;
  retailPrice: number;
  isOnSale: boolean;
  dealUrl: string;
  recordedAt: string;
}

interface GameDetailData {
  id: string;
  cheapSharkId: string;
  steamAppId: string | null;
  title: string;
  thumb: string;
  targetPrice: number | null;
  updatedAt: string;
  currentDeals: StoreDeal[];
  snapshots: SnapshotPoint[];
}

interface GameDetailModalProps {
  gameId: string;
  onClose: () => void;
  onUpdated: () => void;
}

export function GameDetailModal({
  gameId,
  onClose,
  onUpdated,
}: GameDetailModalProps) {
  const [game, setGame] = useState<GameDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function loadDetail() {
    setError(null);
    try {
      const res = await fetch(`/api/games/${gameId}`);
      if (!res.ok) throw new Error("Failed to load game details");
      const data = await res.json();
      setGame(data.game);
      setTargetInput(
        data.game.targetPrice !== null ? String(data.game.targetPrice) : ""
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load details");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch(`/api/games/${gameId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load game details");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setGame(data.game);
        setTargetInput(
          data.game.targetPrice !== null ? String(data.game.targetPrice) : ""
        );
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load details");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [gameId]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/games/${gameId}/refresh`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Refresh failed");
      await loadDetail();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh failed");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSaveTarget(e: React.FormEvent) {
    e.preventDefault();
    setSavingTarget(true);
    try {
      const parsed =
        targetInput.trim() === "" ? null : Number.parseFloat(targetInput);
      if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
        setError("Enter a valid non-negative price or leave blank to clear.");
        setSavingTarget(false);
        return;
      }

      const res = await fetch(`/api/games/${gameId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetPrice: parsed }),
      });
      if (!res.ok) throw new Error("Failed to update target price");
      await loadDetail();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingTarget(false);
    }
  }

  async function handleDelete() {
    const res = await fetch(`/api/games/${gameId}`, { method: "DELETE" });
    if (res.ok) {
      onUpdated();
      onClose();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-zinc-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {loading ? (
          <div className="flex h-48 items-center justify-center text-sm text-zinc-400">
            Loading game details...
          </div>
        ) : !game ? (
          <div className="text-sm text-rose-400">
            {error ?? "Game not found."}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <img
                  src={game.thumb}
                  alt={game.title}
                  className="h-16 w-28 rounded-lg border border-zinc-800 object-cover"
                />
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-white">
                    {game.title}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                    <span>
                      Updated{" "}
                      {new Date(game.updatedAt).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {game.steamAppId && (
                      <a
                        href={`https://store.steampowered.com/app/${game.steamAppId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                      >
                        Steam Store <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              <button
                onClick={onClose}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
              <form
                onSubmit={handleSaveTarget}
                className="flex flex-wrap items-center gap-2"
              >
                <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                  <Bell className="h-3.5 w-3.5 text-emerald-400" />
                  Target Price Alert ($):
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 14.99"
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  className="w-28 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingTarget}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  {savingTarget ? "Saving..." : "Save Alert"}
                </button>
              </form>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleRefresh}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                  />
                  {refreshing ? "Refreshing..." : "Refresh Prices"}
                </button>
                <button
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            </div>

            <div>
              <h3 className="mb-2.5 text-sm font-semibold text-zinc-200">
                Price History
              </h3>
              <PriceHistoryChart
                snapshots={game.snapshots}
                targetPrice={game.targetPrice}
              />
            </div>

            <div>
              <h3 className="mb-2.5 text-sm font-semibold text-zinc-200">
                Current Store Deals ({game.currentDeals.length})
              </h3>
              {game.currentDeals.length === 0 ? (
                <p className="text-sm text-zinc-400">
                  No active store deals found.
                </p>
              ) : (
                <div className="divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-950/60">
                  {game.currentDeals.map((deal) => {
                    const savings =
                      deal.retailPrice > 0
                        ? Math.round(
                            ((deal.retailPrice - deal.price) /
                              deal.retailPrice) *
                              100
                          )
                        : 0;
                    return (
                      <div
                        key={deal.id}
                        className="flex items-center justify-between gap-4 px-4 py-3"
                      >
                        <div className="flex items-center gap-3">
                          {deal.storeIconUrl ? (
                            <img
                              src={deal.storeIconUrl}
                              alt={deal.storeName}
                              className="h-5 w-5 rounded-sm"
                            />
                          ) : (
                            <div className="h-5 w-5 rounded-sm bg-zinc-800" />
                          )}
                          <span className="text-sm font-medium text-zinc-200">
                            {deal.storeName}
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          {savings > 0 && (
                            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">
                              -{savings}%
                            </span>
                          )}
                          <div className="text-right">
                            <span className="text-sm font-bold text-white">
                              ${deal.price.toFixed(2)}
                            </span>
                            {deal.retailPrice > deal.price && (
                              <span className="ml-2 text-xs text-zinc-500 line-through">
                                ${deal.retailPrice.toFixed(2)}
                              </span>
                            )}
                          </div>
                          <a
                            href={deal.dealUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-500"
                          >
                            Deal <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
