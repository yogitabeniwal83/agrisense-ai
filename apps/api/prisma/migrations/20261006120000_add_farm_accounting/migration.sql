CREATE TYPE "FinancialTransactionType" AS ENUM ('EXPENSE', 'INCOME');
CREATE TYPE "FinancialPaymentMethod" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'CREDIT', 'OTHER');
CREATE TYPE "FinancialPaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID');
CREATE TYPE "FinancialTransactionSource" AS ENUM ('MANUAL', 'CROP_ACTIVITY');
CREATE TYPE "CounterpartyType" AS ENUM ('VENDOR', 'CUSTOMER', 'BOTH', 'OTHER');
CREATE TYPE "FinancialAttachmentType" AS ENUM ('RECEIPT', 'INVOICE', 'BILL', 'OTHER');

CREATE TABLE "expense_categories" (
    "id" UUID NOT NULL, "organizationId" UUID, "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL, "description" VARCHAR(500), "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true, "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3), CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "expense_categories_system_scope_check" CHECK (("isSystem" = true AND "organizationId" IS NULL) OR ("isSystem" = false AND "organizationId" IS NOT NULL))
);
CREATE TABLE "income_categories" (
    "id" UUID NOT NULL, "organizationId" UUID, "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL, "description" VARCHAR(500), "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true, "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3), CONSTRAINT "income_categories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "income_categories_system_scope_check" CHECK (("isSystem" = true AND "organizationId" IS NULL) OR ("isSystem" = false AND "organizationId" IS NOT NULL))
);
CREATE TABLE "counterparties" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "type" "CounterpartyType" NOT NULL,
    "name" VARCHAR(160) NOT NULL, "email" VARCHAR(320), "phone" VARCHAR(32), "address" VARCHAR(500),
    "taxIdentifier" VARCHAR(80), "notes" VARCHAR(1000), "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3), CONSTRAINT "counterparties_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "financial_transactions" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "type" "FinancialTransactionType" NOT NULL,
    "farmId" UUID, "fieldId" UUID, "cropCycleId" UUID, "cropActivityId" UUID,
    "expenseCategoryId" UUID, "incomeCategoryId" UUID, "counterpartyId" UUID,
    "transactionDate" DATE NOT NULL, "amount" DECIMAL(18,2) NOT NULL,
    "paidAmount" DECIMAL(18,2) NOT NULL DEFAULT 0, "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "paymentMethod" "FinancialPaymentMethod" NOT NULL, "paymentStatus" "FinancialPaymentStatus" NOT NULL,
    "referenceNumber" VARCHAR(120), "title" VARCHAR(180) NOT NULL, "description" VARCHAR(2000),
    "notes" VARCHAR(2000), "source" "FinancialTransactionSource" NOT NULL DEFAULT 'MANUAL',
    "idempotencyKey" VARCHAR(120), "createdByUserId" UUID NOT NULL, "updatedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3), CONSTRAINT "financial_transactions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "financial_transactions_amount_check" CHECK ("amount" > 0),
    CONSTRAINT "financial_transactions_paid_amount_check" CHECK ("paidAmount" >= 0 AND "paidAmount" <= "amount"),
    CONSTRAINT "financial_transactions_category_check" CHECK (("type" = 'EXPENSE' AND "expenseCategoryId" IS NOT NULL AND "incomeCategoryId" IS NULL) OR ("type" = 'INCOME' AND "incomeCategoryId" IS NOT NULL AND "expenseCategoryId" IS NULL)),
    CONSTRAINT "financial_transactions_payment_status_check" CHECK (("paidAmount" = 0 AND "paymentStatus" = 'UNPAID') OR ("paidAmount" > 0 AND "paidAmount" < "amount" AND "paymentStatus" = 'PARTIALLY_PAID') OR ("paidAmount" = "amount" AND "paymentStatus" = 'PAID'))
);
CREATE TABLE "financial_attachments" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "financialTransactionId" UUID NOT NULL,
    "type" "FinancialAttachmentType" NOT NULL, "originalName" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(120) NOT NULL, "sizeBytes" INTEGER NOT NULL, "storageKey" VARCHAR(500) NOT NULL,
    "uploadedByUserId" UUID NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3), CONSTRAINT "financial_attachments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "financial_attachments_size_check" CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 5242880)
);

CREATE UNIQUE INDEX "expense_categories_organizationId_code_key" ON "expense_categories"("organizationId", "code");
CREATE UNIQUE INDEX "expense_categories_system_code_key" ON "expense_categories"("code") WHERE "organizationId" IS NULL;
CREATE INDEX "expense_categories_organizationId_isActive_deletedAt_idx" ON "expense_categories"("organizationId", "isActive", "deletedAt");
CREATE UNIQUE INDEX "income_categories_organizationId_code_key" ON "income_categories"("organizationId", "code");
CREATE UNIQUE INDEX "income_categories_system_code_key" ON "income_categories"("code") WHERE "organizationId" IS NULL;
CREATE INDEX "income_categories_organizationId_isActive_deletedAt_idx" ON "income_categories"("organizationId", "isActive", "deletedAt");
CREATE INDEX "counterparties_organizationId_type_deletedAt_idx" ON "counterparties"("organizationId", "type", "deletedAt");
CREATE INDEX "counterparties_organizationId_name_idx" ON "counterparties"("organizationId", "name");
CREATE UNIQUE INDEX "financial_transactions_cropActivityId_key" ON "financial_transactions"("cropActivityId");
CREATE UNIQUE INDEX "financial_transactions_organizationId_idempotencyKey_key" ON "financial_transactions"("organizationId", "idempotencyKey");
CREATE INDEX "financial_transactions_organizationId_type_transactionDate_deletedAt_idx" ON "financial_transactions"("organizationId", "type", "transactionDate", "deletedAt");
CREATE INDEX "financial_transactions_organizationId_farmId_transactionDate_idx" ON "financial_transactions"("organizationId", "farmId", "transactionDate");
CREATE INDEX "financial_transactions_organizationId_fieldId_transactionDate_idx" ON "financial_transactions"("organizationId", "fieldId", "transactionDate");
CREATE INDEX "financial_transactions_organizationId_cropCycleId_transactionDate_idx" ON "financial_transactions"("organizationId", "cropCycleId", "transactionDate");
CREATE INDEX "financial_transactions_organizationId_paymentStatus_deletedAt_idx" ON "financial_transactions"("organizationId", "paymentStatus", "deletedAt");
CREATE INDEX "financial_transactions_expenseCategoryId_idx" ON "financial_transactions"("expenseCategoryId");
CREATE INDEX "financial_transactions_incomeCategoryId_idx" ON "financial_transactions"("incomeCategoryId");
CREATE INDEX "financial_transactions_counterpartyId_idx" ON "financial_transactions"("counterpartyId");
CREATE UNIQUE INDEX "financial_attachments_storageKey_key" ON "financial_attachments"("storageKey");
CREATE INDEX "financial_attachments_organizationId_financialTransactionId_deletedAt_idx" ON "financial_attachments"("organizationId", "financialTransactionId", "deletedAt");

ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "income_categories" ADD CONSTRAINT "income_categories_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "income_categories" ADD CONSTRAINT "income_categories_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "counterparties" ADD CONSTRAINT "counterparties_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "counterparties" ADD CONSTRAINT "counterparties_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_farmId_fkey" FOREIGN KEY ("farmId") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "fields"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_cropCycleId_fkey" FOREIGN KEY ("cropCycleId") REFERENCES "crop_cycles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_cropActivityId_fkey" FOREIGN KEY ("cropActivityId") REFERENCES "crop_activities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_expenseCategoryId_fkey" FOREIGN KEY ("expenseCategoryId") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_incomeCategoryId_fkey" FOREIGN KEY ("incomeCategoryId") REFERENCES "income_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_counterpartyId_fkey" FOREIGN KEY ("counterpartyId") REFERENCES "counterparties"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_attachments" ADD CONSTRAINT "financial_attachments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "financial_attachments" ADD CONSTRAINT "financial_attachments_financialTransactionId_fkey" FOREIGN KEY ("financialTransactionId") REFERENCES "financial_transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "financial_attachments" ADD CONSTRAINT "financial_attachments_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
