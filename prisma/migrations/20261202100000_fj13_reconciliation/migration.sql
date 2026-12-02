-- CreateTable
CREATE TABLE "ReconciliationMismatch" (
    "id" TEXT NOT NULL,
    "runAt" TIMESTAMP(3) NOT NULL,
    "accountId" TEXT NOT NULL,
    "stripeSubscriptionId" TEXT,
    "expected" TEXT NOT NULL,
    "actual" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReconciliationMismatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReconciliationMismatch_runAt_idx" ON "ReconciliationMismatch"("runAt");

-- CreateIndex
CREATE INDEX "ReconciliationMismatch_accountId_idx" ON "ReconciliationMismatch"("accountId");


-- FJ13: findings are append-only for the app.
GRANT SELECT, INSERT ON TABLE "ReconciliationMismatch" TO sf_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "ReconciliationMismatch" FROM sf_app;
