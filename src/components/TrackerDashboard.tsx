"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BellRing,
  Check,
  ExternalLink,
  Flame,
  Gamepad2,
  LineChart as LineChartIcon,
  Plus,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  X,
} from "lucide-react";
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

export function TrackerDashboard() {
  const [games, setGames] = useState<TrackedGameSummary[]>([]);
  const [deals, setDeals] = useState<HotDeal[]>([]);
  const [loadingGames, setLoadingGames] = useState(true);
  const [loadingDeals, setLoadingDeals] = useState(true);

  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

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

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }

    setSearching(true);
    setHasSearched(true);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(trimmed)}`
      );
      const data = await res.json();
      if (!res.ok) {
        setSearchResults([]);
        setStatusMessage(data.error ?? "Search failed.");
        return;
      }
      setSearchResults(data.results ?? []);
    } catch {
      setSearchResults([]);
      setStatusMessage("Network error while searching games.");
    } finally {
      setSearching(false);
    }
  }

  function clearSearch() {
    setQuery("");
    setSearchResults([]);
    setHasSearched(false);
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
        if (hasSearched && query.trim()) {
          const searchRes = await fetch(
            `/api/search?q=${encodeURIComponent(query.trim())}`
          );
          if (searchRes.ok) {
            const searchData = await searchRes.json();
            setSearchResults(searchData.results ?? []);
          }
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
          `Refreshed ${data.refreshedCount} game(s) (${data.totalSnapshots} store snapshots recorded).`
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

  const alertsHit = games.filter((g) => g.targetMet).length;
  const bestDiscount = games.reduce(
    (max, g) => (g.savingsPercent > max ? g.savingsPercent : max),
    0
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
              <Gamepad2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">
                Game Price Tracker
              </h1>
              <p className="text-xs text-zinc-400">
                Multi-store PC deal monitor &amp; price history
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleRefreshAll}
              disabled={refreshingAll || games.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshingAll ? "animate-spin" : ""}`}
              />
              {refreshingAll ? "Refreshing..." : "Refresh All Prices"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        {/* Stats Row */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Tracked Games</span>
              <Gamepad2 className="h-4 w-4 text-sky-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{games.length}</p>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Target Alerts Hit</span>
              <BellRing className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-400">
              {alertsHit}
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Best Watchlist Discount</span>
              <Tag className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-400">
              {bestDiscount > 0 ? `-${bestDiscount}%` : "0%"}
            </p>
          </div>
        </section>

        {/* Search Section */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
          <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search games to track (e.g. Elden Ring, Hades, Cyberpunk 2077)..."
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 py-2.5 pl-10 pr-9 text-sm text-white placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={searching}
              className="rounded-xl bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-900 transition hover:bg-white disabled:opacity-50"
            >
              {searching ? "Searching..." : "Search Games"}
            </button>
          </form>

          {statusMessage && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2 text-xs text-sky-200">
              <span>{statusMessage}</span>
              <button
                onClick={() => setStatusMessage(null)}
                className="text-sky-300 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {hasSearched && (
            <div className="mt-5">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Search Results ({searchResults.length})
              </h2>
              {searching ? (
                <p className="text-sm text-zinc-400">Searching CheapShark...</p>
              ) : searchResults.length === 0 ? (
                <p className="text-sm text-zinc-400">
                  No games matched &ldquo;{query}&rdquo;.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {searchResults.map((item) => {
                    const isTracked = Boolean(item.trackedGameId);
                    const isTracking = trackingId === item.gameID;
                    return (
                      <div
                        key={item.gameID}
                        className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <img
                            src={item.thumb}
                            alt={item.external}
                            className="h-12 w-20 shrink-0 rounded-lg border border-zinc-800 object-cover"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">
                              {item.external}
                            </p>
                            <p className="text-xs text-emerald-400">
                              From ${Number.parseFloat(item.cheapest).toFixed(2)}
                            </p>
                          </div>
                        </div>

                        {isTracked ? (
                          <button
                            onClick={() =>
                              item.trackedGameId &&
                              setSelectedGameId(item.trackedGameId)
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Tracked
                          </button>
                        ) : (
                          <button
                            onClick={() =>
                              handleTrackGame({
                                cheapSharkId: item.gameID,
                                title: item.external,
                                thumb: item.thumb,
                                steamAppId: item.steamAppID,
                              })
                            }
                            disabled={isTracking}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-500 disabled:opacity-50"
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
        </section>

        {/* Watchlist Section */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">My Watchlist</h2>
            <span className="text-xs text-zinc-400">
              Click a game to set a target price alert &amp; view price history
            </span>
          </div>

          {loadingGames ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-44 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900/50"
                />
              ))}
            </div>
          ) : games.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-10 text-center">
              <Gamepad2 className="mx-auto h-8 w-8 text-zinc-600" />
              <p className="mt-3 text-sm font-medium text-zinc-300">
                Your watchlist is empty
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Search for a game above or add one from Hot Deals below to start
                tracking prices.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {games.map((game) => (
                <div
                  key={game.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                    game.targetMet
                      ? "border-emerald-500/50 bg-emerald-950/15"
                      : "border-zinc-800 bg-zinc-900/60 hover:border-zinc-700"
                  }`}
                >
                  <div>
                    <div className="flex items-start gap-3">
                      <img
                        src={game.thumb}
                        alt={game.title}
                        className="h-16 w-28 shrink-0 rounded-xl border border-zinc-800 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="line-clamp-2 text-sm font-bold text-white">
                          {game.title}
                        </h3>
                        <p className="mt-1 text-xs text-zinc-400">
                          {game.lowestStoreName
                            ? `Best on ${game.lowestStoreName} (${game.storeCount} stores)`
                            : "No store deals"}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-white">
                          {game.lowestPrice !== null
                            ? `$${game.lowestPrice.toFixed(2)}`
                            : "—"}
                        </span>
                        {game.retailPrice !== null &&
                          game.lowestPrice !== null &&
                          game.retailPrice > game.lowestPrice && (
                            <span className="text-xs text-zinc-500 line-through">
                              ${game.retailPrice.toFixed(2)}
                            </span>
                          )}
                        {game.savingsPercent > 0 && (
                          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">
                            -{game.savingsPercent}%
                          </span>
                        )}
                      </div>

                      {game.targetPrice !== null && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            game.targetMet
                              ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                              : "bg-zinc-800 text-zinc-300"
                          }`}
                        >
                          <BellRing className="h-3 w-3" />
                          {game.targetMet
                            ? `Below $${game.targetPrice.toFixed(2)}`
                            : `Target $${game.targetPrice.toFixed(2)}`}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-800/80 pt-3">
                    <button
                      onClick={() => setSelectedGameId(game.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
                    >
                      <LineChartIcon className="h-3.5 w-3.5 text-sky-400" />
                      History &amp; Deals
                    </button>

                    <div className="flex items-center gap-1.5">
                      {game.lowestDealUrl && (
                        <a
                          href={game.lowestDealUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-sky-400"
                          title="Open best deal"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                      <button
                        onClick={() => handleRefreshOne(game.id)}
                        disabled={refreshingId === game.id}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-50"
                        title="Refresh prices"
                      >
                        <RefreshCw
                          className={`h-4 w-4 ${
                            refreshingId === game.id ? "animate-spin" : ""
                          }`}
                        />
                      </button>
                      <button
                        onClick={() => handleDelete(game.id, game.title)}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Remove from watchlist"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Hot Deals Section */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Flame className="h-5 w-5 text-amber-400" />
            <h2 className="text-lg font-bold text-white">
              Top Live PC Deals
            </h2>
          </div>

          {loadingDeals ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-24 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/50"
                />
              ))}
            </div>
          ) : deals.length === 0 ? (
            <p className="text-sm text-zinc-400">
              Could not load live deals right now.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {deals.map((deal) => {
                const savings = Math.round(Number.parseFloat(deal.savings));
                const isTracked = Boolean(deal.trackedGameId);
                const isTracking = trackingId === deal.gameID;
                return (
                  <div
                    key={deal.dealID}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 hover:border-zinc-700"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={deal.thumb}
                        alt={deal.title}
                        className="h-14 w-24 shrink-0 rounded-lg border border-zinc-800 object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">
                          {deal.title}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400">
                          {deal.storeIconUrl && (
                            <img
                              src={deal.storeIconUrl}
                              alt={deal.storeName}
                              className="h-3.5 w-3.5 rounded-sm"
                            />
                          )}
                          <span className="truncate">{deal.storeName}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            ${Number.parseFloat(deal.salePrice).toFixed(2)}
                          </span>
                          <span className="text-xs text-zinc-500 line-through">
                            ${Number.parseFloat(deal.normalPrice).toFixed(2)}
                          </span>
                          {savings > 0 && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                              -{savings}%
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col gap-1.5">
                      {isTracked ? (
                        <button
                          onClick={() =>
                            deal.trackedGameId &&
                            setSelectedGameId(deal.trackedGameId)
                          }
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300"
                        >
                          <Check className="h-3 w-3" />
                          Tracked
                        </button>
                      ) : (
                        <button
                          onClick={() =>
                            handleTrackGame({
                              cheapSharkId: deal.gameID,
                              title: deal.title,
                              thumb: deal.thumb,
                              steamAppId: deal.steamAppID,
                            })
                          }
                          disabled={isTracking}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                        >
                          <Plus className="h-3 w-3" />
                          {isTracking ? "..." : "Track"}
                        </button>
                      )}
                      <a
                        href={deal.dealUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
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
