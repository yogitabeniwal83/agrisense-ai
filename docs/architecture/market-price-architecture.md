# Market price architecture

The module separates provider, normalization, persistence, cache, intelligence, watch evaluation,
and HTTP concerns. `MarketPriceProvider` is the boundary for official data adapters. The
data.gov.in adapter validates required region, commodity, date, and non-negative min/max/modal
values while preserving variety and grade. Provider market identifiers are deterministic; missing
coordinates are never guessed.

`MarketCommodityMapping` is the explicit crop-master bridge to provider commodity identifiers. On
startup, and before a scheduled synchronization batch, the mapping bootstrap asks the configured
provider to verify currently unmapped active crop names. It creates a mapping only for a unique,
exact case-and-whitespace-normalized provider value. A small code-keyed allowlist may supply an
explicit provider terminology alias that has been verified against the official resource; exact
matches always take priority. Existing mappings are never overwritten, and partial, fuzzy,
unverified alias, scientific-name, and ambiguous matches remain unmapped.
`MarketPriceObservation` stores immutable dated source observations with a hash deduplication key.
`AgriculturalMarket` stores the provider market master. No fabricated prices or mappings are seeded.

Redis caches normalized query envelopes using parameter hashes. Memory is a process-local fallback;
stale cached data is served only inside the configured stale window and is visibly labelled. The
scheduled sync runs only when `MARKET_PRICE_SYNC_ENABLED=true`, batches mapped active/planned crops
and watches, and isolates provider failures so one failed commodity does not stop the batch.

Tenant isolation applies to farm/field location resolution, crop-cycle intelligence, watches, and
alerts. Reference market and price observations are shared source data; organization-owned actions
are scoped by `organizationId` and guarded by RBAC.
