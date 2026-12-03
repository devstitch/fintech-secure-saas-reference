-- CreateTable
CREATE TABLE "RefundAlert" (
    "id" TEXT NOT NULL,
    "approverId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefundAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RefundAlert_approverId_day_kind_key" ON "RefundAlert"("approverId", "day", "kind");


-- FJ12: the app records alerts but never edits or deletes them.
GRANT SELECT, INSERT ON TABLE "RefundAlert" TO sf_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "RefundAlert" FROM sf_app;
