"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BellRing,
  Check,
  ChevronRight,
  ExternalLink,
  Flame,
  Gamepad2,
  Globe,
  LayoutGrid,
  LineChart as LineChartIcon,
  List,
  Plus,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  TrendingDown,
  X,
} from "lucide-react";
import { formatUsdExact } from "@/lib/currency";
import { useCurrency } from "./CurrencyProvider";
import { GameDetailModal } from "./GameDetailModal";

interface TrackedGameSummary {
  id: string;
  cheapSharkId: string;
  steamAppId: string | null;
  title: string;
  thumb: string;
  targetPrice: number | null;
  updatedAt: string;
  lowestPrice: number | null;
  retailPrice: number | null;
  lowestStoreName: string | null;
  lowestDealUrl: string | null;
  savingsPercent: number;
  targetMet: boolean;
  allTimeLowestTracked: number | null;
  storeCount: number;
  snapshotCount: number;
  sparkline?: number[];
}

interface SearchResult {
  gameID: string;
  steamAppID: string | null;
  cheapest: string;
  cheapestDealID: string;
  external: string;
  thumb: string;
  trackedGameId: string | null;
}

interface HotDeal {
  dealID: string;
  gameID: string;
  title: string;
  salePrice: string;
  normalPrice: string;
  savings: string;
  steamAppID: string | null;
  thumb: string;
  storeName: string;
  storeIconUrl: string;
  dealUrl: string;
  trackedGameId: string | null;
}

type WatchlistFilter = "all" | "target" | "sale" | "deep";
type WatchlistSort = "discount" | "lowest" | "target";
type WatchlistView = "cards" | "list";

function CoverImage({
  steamAppId,
  thumb,
  alt,
  className,
}: {
  steamAppId: string | null;
  thumb: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src =
    !failed && steamAppId
      ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/header.jpg`
      : thumb;

  return (
    <img
      src={src}
      alt={alt}
      onError={() => {
        if (!failed && steamAppId) setFailed(true);
      }}
      className={className}
    />
  );
}

function MiniSparkline({
  points,
  targetPrice,
  targetMet,
  idSuffix,
}: {
  points: number[];
  targetPrice: number | null;
  targetMet: boolean;
  idSuffix: string;
}) {
  if (points.length < 2) return null;

  const w = 128;
  const h = 34;
  const pad = 4;
  const allVals = targetPrice !== null ? [...points, targetPrice] : points;
  const min = Math.min(...allVals) * 0.92;
  const max = Math.max(...allVals) * 1.04;
  const span = Math.max(max - min, 0.01);

  const coords = points.map((v, i) => {
    const x = pad + (i / (points.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return [x, y] as const;
  });

  const linePath = coords
    .map(
      ([x, y], i) =>
        `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`
    )
    .join(" ");
  const areaPath = `${linePath} L${coords[coords.length - 1][0].toFixed(1)},${h - 1} L${coords[0][0].toFixed(1)},${h - 1} Z`;
  const targetY =
    targetPrice !== null
      ? h - pad - ((targetPrice - min) / span) * (h - pad * 2)
      : null;
  const last = coords[coords.length - 1];
  const stroke = targetMet ? "#34d399" : "#38bdf8";
  const gradId = `spark_${idSuffix.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-8 w-28 shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.3" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      {targetY !== null && (
        <line
          x1={pad}
          y1={targetY.toFixed(1)}
          x2={w - pad}
          y2={targetY.toFixed(1)}
          stroke="#34d399"
          strokeWidth="1"
          strokeDasharray="3 3"
          opacity="0.7"
        />
      )}
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last[0].toFixed(1)} cy={last[1].toFixed(1)} r="2.6" fill={stroke} />
    </svg>
  );
}

export function TrackerDashboard() {
  const {
    region,
    regionCode,
    setRegionCode,
    regions,
    rate,
    ratesSource,
    isUsd,
    usdToLocal,
    formatUsd,
    formatLocal,
    getSteamPrice,
    fetchSteamPricesForAppIds,
  } = useCurrency();

  const [games, setGames] = useState<TrackedGameSummary[]>([]);
  const [deals, setDeals] = useState<HotDeal[]>([]);
  const [loadingGames, setLoadingGames] = useState(true);
  const [loadingDeals, setLoadingDeals] = useState(true);

  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const [filter, setFilter] = useState<WatchlistFilter>("all");
  const [sortBy, setSortBy] = useState<WatchlistSort>("discount");
  const [viewMode, setViewMode] = useState<WatchlistView>("cards");

  const [refreshingAll, setRefreshingAll] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(null);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fetchGames = useCallback(async () => {
    try {
      const res = await fetch("/api/games");
      if (res.ok) {
        const data = await res.json();
        setGames(data.games ?? []);
      }
    } finally {
      setLoadingGames(false);
    }
  }, []);

  const fetchDeals = useCallback(async () => {
    try {
      const res = await fetch("/api/deals");
      if (res.ok) {
        const data = await res.json();
        setDeals(data.deals ?? []);
      }
    } finally {
      setLoadingDeals(false);
    }
  }, []);

  useEffect(() => {
    fetchGames();
    fetchDeals();
  }, [fetchGames, fetchDeals]);

  useEffect(() => {
    const appIds: (string | null)[] = [
      ...games.map((g) => g.steamAppId),
      ...deals.map((d) => d.steamAppID),
      ...searchResults.map((r) => r.steamAppID),
    ];
    if (appIds.some(Boolean)) {
      void fetchSteamPricesForAppIds(appIds);
    }
  }, [games, deals, searchResults, fetchSteamPricesForAppIds]);

  const executeSearch = useCallback(
    async (term: string, signal?: AbortSignal) => {
      setSearching(true);
      setSearchOpen(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(term)}`,
          { signal }
        );
        const data = await res.json();
        if (!res.ok) {
          setSearchResults([]);
          setStatusMessage(data.error ?? "Search failed.");
          return;
        }
        setSearchResults(data.results ?? []);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setSearchResults([]);
        setStatusMessage("Network error while searching games.");
      } finally {
        setSearching(false);
      }
    },
    []
  );

  // Debounced live search (base games only)
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      void executeSearch(trimmed, controller.signal);
    }, 320);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, executeSearch]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchOpen(false);
      return;
    }
    setStatusMessage(null);
    await executeSearch(trimmed);
  }

  function clearSearch() {
    setQuery("");
    setSearchResults([]);
    setSearchOpen(false);
  }

  async function handleTrackGame(input: {
    cheapSharkId: string;
    title: string;
    thumb: string;
    steamAppId: string | null;
  }) {
    setTrackingId(input.cheapSharkId);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (res.ok) {
        const data = await res.json();
        setStatusMessage(
          data.alreadyTracked
            ? `"${input.title}" is already in your watchlist.`
            : `Added "${input.title}" to your watchlist.`
        );
        await Promise.all([fetchGames(), fetchDeals()]);
        if (searchOpen && query.trim().length >= 2) {
          await executeSearch(query.trim());
        }
      }
    } finally {
      setTrackingId(null);
    }
  }

  async function handleRefreshOne(id: string) {
    setRefreshingId(id);
    try {
      await fetch(`/api/games/${id}/refresh`, { method: "POST" });
      await fetchGames();
    } finally {
      setRefreshingId(null);
    }
  }

  async function handleRefreshAll() {
    setRefreshingAll(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/games/refresh-all", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setStatusMessage(
          `Synced ${data.refreshedCount} game(s) (${data.totalSnapshots} store snapshots recorded).`
        );
        await fetchGames();
      }
    } finally {
      setRefreshingAll(false);
    }
  }

  async function handleDelete(id: string, title: string) {
    const res = await fetch(`/api/games/${id}`, { method: "DELETE" });
    if (res.ok) {
      setStatusMessage(`Removed "${title}" from watchlist.`);
      await Promise.all([fetchGames(), fetchDeals()]);
    }
  }

  const resolveLocalizedSummary = useCallback(
    (game: TrackedGameSummary) => {
      const steamPrice = getSteamPrice(game.steamAppId);
      const hasMatchingSteam =
        !isUsd &&
        steamPrice !== null &&
        steamPrice.currency.toUpperCase() === region.currency.toUpperCase();
      const usdBestLocal =
        game.lowestPrice !== null ? usdToLocal(game.lowestPrice) : null;

      const steamBeatsUsdBest =
        hasMatchingSteam &&
        steamPrice !== null &&
        (game.lowestStoreName === "Steam" ||
          usdBestLocal === null ||
          steamPrice.price <= usdBestLocal);

      if (steamBeatsUsdBest && steamPrice) {
        const discount =
          steamPrice.discountPercent > 0
            ? steamPrice.discountPercent
            : game.savingsPercent;
        const targetLocal =
          game.targetPrice !== null ? usdToLocal(game.targetPrice) : null;
        return {
          useDirectSteam: true,
          steamPrice,
          bestStoreName: "Steam",
          bestDealUrl: game.steamAppId
            ? `https://store.steampowered.com/app/${game.steamAppId}`
            : game.lowestDealUrl,
          localPrice: steamPrice.price,
          localRetail: steamPrice.retailPrice,
          formattedPrice: steamPrice.formatted,
          formattedRetail: steamPrice.retailFormatted,
          hasDiscount: steamPrice.retailPrice > steamPrice.price,
          savingsPercent: discount,
          targetMet:
            targetLocal !== null ? steamPrice.price <= targetLocal : false,
          secondarySteamText: null as string | null,
        };
      }

      const localPrice = usdBestLocal;
      const localRetail =
        game.retailPrice !== null ? usdToLocal(game.retailPrice) : null;
      return {
        useDirectSteam: false,
        steamPrice,
        bestStoreName: game.lowestStoreName,
        bestDealUrl: game.lowestDealUrl,
        localPrice,
        localRetail,
        formattedPrice:
          game.lowestPrice !== null ? formatUsd(game.lowestPrice) : "—",
        formattedRetail:
          game.retailPrice !== null ? formatUsd(game.retailPrice) : "",
        hasDiscount:
          game.retailPrice !== null &&
          game.lowestPrice !== null &&
          game.retailPrice > game.lowestPrice,
        savingsPercent: game.savingsPercent,
        targetMet: game.targetMet,
        secondarySteamText:
          hasMatchingSteam && steamPrice
            ? `Steam ${region.code}: ${steamPrice.formatted}`
            : null,
      };
    },
    [formatUsd, getSteamPrice, isUsd, region.code, region.currency, usdToLocal]
  );

  const resolvedGames = useMemo(
    () =>
      games.map((game) => ({
        game,
        summary: resolveLocalizedSummary(game),
      })),
    [games, resolveLocalizedSummary]
  );

  const alertsHit = resolvedGames.filter((x) => x.summary.targetMet).length;
  const bestDiscount = resolvedGames.reduce(
    (max, x) =>
      x.summary.savingsPercent > max ? x.summary.savingsPercent : max,
    0
  );
  const potentialSavingsLocal = resolvedGames.reduce((sum, x) => {
    if (
      x.summary.localRetail !== null &&
      x.summary.localPrice !== null &&
      x.summary.localRetail > x.summary.localPrice
    ) {
      return sum + (x.summary.localRetail - x.summary.localPrice);
    }
    return sum;
  }, 0);

  const heroEntry = useMemo(() => {
    if (resolvedGames.length === 0) return null;
    return [...resolvedGames].sort((a, b) => {
      if (a.summary.targetMet !== b.summary.targetMet) {
        return Number(b.summary.targetMet) - Number(a.summary.targetMet);
      }
      return b.summary.savingsPercent - a.summary.savingsPercent;
    })[0];
  }, [resolvedGames]);

  const heroFallbackDeal = useMemo(() => {
    if (heroEntry || deals.length === 0) return null;
    return deals[0];
  }, [heroEntry, deals]);

  const filteredGames = useMemo(() => {
    let list = [...resolvedGames];
    if (filter === "target") list = list.filter((x) => x.summary.targetMet);
    if (filter === "sale")
      list = list.filter((x) => x.summary.savingsPercent > 0);
    if (filter === "deep")
      list = list.filter((x) => x.summary.savingsPercent >= 50);

    if (sortBy === "discount") {
      list.sort((a, b) => b.summary.savingsPercent - a.summary.savingsPercent);
    } else if (sortBy === "lowest") {
      list.sort(
        (a, b) =>
          (a.summary.localPrice ?? Number.MAX_SAFE_INTEGER) -
          (b.summary.localPrice ?? Number.MAX_SAFE_INTEGER)
      );
    } else if (sortBy === "target") {
      list.sort(
        (a, b) => Number(b.summary.targetMet) - Number(a.summary.targetMet)
      );
    }
    return list;
  }, [resolvedGames, filter, sortBy]);

  const showDropdown = searchOpen && query.trim().length >= 2;

  return (
    <div className="min-h-screen text-slate-100">
      {/* Sticky Glass Command Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070a12]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-400/15 text-sky-400">
              <Gamepad2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-white sm:text-base">
                Game Price Tracker
              </h1>
              <p className="truncate text-xs text-slate-400">
                Multi-store PC deal radar
              </p>
            </div>
          </div>

          {/* Integrated Base-Game Search */}
          <div
            ref={searchBoxRef}
            className="relative order-3 w-full min-w-0 sm:order-2 sm:max-w-md sm:flex-1"
          >
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onFocus={() => {
                  if (query.trim().length >= 2) setSearchOpen(true);
                }}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (e.target.value.trim().length >= 2) {
                    setSearchOpen(true);
                  } else {
                    setSearchOpen(false);
                  }
                }}
                placeholder="Search base games (e.g. Elden Ring, Hades)..."
                className="w-full rounded-xl border border-slate-800 bg-[#0f1422] py-2 pl-9 pr-9 text-xs text-white placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none sm:text-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </form>

            {showDropdown && (
              <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-40 max-h-96 overflow-y-auto rounded-2xl border border-slate-800 bg-[#0f1422] p-2 shadow-2xl">
                <div className="flex items-center justify-between px-2.5 py-1.5 text-xs text-slate-400">
                  <span>
                    {searching
                      ? "Searching base games..."
                      : `Base Game Results (${searchResults.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchOpen(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>

                {searching ? (
                  <div className="space-y-2 p-2">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="h-14 animate-pulse rounded-xl bg-slate-800/50"
                      />
                    ))}
                  </div>
                ) : searchResults.length === 0 ? (
                  <p className="px-3 py-4 text-xs text-slate-400">
                    No base games matched &ldquo;{query.trim()}&rdquo;.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {searchResults.map((item) => {
                      const isTracked = Boolean(item.trackedGameId);
                      const isTracking = trackingId === item.gameID;
                      const cheapestUsd = Number.parseFloat(item.cheapest);
                      const steamPrice = getSteamPrice(item.steamAppID);
                      return (
                        <div
                          key={item.gameID}
                          className="flex items-center justify-between gap-3 rounded-xl p-2 transition hover:bg-slate-800/60"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <img
                              src={item.thumb}
                              alt={item.external}
                              className="h-11 w-18 shrink-0 rounded-lg border border-slate-800 object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-white sm:text-sm">
                                {item.external}
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className="tabular-nums text-xs font-medium text-emerald-400"
                                  title={
                                    !isUsd
                                      ? `Converted from ${formatUsdExact(cheapestUsd)}`
                                      : undefined
                                  }
                                >
                                  From {!isUsd ? "~" : ""}
                                  {formatUsd(cheapestUsd)}
                                </span>
                                {!isUsd && steamPrice && (
                                  <span className="tabular-nums text-xs text-sky-400">
                                    Steam {region.code}: {steamPrice.formatted}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {isTracked ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (item.trackedGameId) {
                                  setSelectedGameId(item.trackedGameId);
                                  setSearchOpen(false);
                                }
                              }}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Tracked
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                handleTrackGame({
                                  cheapSharkId: item.gameID,
                                  title: item.external,
                                  thumb: item.thumb,
                                  steamAppId: item.steamAppID,
                                })
                              }
                              disabled={isTracking}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {isTracking ? "Adding..." : "Track"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Region Selector + FX Pill + Sync All */}
          <div className="order-2 flex flex-wrap items-center gap-2 sm:order-3">
            {!isUsd && (
              <span
                className="tabular-nums hidden rounded-xl border border-slate-800 bg-[#0f1422] px-2.5 py-2 text-xs font-medium text-slate-400 lg:inline-flex"
                title={
                  ratesSource === "live"
                    ? "Live FX rate"
                    : "Estimated fallback FX rate"
                }
              >
                {ratesSource === "fallback" ? "Est. " : ""}1 USD ≈{" "}
                {formatLocal(rate)}
              </span>
            )}
            <div className="relative flex items-center">
              <Globe className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-sky-400" />
              <select
                value={regionCode}
                onChange={(e) => setRegionCode(e.target.value)}
                aria-label="Select region and currency"
                className="cursor-pointer rounded-xl border border-slate-800 bg-[#0f1422] py-2 pl-8 pr-3 text-xs font-semibold text-slate-100 focus:border-sky-400/60 focus:outline-none"
              >
                {regions.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.code} · {r.currency} ({r.name})
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={handleRefreshAll}
              disabled={refreshingAll || games.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshingAll ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">
                {refreshingAll ? "Syncing..." : "Sync All"}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
        {statusMessage && (
          <div className="flex items-center justify-between rounded-xl border border-sky-400/30 bg-sky-400/10 px-4 py-2.5 text-xs text-sky-200">
            <span>{statusMessage}</span>
            <button
              onClick={() => setStatusMessage(null)}
              className="text-sky-300 hover:text-white"
              aria-label="Dismiss message"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Hero Spotlight + 2x2 Stats Bento */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-8">
            {heroEntry ? (
              (() => {
                const { game: heroGame, summary } = heroEntry;
                return (
                  <div className="relative flex h-full min-h-[250px] flex-col justify-end overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0f1422] shadow-2xl">
                    <div className="absolute inset-0">
                      <CoverImage
                        steamAppId={heroGame.steamAppId}
                        thumb={heroGame.thumb}
                        alt={heroGame.title}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          "linear-gradient(90deg, rgba(7,10,18,0.95) 0%, rgba(7,10,18,0.82) 50%, rgba(7,10,18,0.28) 100%), linear-gradient(180deg, rgba(7,10,18,0.12) 0%, rgba(7,10,18,0.84) 100%)",
                      }}
                    />

                    <div className="relative z-10 flex max-w-xl flex-col justify-end gap-3.5 p-5 sm:p-7">
                      <div className="flex flex-wrap items-center gap-2">
                        {summary.savingsPercent > 0 && (
                          <span className="tabular-nums rounded-md bg-emerald-400 px-2.5 py-1 text-xs font-extrabold text-emerald-950">
                            -{summary.savingsPercent}%
                          </span>
                        )}
                        {summary.targetMet && (
                          <span className="rounded-full border border-emerald-400/40 bg-emerald-500/25 px-2.5 py-1 text-xs font-semibold text-emerald-200 backdrop-blur">
                            Target Hit
                          </span>
                        )}
                        {summary.useDirectSteam && (
                          <span className="rounded-full border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-xs font-semibold text-sky-200 backdrop-blur">
                            Steam {region.code} Regional
                          </span>
                        )}
                      </div>

                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                          Biggest Drop on Your Radar
                        </p>
                        <h2 className="mt-1 truncate text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                          {heroGame.title}
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-300 sm:text-sm">
                          {summary.bestStoreName
                            ? `Best on ${summary.bestStoreName} (${heroGame.storeCount} ${heroGame.storeCount === 1 ? "store" : "stores"})`
                            : "Tracking store prices"}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-3">
                        <span className="tabular-nums text-3xl font-extrabold text-white sm:text-4xl">
                          {summary.formattedPrice}
                        </span>
                        {summary.hasDiscount && (
                          <span className="tabular-nums text-sm text-slate-400 line-through">
                            {summary.formattedRetail}
                          </span>
                        )}
                        {heroGame.targetPrice !== null && (
                          <span className="text-xs font-medium text-emerald-300">
                            Target: {formatUsd(heroGame.targetPrice)}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedGameId(heroGame.id)}
                          className="inline-flex items-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-sky-300"
                        >
                          Inspect History &amp; Deals
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                        {summary.bestDealUrl && (
                          <a
                            href={summary.bestDealUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur transition hover:bg-white/20"
                          >
                            Open {summary.bestStoreName ?? "Best"} Deal
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : heroFallbackDeal ? (
              <div className="relative flex h-full min-h-[250px] flex-col justify-end overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0f1422] shadow-2xl">
                <div className="absolute inset-0">
                  <CoverImage
                    steamAppId={heroFallbackDeal.steamAppID}
                    thumb={heroFallbackDeal.thumb}
                    alt={heroFallbackDeal.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(90deg, rgba(7,10,18,0.95) 0%, rgba(7,10,18,0.82) 52%, rgba(7,10,18,0.28) 100%), linear-gradient(180deg, rgba(7,10,18,0.12) 0%, rgba(7,10,18,0.84) 100%)",
                  }}
                />
                <div className="relative z-10 flex max-w-xl flex-col justify-end gap-3.5 p-5 sm:p-7">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tabular-nums rounded-md bg-emerald-400 px-2.5 py-1 text-xs font-extrabold text-emerald-950">
                      -{Math.round(Number.parseFloat(heroFallbackDeal.savings))}%
                    </span>
                    <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-200">
                      Featured Live Deal
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                      Top Deal on CheapShark
                    </p>
                    <h2 className="mt-1 truncate text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                      {heroFallbackDeal.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-300">
                      Available on {heroFallbackDeal.storeName} — Track it to watch price history
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleTrackGame({
                          cheapSharkId: heroFallbackDeal.gameID,
                          title: heroFallbackDeal.title,
                          thumb: heroFallbackDeal.thumb,
                          steamAppId: heroFallbackDeal.steamAppID,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-sky-300"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Track This Game
                    </button>
                    <a
                      href={heroFallbackDeal.dealUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur hover:bg-white/20"
                    >
                      Open Deal <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-full min-h-[250px] flex-col justify-center rounded-2xl border border-slate-800/80 bg-[#0f1422] p-7">
                <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
                  Obsidian Arcade Radar
                </p>
                <h2 className="mt-1 text-2xl font-extrabold text-white">
                  Track PC Game Prices Across Storefronts
                </h2>
                <p className="mt-2 max-w-lg text-sm text-slate-400">
                  Search for any base game above or track a live deal below to unlock price history charts, target alerts, and regional Steam pricing.
                </p>
              </div>
            )}
          </div>

          {/* 2x2 Bento Stats Grid */}
          <div className="grid min-w-0 grid-cols-2 gap-3 lg:col-span-4">
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#0f1422] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-slate-400">
                  Tracked Games
                </span>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-400/15 text-sky-400">
                  <Gamepad2 className="h-4 w-4" />
                </span>
              </div>
              <div>
                <p className="tabular-nums text-2xl font-extrabold text-white">
                  {games.length}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  Active watchlist
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#0f1422] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-slate-400">
                  Alerts Hit
                </span>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-400">
                  <BellRing className="h-4 w-4" />
                </span>
              </div>
              <div>
                <p className="tabular-nums text-2xl font-extrabold text-emerald-400">
                  {alertsHit}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {alertsHit > 0 ? "Ready to buy" : "Waiting on drops"}
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#0f1422] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-slate-400">
                  Best Discount
                </span>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-400/15 text-amber-400">
                  <Tag className="h-4 w-4" />
                </span>
              </div>
              <div>
                <p className="tabular-nums text-2xl font-extrabold text-amber-400">
                  {bestDiscount > 0 ? `-${bestDiscount}%` : "0%"}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  Watchlist peak
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#0f1422] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-slate-400">
                  Total Savings
                </span>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-400/15 text-sky-400">
                  <TrendingDown className="h-4 w-4" />
                </span>
              </div>
              <div>
                <p className="tabular-nums truncate text-2xl font-extrabold text-white">
                  {formatLocal(potentialSavingsLocal, { compact: true })}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  vs. retail list
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Watchlist Section */}
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white">
                My Watchlist
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Click any game for target price slider, price-history area chart &amp; store comparison
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    ["all", "All"],
                    ["target", "Target Hit"],
                    ["sale", "On Sale"],
                    ["deep", "50%+ Off"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs transition ${
                      filter === key
                        ? "border-transparent bg-sky-400 font-bold text-slate-950"
                        : "border-slate-800 bg-[#0f1422] font-medium text-slate-400 hover:border-slate-700 hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as WatchlistSort)}
                aria-label="Sort watchlist"
                className="cursor-pointer rounded-lg border border-slate-800 bg-[#0f1422] px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-400/60 focus:outline-none"
              >
                <option value="discount">Biggest Discount</option>
                <option value="lowest">Lowest Price</option>
                <option value="target">Target First</option>
              </select>

              <div
                className="inline-flex rounded-lg border border-slate-800 bg-[#0f1422] p-0.5"
                role="group"
                aria-label="View mode"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("cards")}
                  title="Cards view"
                  aria-label="Cards view"
                  className={`rounded-md p-1.5 transition ${
                    viewMode === "cards"
                      ? "bg-sky-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  title="Compact list view"
                  aria-label="Compact list view"
                  className={`rounded-md p-1.5 transition ${
                    viewMode === "list"
                      ? "bg-sky-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {loadingGames ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-72 animate-pulse rounded-2xl border border-slate-800/80 bg-[#0f1422]"
                />
              ))}
            </div>
          ) : games.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0f1422]/60 p-10 text-center">
              <Gamepad2 className="mx-auto h-8 w-8 text-slate-600" />
              <p className="mt-3 text-sm font-semibold text-slate-200">
                Your watchlist is empty
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Search for a base game above or track one from Top Live PC Deals below.
              </p>
            </div>
          ) : filteredGames.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0f1422] p-8 text-center">
              <p className="text-sm font-semibold text-slate-200">
                No games match this filter
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Try switching back to &ldquo;All&rdquo; or adjusting your filter chips.
              </p>
            </div>
          ) : viewMode === "list" ? (
            <div className="overflow-x-auto rounded-2xl border border-slate-800/80 bg-[#0f1422]">
              <div className="min-w-[640px] divide-y divide-slate-800/80">
                {filteredGames.map(({ game, summary }) => {
                  return (
                    <div
                      key={game.id}
                      onClick={() => setSelectedGameId(game.id)}
                      className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3 transition hover:bg-slate-800/40"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <CoverImage
                          steamAppId={game.steamAppId}
                          thumb={game.thumb}
                          alt={game.title}
                          className="h-12 w-20 shrink-0 rounded-lg border border-slate-800 object-cover"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-bold text-white">
                              {game.title}
                            </p>
                            {summary.targetMet && (
                              <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                                Target Hit
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-slate-400">
                            {summary.bestStoreName
                              ? `${summary.bestStoreName} · ${game.storeCount} ${game.storeCount === 1 ? "store" : "stores"}`
                              : "No store deals"}
                          </p>
                        </div>
                      </div>

                      <div className="hidden w-32 items-center justify-center md:flex">
                        <MiniSparkline
                          points={game.sparkline ?? []}
                          targetPrice={game.targetPrice}
                          targetMet={summary.targetMet}
                          idSuffix={`list_${game.id}`}
                        />
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        {summary.savingsPercent > 0 && (
                          <span className="tabular-nums rounded-md bg-emerald-400 px-2 py-0.5 text-xs font-bold text-emerald-950">
                            -{summary.savingsPercent}%
                          </span>
                        )}
                        <div className="w-28 text-right">
                          <p className="tabular-nums text-sm font-bold text-white">
                            {summary.formattedPrice}
                          </p>
                          {summary.hasDiscount && (
                            <p className="tabular-nums text-xs text-slate-500 line-through">
                              {summary.formattedRetail}
                            </p>
                          )}
                        </div>
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleRefreshOne(game.id)}
                            disabled={refreshingId === game.id}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-50"
                            title="Refresh prices"
                          >
                            <RefreshCw
                              className={`h-4 w-4 ${
                                refreshingId === game.id ? "animate-spin" : ""
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(game.id, game.title)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                            title="Remove from watchlist"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredGames.map(({ game, summary }) => {
                return (
                  <article
                    key={game.id}
                    onClick={() => setSelectedGameId(game.id)}
                    className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-[#0f1422] transition duration-200 hover:-translate-y-0.5 ${
                      summary.targetMet
                        ? "border-emerald-400/50 shadow-[0_12px_36px_-18px_rgba(52,211,153,0.35)]"
                        : "border-slate-800/80 hover:border-sky-400/40"
                    }`}
                  >
                    {/* 16:9 Cover Header */}
                    <div className="relative aspect-[16/9] w-full overflow-hidden">
                      <CoverImage
                        steamAppId={game.steamAppId}
                        thumb={game.thumb}
                        alt={game.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            "linear-gradient(180deg, rgba(7,10,18,0.08) 0%, rgba(7,10,18,0.28) 48%, rgba(15,20,34,0.92) 100%)",
                        }}
                      />

                      {summary.savingsPercent > 0 && (
                        <span className="tabular-nums absolute left-3 top-3 rounded-md bg-emerald-400 px-2 py-0.5 text-xs font-extrabold text-emerald-950 shadow">
                          -{summary.savingsPercent}%
                        </span>
                      )}

                      <span className="absolute right-3 top-3 rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur">
                        {game.storeCount} {game.storeCount === 1 ? "store" : "stores"}
                      </span>

                      <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-bold leading-tight text-white">
                            {game.title}
                          </h3>
                          <p className="truncate text-xs text-slate-300">
                            {summary.bestStoreName
                              ? `Best on ${summary.bestStoreName}`
                              : "No store deals"}
                          </p>
                        </div>
                        {summary.targetMet && (
                          <span className="shrink-0 rounded-full border border-emerald-300/40 bg-emerald-400/25 px-2 py-0.5 text-xs font-semibold text-emerald-100 backdrop-blur">
                            Target Hit
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div className="flex items-end justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span
                              className="tabular-nums text-2xl font-extrabold text-white"
                              title={
                                !isUsd && game.lowestPrice !== null
                                  ? `CheapShark US lowest: ${formatUsdExact(game.lowestPrice)}`
                                  : undefined
                              }
                            >
                              {summary.formattedPrice}
                            </span>
                            {summary.hasDiscount && (
                              <span className="tabular-nums text-xs text-slate-500 line-through">
                                {summary.formattedRetail}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {summary.useDirectSteam ? (
                              <span className="rounded-full border border-sky-400/30 bg-sky-400/15 px-2 py-0.5 text-xs font-semibold text-sky-300">
                                Steam {region.code}
                              </span>
                            ) : !isUsd ? (
                              <span className="rounded-full border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-xs text-slate-400">
                                Est. FX
                              </span>
                            ) : null}

                            {summary.secondarySteamText && (
                              <span className="tabular-nums text-xs font-medium text-sky-400">
                                {summary.secondarySteamText}
                              </span>
                            )}
                          </div>
                        </div>

                        <MiniSparkline
                          points={game.sparkline ?? []}
                          targetPrice={game.targetPrice}
                          targetMet={summary.targetMet}
                          idSuffix={game.id}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                        {game.targetPrice !== null ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              summary.targetMet
                                ? "border border-emerald-400/30 bg-emerald-400/15 text-emerald-300"
                                : "border border-slate-800 bg-[#0b101d] text-slate-300"
                            }`}
                            title={
                              !isUsd
                                ? formatUsdExact(game.targetPrice)
                                : undefined
                            }
                          >
                            <BellRing className="h-3 w-3" />
                            {summary.targetMet
                              ? `Below ${formatUsd(game.targetPrice)}`
                              : `Target ${formatUsd(game.targetPrice)}`}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400">
                            <LineChartIcon className="h-3.5 w-3.5" />
                            History &amp; Deals
                            <ChevronRight className="h-3.5 w-3.5" />
                          </span>
                        )}

                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {summary.bestDealUrl && (
                            <a
                              href={summary.bestDealUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-sky-400"
                              title="Open best deal"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRefreshOne(game.id)}
                            disabled={refreshingId === game.id}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-50"
                            title="Refresh prices"
                          >
                            <RefreshCw
                              className={`h-4 w-4 ${
                                refreshingId === game.id ? "animate-spin" : ""
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(game.id, game.title)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                            title="Remove from watchlist"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Top Live PC Deals */}
        <section className="space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/15 text-amber-400">
              <Flame className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white">
                Top Live PC Deals
              </h2>
              <p className="text-xs text-slate-400">
                Official Steam regional pricing alongside converted storefront deals
              </p>
            </div>
          </div>

          {loadingDeals ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-24 animate-pulse rounded-2xl border border-slate-800/80 bg-[#0f1422]"
                />
              ))}
            </div>
          ) : deals.length === 0 ? (
            <p className="text-sm text-slate-400">
              Could not load live deals right now.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {deals.map((deal) => {
                const salePriceUsd = Number.parseFloat(deal.salePrice);
                const normalPriceUsd = Number.parseFloat(deal.normalPrice);
                const steamPrice = getSteamPrice(deal.steamAppID);
                const useDirectSteam =
                  !isUsd && deal.storeName === "Steam" && steamPrice !== null;
                const savings =
                  useDirectSteam && steamPrice && steamPrice.discountPercent > 0
                    ? steamPrice.discountPercent
                    : Math.round(Number.parseFloat(deal.savings));
                const isTracked = Boolean(deal.trackedGameId);
                const isTracking = trackingId === deal.gameID;

                return (
                  <div
                    key={deal.dealID}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#0f1422] p-3 transition hover:border-sky-400/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-slate-800">
                        <img
                          src={deal.thumb}
                          alt={deal.title}
                          className="h-full w-full object-cover"
                        />
                        {savings > 0 && (
                          <span className="tabular-nums absolute bottom-1 left-1 rounded bg-emerald-400 px-1.5 py-0.5 text-xs font-bold text-emerald-950">
                            -{savings}%
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {deal.title}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                          {deal.storeIconUrl && (
                            <img
                              src={deal.storeIconUrl}
                              alt={deal.storeName}
                              className="h-3.5 w-3.5 rounded-sm"
                            />
                          )}
                          <span className="truncate">{deal.storeName}</span>
                          {useDirectSteam ? (
                            <span className="rounded border border-sky-400/30 bg-sky-400/15 px-1.5 py-0.5 text-xs font-semibold text-sky-300">
                              Regional
                            </span>
                          ) : !isUsd ? (
                            <span className="rounded border border-slate-700 bg-slate-800/70 px-1.5 py-0.5 text-xs text-slate-400">
                              Est.
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap items-baseline gap-2">
                          {useDirectSteam && steamPrice ? (
                            <>
                              <span
                                className="tabular-nums text-sm font-extrabold text-white"
                                title={`CheapShark US price: ${formatUsdExact(salePriceUsd)}`}
                              >
                                {steamPrice.formatted}
                              </span>
                              {steamPrice.retailPrice > steamPrice.price && (
                                <span className="tabular-nums text-xs text-slate-500 line-through">
                                  {steamPrice.retailFormatted}
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              <span
                                className="tabular-nums text-sm font-extrabold text-white"
                                title={
                                  !isUsd
                                    ? `Converted from ${formatUsdExact(salePriceUsd)}`
                                    : undefined
                                }
                              >
                                {formatUsd(salePriceUsd)}
                              </span>
                              <span className="tabular-nums text-xs text-slate-500 line-through">
                                {formatUsd(normalPriceUsd)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col gap-1.5">
                      {isTracked ? (
                        <button
                          type="button"
                          onClick={() =>
                            deal.trackedGameId &&
                            setSelectedGameId(deal.trackedGameId)
                          }
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-400/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/25"
                        >
                          <Check className="h-3 w-3" />
                          Tracked
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            handleTrackGame({
                              cheapSharkId: deal.gameID,
                              title: deal.title,
                              thumb: deal.thumb,
                              steamAppId: deal.steamAppID,
                            })
                          }
                          disabled={isTracking}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-400 px-2.5 py-1 text-xs font-bold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
                        >
                          <Plus className="h-3 w-3" />
                          {isTracking ? "..." : "Track"}
                        </button>
                      )}
                      <a
                        href={deal.dealUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-sky-400/40 hover:bg-slate-800"
                      >
                        Deal <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {selectedGameId && (
        <GameDetailModal
          gameId={selectedGameId}
          onClose={() => setSelectedGameId(null)}
          onUpdated={fetchGames}
        />
      )}
    </div>
  );
}
