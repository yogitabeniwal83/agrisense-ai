# Accounting API

All routes use the `/api/v1/accounting` prefix, require a valid access token, and are scoped to the
authenticated organization. Monetary values are decimal strings; they are never serialized as
binary floating-point values.

## Transactions

- `POST /expenses` and `POST /income` create manual ledger entries.
- `GET /transactions` supports pagination, search, type, payment, date, amount, farm, field, crop
  cycle, category, and counterparty filters.
- `GET /transactions/:id`, `PATCH /transactions/:id`, and `DELETE /transactions/:id` read, update,
  and soft-delete a transaction.
- `GET /export/transactions` returns at most 5,000 tenant-scoped records as CSV. Cells beginning
  with spreadsheet formula characters are escaped.

The API derives farm and field identifiers from a selected crop cycle, and derives the farm from a
selected field. Conflicting identifiers are rejected. `idempotencyKey` may be supplied to make a
create retry return the original transaction.

Payment status is derived from `amount` and `paidAmount`: zero is `UNPAID`, an intermediate value
is `PARTIALLY_PAID`, and the full amount is `PAID`. The database also enforces these invariants.

## Categories and counterparties

Expense and income categories are available below `/categories/expenses` and
`/categories/income`. Global system categories are seeded and cannot be edited or removed;
authorized owners can manage organization categories. Counterparties are managed below
`/counterparties`. Stored tax identifiers are never returned in list/detail responses; only a
`hasTaxIdentifier` flag is exposed.

## Attachments

Attachments are added at `POST /transactions/:id/attachments`, listed with the transaction, read
from `GET /attachments/:id/content`, and soft-deleted through `DELETE /attachments/:id`. The API
accepts PDF, PNG, and JPEG files up to 5 MB, validates their file signature, and stores them in a
private server-side location configured by `ACCOUNTING_STORAGE_PATH`. This local adapter can be
replaced with object storage without changing the accounting domain.

## Permissions

Accounting uses separate read, create, update, delete, category management, counterparty,
reporting, and export permissions. The global permission guard and service-level organization
filters enforce both authorization and tenant isolation.
