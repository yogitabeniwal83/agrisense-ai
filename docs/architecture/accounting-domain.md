# Accounting domain architecture

## Ledger

`FinancialTransaction` is the single reporting ledger for farm income and expenses. Each record
belongs to one organization and may be linked to a farm, field, and crop cycle. Relationships are
validated and normalized by the API before persistence. PostgreSQL decimal columns and shared
string contracts preserve monetary precision.

`ExpenseCategory` and `IncomeCategory` provide global system defaults plus organization-specific
extensions. `Counterparty` represents a vendor, customer, or both. `FinancialAttachment` stores
private metadata while the configured storage adapter stores file bytes outside the public web
root.

## Crop activity cost source of truth

When a crop activity is created with a cost, the same serializable database transaction creates a
linked `FinancialTransaction` whose source is `CROP_ACTIVITY`. The ledger transaction is the
accounting and reporting source of truth. The existing `CropActivity.cost` value remains as a
backward-compatible domain projection and is kept synchronized during activity updates. Archiving
the activity also archives its ledger entry. The unique crop-activity relation prevents duplicate
cost postings.

## Consistency and isolation

Database constraints validate positive transaction amounts, paid amounts, category/type pairing,
payment status, and attachment size. Service transactions use serializable isolation where a
read-modify-write race matters. All reads and writes include `organizationId`; related farm data is
looked up inside that tenant. Soft deletion preserves financial history and audit events record
mutations and exports.
