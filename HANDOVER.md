# Game Price Tracker — Handover Guide

## Overview
**Game Price Tracker** is a Next.js (App Router) + Prisma + SQLite web application for tracking PC game prices across digital storefronts using the public CheapShark API, setting target price alerts, and viewing historical price trends.

## Tech Stack
- **Framework:** Next.js `16.5.3` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`)
- **UI & Charts:** React `19.3.1`, Tailwind CSS v4 (`@tailwindcss/turbopack`), `lucide-react`, `recharts`
- **Database & ORM:** SQLite + Prisma (`@prisma/client` `^6.19.3`)
- **Validation:** `zod` (`^4.6.7`)
- **External API:** CheapShark REST API (`https://www.cheapshark.com/api/1.0`)

## Project Structure
- `prisma/schema.prisma` — Data models:
  - `Game` (`id`, `cheapSharkId`, `steamAppId`, `title`, `thumb`, `targetPrice`, `createdAt`, `updatedAt`)
  - `PriceSnapshot` (`id`, `gameId`, `storeId`, `storeName`, `price`, `retailPrice`, `isOnSale`, `dealUrl`, `recordedAt`)
  - `Store` (`id`, `cheapSharkStoreId`, `name`, `isActive`, `iconUrl`)
- `src/lib/db.ts` — Singleton `PrismaClient` instance.
- `src/lib/cheapshark.ts` — CheapShark API client (`searchCheapSharkGames`, `getCheapSharkGameDetail`, `getCheapSharkDeals`, `ensureStoresSynced`, `recordGamePriceSnapshots`). Includes a descriptive `User-Agent` header required by CheapShark.
- `src/app/api/` — Route Handlers:
  - `GET /api/search?q=...` (`src/app/api/search/route.ts`) — Searches CheapShark games and annotates already-tracked games.
  - `GET /api/deals` (`src/app/api/deals/route.ts`) — Returns top live PC deals enriched with store names/icons. Uses `await connection()` to opt out of static prerendering.
  - `GET /api/games` & `POST /api/games` (`src/app/api/games/route.ts`) — Lists tracked games with latest store deals, savings %, and target-alert status; creates a tracked game and records initial snapshots.
  - `GET`, `PATCH`, `DELETE /api/games/[id]` (`src/app/api/games/[id]/route.ts`) — Returns full game details and snapshot history, updates `targetPrice`, or deletes a tracked game.
  - `POST /api/games/[id]/refresh` (`src/app/api/games/[id]/refresh/route.ts`) — Captures fresh store price snapshots for one game.
  - `POST /api/games/refresh-all` (`src/app/api/games/refresh-all/route.ts`) — Refreshes all tracked games.
- `src/components/` — Client UI:
  - `TrackerDashboard.tsx` — Main dashboard (stats row, live search, watchlist grid, top live PC deals).
  - `GameDetailModal.tsx` — Target price alert editor, store-by-store deals list, and price history modal.
  - `PriceHistoryChart.tsx` — Recharts line chart comparing lowest price, retail price, and target price line.
- `src/app/page.tsx` & `src/app/layout.tsx` — Root page rendering `TrackerDashboard` and app metadata.

## Local Setup & Commands
1. **Environment:** Copy `.env.example` to `.env` (already configured for local SQLite `DATABASE_URL="file:./dev.db"`).
2. **Install & Generate:**
   ```bash
   npm install
   npm run db:generate
   npm run db:migrate
   ```
3. **Development:**
   ```bash
   npm run dev
   ```
4. **Production Build & Start:**
   ```bash
   npm run build
   npm start
   ```
5. **Linting:**
   ```bash
   npm run lint
   ```

## Notes & Known Considerations
- **Ignored local files:** `.env` and `prisma/dev.db` are excluded via `.gitignore`.
- **CheapShark `User-Agent`:** CheapShark rejects requests with missing or generic `User-Agent` headers (`400`). Keep the custom `User-Agent` in `src/lib/cheapshark.ts`.
- **Next.js 16 `cacheComponents`:** `next.config.ts` has `cacheComponents: true`. Dynamic `GET` route handlers that should never be prerendered at build time should call `await connection()` from `next/server`.
- **Potential Next Steps:**
  - Background scheduled price checks + email/Discord/Telegram notifications when `price <= targetPrice`.
  - Own affiliate link wrapping if monetizing store redirects.
  - Steam wishlist import and dedicated `/games/[id]` SEO pages.
