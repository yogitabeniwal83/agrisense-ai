# Accounting database model

Migration `20261006120000_add_farm_accounting` adds the accounting enums and these tables:

- `expense_categories` and `income_categories` for global/system and tenant categories
- `counterparties` for tenant vendors and customers
- `financial_transactions` for the income/expense ledger
- `financial_attachments` for private receipt/invoice metadata

Amounts use `DECIMAL(18,2)`. Foreign keys connect transactions to organizations, farms, fields,
crop cycles, crop activities, categories, counterparties, and audit users. A partial unique index
protects global category codes, tenant/code indexes prevent duplicate organization categories, and
`crop_activity_id` is unique so one activity cost creates exactly one ledger entry.

The migration is additive and does not transform existing crop activity costs. New or updated
cost-bearing activities create linked ledger entries. Existing activity rows remain intact and can
be reconciled explicitly if a deployment needs historical accounting imports.
