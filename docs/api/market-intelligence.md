# Market intelligence and farm economics

Market intelligence is deterministic. It summarizes comparable historical modal prices, identifies
up/down/stable movement, compares nearby market values, and reports delayed data. It is not a price
forecast, trading recommendation, buyer quote, or guaranteed sale value.

`GET /api/v1/market-prices/crop-cycles/:cropCycleId/intelligence` combines:

- the tenant-scoped crop cycle and farm region;
- the latest compatible mapped market observation;
- actual harvested yield, or expected yield for a non-harvested cycle;
- recorded Prompt 006 crop-cycle expenses in the same currency.

Supported yield conversions are kilograms, quintals, and tonnes. Unsupported or missing units do
not produce an estimate. Illustrative market value equals normalized yield multiplied by modal
price; illustrative margin subtracts recorded crop costs. Actual `CROP_SALE` accounting income is
kept separate and is never overwritten by the estimate.
