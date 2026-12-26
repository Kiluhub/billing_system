/*
  Warnings:

  - A unique constraint covering the columns `[portalToken]` on the table `routers` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "routers" ADD COLUMN     "portalToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "routers_portalToken_key" ON "routers"("portalToken");
