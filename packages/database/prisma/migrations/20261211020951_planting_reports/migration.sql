-- CreateEnum
CREATE TYPE "PlantingKind" AS ENUM ('OFFICIAL', 'INTENTION');

-- CreateTable
CREATE TABLE "PlantingReport" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "semester" INTEGER NOT NULL,
    "kind" "PlantingKind" NOT NULL,
    "plantedHa" INTEGER NOT NULL,
    "productionT" INTEGER,
    "publishedAt" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlantingReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlantingReport_publishedAt_idx" ON "PlantingReport"("publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PlantingReport_year_semester_kind_key" ON "PlantingReport"("year", "semester", "kind");
