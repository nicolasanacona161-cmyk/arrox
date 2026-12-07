-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'PRICE_ALERT';

-- CreateTable
CREATE TABLE "PriceAlert" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "thresholdPct" INTEGER NOT NULL DEFAULT 3,
    "onDrop" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastPriceDate" DATE,
    "lastForecastId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PriceAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PriceAlert_productId_active_idx" ON "PriceAlert"("productId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "PriceAlert_userId_productId_key" ON "PriceAlert"("userId", "productId");

-- AddForeignKey
ALTER TABLE "PriceAlert" ADD CONSTRAINT "PriceAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceAlert" ADD CONSTRAINT "PriceAlert_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cada tendero existente arranca con una alarma sobre el producto de referencia.
INSERT INTO "PriceAlert" ("id", "userId", "productId", "updatedAt")
SELECT gen_random_uuid()::text, u."id", p."id", CURRENT_TIMESTAMP
FROM "User" u
CROSS JOIN "Product" p
WHERE u."role" = 'TENDERO' AND p."isReference" = true
ON CONFLICT ("userId", "productId") DO NOTHING;
