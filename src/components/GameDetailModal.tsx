"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  ExternalLink,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { formatUsdExact } from "@/lib/currency";
import { useCurrency } from "./CurrencyProvider";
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

function getHeroCoverUrl(steamAppId: string | null, thumb: string): string {
  if (steamAppId) {
    return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/header.jpg`;
  }
  return thumb;
}

export function GameDetailModal({
  gameId,
  onClose,
  onUpdated,
}: GameDetailModalProps) {
  const {
    region,
    regionCode,
    currencySymbol,
    isUsd,
    usdToLocal,
    localToUsd,
    formatUsd,
    getSteamPrice,
    fetchSteamPricesForAppIds,
  } = useCurrency();

  const [game, setGame] = useState<GameDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const [coverFallback, setCoverFallback] = useState(false);
  const [draftTarget, setDraftTarget] = useState<{
    key: string;
    value: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const draftKey = `${gameId}:${regionCode}`;
  const defaultTargetInput =
    game && game.targetPrice !== null
      ? region.zeroDecimal
        ? String(Math.round(usdToLocal(game.targetPrice)))
        : usdToLocal(game.targetPrice).toFixed(2)
      : "";
  const targetInputValue =
    draftTarget?.key === draftKey ? draftTarget.value : defaultTargetInput;
  const parsedPreview =
    targetInputValue.trim() === "" ? null : Number.parseFloat(targetInputValue);
  const showUsdHint =
    !isUsd &&
    parsedPreview !== null &&
    Number.isFinite(parsedPreview) &&
    parsedPreview >= 0;
  const targetPlaceholder = `e.g. ${
    region.zeroDecimal
      ? Math.round(usdToLocal(14.99))
      : usdToLocal(14.99).toFixed(2)
  }`;

  async function loadDetail() {
    setError(null);
    try {
      const res = await fetch(`/api/games/${gameId}`);
      if (!res.ok) throw new Error("Failed to load game details");
      const data = await res.json();
      setGame(data.game);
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
        setCoverFallback(false);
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

  useEffect(() => {
    if (game?.steamAppId) {
      void fetchSteamPricesForAppIds([game.steamAppId]);
    }
  }, [game?.steamAppId, fetchSteamPricesForAppIds]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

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
        targetInputValue.trim() === ""
          ? null
          : Number.parseFloat(targetInputValue);
      if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
        setError("Enter a valid non-negative price or leave blank to clear.");
        setSavingTarget(false);
        return;
      }

      const targetUsd =
        parsed === null
          ? null
          : isUsd
            ? parsed
            : Number(localToUsd(parsed).toFixed(4));

      const res = await fetch(`/api/games/${gameId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetPrice: targetUsd }),
      });
      if (!res.ok) throw new Error("Failed to update target price");
      setDraftTarget(null);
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

  const steamPrice = game ? getSteamPrice(game.steamAppId) : null;
  const hasMatchingSteamCurrency =
    !isUsd &&
    steamPrice !== null &&
    steamPrice.currency.toUpperCase() === region.currency.toUpperCase();

  type DisplayDealRow = {
    key: string;
    storeName: string;
    storeIconUrl: string;
    dealUrl: string;
    effectiveLocalPrice: number;
    effectiveLocalRetail: number;
    savings: number;
    formattedPrice: string;
    formattedRetail: string;
    usdPriceForTooltip: number | null;
    isDirectSteam: boolean;
  };

  const sortedDeals: DisplayDealRow[] = (() => {
    if (!game) return [];
    const rows: DisplayDealRow[] = game.currentDeals.map((deal) => {
      const isDirectSteam =
        hasMatchingSteamCurrency && deal.storeName === "Steam";
      const localPrice =
        isDirectSteam && steamPrice
          ? steamPrice.price
          : usdToLocal(deal.price);
      const localRetail =
        isDirectSteam && steamPrice
          ? steamPrice.retailPrice
          : usdToLocal(deal.retailPrice);
      const calcSavings =
        deal.retailPrice > 0
          ? Math.round(
              ((deal.retailPrice - deal.price) / deal.retailPrice) * 100
            )
          : 0;
      const savings =
        isDirectSteam && steamPrice && steamPrice.discountPercent > 0
          ? steamPrice.discountPercent
          : calcSavings;

      return {
        key: deal.id,
        storeName: deal.storeName,
        storeIconUrl: deal.storeIconUrl,
        dealUrl: deal.dealUrl,
        effectiveLocalPrice: localPrice,
        effectiveLocalRetail: localRetail,
        savings,
        formattedPrice:
          isDirectSteam && steamPrice
            ? steamPrice.formatted
            : formatUsd(deal.price),
        formattedRetail:
          isDirectSteam && steamPrice
            ? steamPrice.retailFormatted
            : formatUsd(deal.retailPrice),
        usdPriceForTooltip: deal.price,
        isDirectSteam,
      };
    });

    const hasSteamDealRow = game.currentDeals.some(
      (d) => d.storeName === "Steam"
    );
    if (hasMatchingSteamCurrency && steamPrice && !hasSteamDealRow && game.steamAppId) {
      rows.push({
        key: `steam-regional-${game.steamAppId}`,
        storeName: `Steam (${region.name})`,
        storeIconUrl: "",
        dealUrl: `https://store.steampowered.com/app/${game.steamAppId}`,
        effectiveLocalPrice: steamPrice.price,
        effectiveLocalRetail: steamPrice.retailPrice,
        savings: steamPrice.discountPercent,
        formattedPrice: steamPrice.formatted,
        formattedRetail: steamPrice.retailFormatted,
        usdPriceForTooltip: null,
        isDirectSteam: true,
      });
    }

    return rows.sort((a, b) => a.effectiveLocalPrice - b.effectiveLocalPrice);
  })();

  const bestRow = sortedDeals[0] ?? null;
  const maxRetailUsd = game
    ? Math.max(
        60,
        ...game.currentDeals.map((d) => Math.max(d.retailPrice, d.price)),
        game.targetPrice ?? 0
      )
    : 60;
  const sliderMax = Math.max(
    region.zeroDecimal ? 100 : 10,
    Math.ceil(usdToLocal(maxRetailUsd))
  );
  const sliderValue =
    parsedPreview !== null && Number.isFinite(parsedPreview) && parsedPreview >= 0
      ? Math.min(sliderMax, parsedPreview)
      : 0;
  const maxStoreLocalPrice = Math.max(
    1,
    ...sortedDeals.map((d) => d.effectiveLocalPrice)
  );

  const isTargetHit =
    game !== null &&
    game.targetPrice !== null &&
    bestRow !== null &&
    bestRow.effectiveLocalPrice <= usdToLocal(game.targetPrice);

  const heroImageUrl = game
    ? coverFallback
      ? game.thumb
      : getHeroCoverUrl(game.steamAppId, game.thumb)
    : "";

  const bestDiscount = bestRow?.savings ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#03060c]/80 p-3 backdrop-blur-md sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-800 bg-[#0f1422] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {loading ? (
          <div className="flex h-56 items-center justify-center text-sm text-slate-400">
            Loading game details...
          </div>
        ) : !game ? (
          <div className="p-6 text-sm text-rose-400">
            {error ?? "Game not found."}
          </div>
        ) : (
          <div>
            {/* Cinematic Cover Banner */}
            <div className="relative h-44 w-full overflow-hidden rounded-t-2xl sm:h-52">
              <img
                src={heroImageUrl}
                alt={game.title}
                onError={() => setCoverFallback(true)}
                className="h-full w-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(7,10,18,0.18) 0%, rgba(7,10,18,0.68) 55%, rgba(15,20,34,0.98) 100%)",
                }}
              />

              <button
                onClick={onClose}
                className="absolute right-4 top-4 rounded-full border border-white/15 bg-black/55 p-2 text-white backdrop-blur transition hover:bg-black/80"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="absolute bottom-4 left-5 right-5 flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    {bestDiscount > 0 && (
                      <span className="tabular-nums rounded-md bg-emerald-400 px-2 py-0.5 text-xs font-extrabold text-emerald-950">
                        -{bestDiscount}%
                      </span>
                    )}
                    {isTargetHit && (
                      <span className="rounded-full border border-emerald-400/40 bg-emerald-500/25 px-2.5 py-0.5 text-xs font-semibold text-emerald-200 backdrop-blur">
                        Target Alert Hit
                      </span>
                    )}
                    {bestRow?.isDirectSteam && (
                      <span className="rounded-full border border-sky-400/40 bg-sky-500/20 px-2.5 py-0.5 text-xs font-semibold text-sky-200 backdrop-blur">
                        Steam {region.code} Regional
                      </span>
                    )}
                  </div>
                  <h2 className="truncate text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                    {game.title}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-300">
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
                        className="inline-flex items-center gap-1 font-medium text-sky-300 hover:text-sky-200"
                      >
                        Steam Store <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>

                {bestRow && (
                  <div className="text-right">
                    <p className="tabular-nums text-2xl font-extrabold text-white sm:text-3xl">
                      {bestRow.formattedPrice}
                    </p>
                    {bestRow.effectiveLocalRetail > bestRow.effectiveLocalPrice && (
                      <p className="tabular-nums text-xs text-slate-400 line-through">
                        {bestRow.formattedRetail}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-6 p-5 sm:p-6">
              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                  {error}
                </div>
              )}

              {/* Target Price Alert Editor + Actions */}
              <div className="space-y-3 rounded-xl border border-slate-800/80 bg-[#0b101d] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                    <Bell className="h-3.5 w-3.5 text-emerald-400" />
                    Target Price Alert ({currencySymbol} {region.currency})
                  </label>
                  <div className="flex items-center gap-2">
                    {showUsdHint && (
                      <span className="tabular-nums text-xs text-slate-400">
                        ≈ {formatUsdExact(localToUsd(parsedPreview))}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleRefresh}
                      disabled={refreshing}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-sky-500/40 hover:bg-slate-800 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`}
                      />
                      {refreshing ? "Refreshing..." : "Refresh"}
                    </button>
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={handleSaveTarget}
                  className="flex flex-col gap-3 sm:flex-row sm:items-center"
                >
                  <input
                    type="range"
                    min="0"
                    max={sliderMax}
                    step={region.zeroDecimal ? 50 : 1}
                    value={sliderValue}
                    onChange={(e) =>
                      setDraftTarget({
                        key: draftKey,
                        value: region.zeroDecimal
                          ? String(Math.round(Number(e.target.value)))
                          : Number(e.target.value).toFixed(2),
                      })
                    }
                    aria-label="Target price slider"
                    className="flex-1 cursor-pointer accent-emerald-400"
                  />
                  <div className="flex shrink-0 items-center gap-2">
                    <input
                      type="number"
                      step={region.zeroDecimal ? "1" : "0.01"}
                      min="0"
                      placeholder={targetPlaceholder}
                      value={targetInputValue}
                      onChange={(e) =>
                        setDraftTarget({ key: draftKey, value: e.target.value })
                      }
                      className="tabular-nums w-28 rounded-lg border border-slate-700 bg-[#0f1422] px-2.5 py-1.5 text-sm font-bold text-white focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingTarget}
                      className="rounded-lg bg-sky-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
                    >
                      {savingTarget ? "Saving..." : "Save Alert"}
                    </button>
                  </div>
                </form>
              </div>

              {/* Price History Chart */}
              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-100">
                    Price History
                  </h3>
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-sky-400" />
                      Lowest
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-3 bg-slate-500" />
                      Retail
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-3 bg-emerald-400" />
                      Target
                    </span>
                  </div>
                </div>
                <PriceHistoryChart
                  snapshots={game.snapshots}
                  targetPrice={game.targetPrice}
                />
              </div>

              {/* Store Price Comparison */}
              <div>
                <h3 className="mb-2.5 text-sm font-bold text-slate-100">
                  Store Price Comparison ({sortedDeals.length})
                </h3>
                {sortedDeals.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    No active store deals found.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800/80 overflow-hidden rounded-xl border border-slate-800/80 bg-[#0b101d]">
                    {sortedDeals.map((row, idx) => {
                      const barWidth = Math.max(
                        16,
                        Math.round(
                          (row.effectiveLocalPrice / maxStoreLocalPrice) * 100
                        )
                      );

                      return (
                        <div
                          key={row.key}
                          className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3 ${
                            idx === 0 ? "bg-sky-500/5" : ""
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2.5">
                            {row.storeIconUrl ? (
                              <img
                                src={row.storeIconUrl}
                                alt={row.storeName}
                                className="h-5 w-5 rounded-sm"
                              />
                            ) : (
                              <div className="h-5 w-5 rounded-sm bg-slate-800" />
                            )}
                            <span className="text-sm font-semibold text-slate-100">
                              {row.storeName}
                            </span>
                            {idx === 0 && (
                              <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                                Best
                              </span>
                            )}
                            {row.isDirectSteam && (
                              <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-2 py-0.5 text-xs font-semibold text-sky-300">
                                Steam {region.code} Regional
                              </span>
                            )}
                            {!isUsd && !row.isDirectSteam && (
                              <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-xs font-medium text-slate-400">
                                Est.
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-slate-800 sm:block">
                              <div
                                className={`h-full rounded-full ${
                                  idx === 0 ? "bg-emerald-400" : "bg-sky-400"
                                }`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                            {row.savings > 0 && (
                              <span className="tabular-nums rounded-md bg-emerald-400 px-2 py-0.5 text-xs font-bold text-emerald-950">
                                -{row.savings}%
                              </span>
                            )}
                            <div className="text-right">
                              <span
                                className="tabular-nums text-sm font-bold text-white"
                                title={
                                  !isUsd && row.usdPriceForTooltip !== null
                                    ? `CheapShark US price: ${formatUsdExact(row.usdPriceForTooltip)}`
                                    : undefined
                                }
                              >
                                {row.formattedPrice}
                              </span>
                              {row.effectiveLocalRetail >
                                row.effectiveLocalPrice && (
                                <span className="tabular-nums ml-2 text-xs text-slate-400 line-through">
                                  {row.formattedRetail}
                                </span>
                              )}
                            </div>
                            <a
                              href={row.dealUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-sky-300"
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
          </div>
        )}
      </div>
    </div>
  );
}
