# Agricultural market prices API

The `/api/v1/market-prices` API exposes authenticated, permission-gated agricultural market data.
The initial adapter targets the Government of India data.gov.in AGMARKNET daily mandi dataset.
Set `MARKET_PRICE_PROVIDER_API_KEY` and the verified dataset `MARKET_PRICE_RESOURCE_ID`; the API
returns `MARKET_PROVIDER_NOT_CONFIGURED` when either is absent. It never substitutes mock prices.

The mapping bootstrap verifies unmapped active crop names against values returned by that exact
provider resource. It creates a `MarketCommodityMapping` only for one unique, exact
case-and-whitespace-normalized match and preserves all existing mappings unchanged. Partial, fuzzy,
alias, scientific-name, and ambiguous matches remain unavailable for manual review. For records
without a provider commodity code, the adapter's identifier is the normalized provider commodity
name, such as lower-case words joined with hyphens. The standard seed intentionally creates neither
mappings nor observations.

Known provider terminology differences are permitted only through the code-keyed verified alias
allowlist. The current data.gov.in resource uses `Soyabean` for the AgriSense `SOYBEAN` crop. No
Sugarcane alias is configured: `Sugar` and `Gur(Jaggery)` are different commodities and must not be
used as substitutes.

## Read endpoints

- `GET /markets` lists the persisted provider market master.
- `GET /relevant-markets` ranks markets by district/state and uses distance only when reliable
  coordinates exist on both locations.
- `GET /latest`, `/crops/:cropId/latest`, and `/markets/:marketId/latest` return latest comparable
  observations.
- `GET /history` returns observations for a crop or market.
- `GET /compare` compares only matching currency, unit, and grade.
- `GET /crops/:cropId/summary` returns deterministic trends and recent statistics.

Every response identifies the provider and fetch time. Cached responses explicitly expose
`cached` and `stale`; the farmer portal labels values as **Latest Available Price**.

## Watches and alerts

`GET/POST/PATCH/DELETE /watches` manage organization-scoped target-price watches. A watch records
crop, optional market/region, target, direction, currency, and unit. The synchronization service
evaluates a watch only against compatible observations. A condition latch prevents repeated alerts
while a threshold remains continuously true and resets after the condition becomes false.

`GET /alerts` and `POST /alerts/:alertId/acknowledge` are organization-scoped. Acknowledgement does
not alter source observations.

## Errors

Provider credentials and upstream payloads are never returned to clients. Missing mappings,
unavailable providers, incompatible comparisons, and unavailable data use explicit API codes.
