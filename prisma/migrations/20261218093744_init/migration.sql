-- CreateTable
CREATE TABLE "Game" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cheapSharkId" TEXT NOT NULL,
    "steamAppId" TEXT,
    "title" TEXT NOT NULL,
    "thumb" TEXT NOT NULL,
    "targetPrice" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "PriceSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "storeName" TEXT NOT NULL,
    "price" REAL NOT NULL,
    "retailPrice" REAL NOT NULL,
    "isOnSale" BOOLEAN NOT NULL DEFAULT false,
    "dealUrl" TEXT NOT NULL,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PriceSnapshot_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Store" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cheapSharkStoreId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "iconUrl" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Game_cheapSharkId_key" ON "Game"("cheapSharkId");

-- CreateIndex
CREATE INDEX "PriceSnapshot_gameId_recordedAt_idx" ON "PriceSnapshot"("gameId", "recordedAt");

-- CreateIndex
CREATE INDEX "PriceSnapshot_gameId_storeId_recordedAt_idx" ON "PriceSnapshot"("gameId", "storeId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Store_cheapSharkStoreId_key" ON "Store"("cheapSharkStoreId");
