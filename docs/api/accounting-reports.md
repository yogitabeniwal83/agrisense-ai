# Accounting report definitions

Report routes accept optional `farmId`, `fieldId`, `cropCycleId`, `from`, `to`, and three-letter
`currency` filters. Transactions in different currencies are never silently combined.

- `GET /accounting/summary` returns gross income, expenses, net profit, margin, receivables,
  payables, and realized cash totals.
- `GET /accounting/reports/farm-profitability` groups revenue, cost, and profit by farm.
- `GET /accounting/reports/crop-profitability` groups by crop cycle and includes cost, revenue, and
  profit per acre after converting the cycle area with the existing area conversion utility.
- `GET /accounting/reports/expense-breakdown` groups expenses by category.
- `GET /accounting/reports/monthly` groups income and expenses by calendar month.
- `GET /accounting/reports/cash-flow` compares received income with paid expenses.

Profit is `income - expenses`. Profit margin is `(profit / income) * 100` and is `null` when income
is zero. Outstanding income is treated as receivable and outstanding expenses as payable.
