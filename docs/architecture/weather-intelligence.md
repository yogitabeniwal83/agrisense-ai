# Deterministic weather intelligence

Weather insights are transparent threshold rules, not ML predictions or treatment prescriptions.
The service evaluates normalized current/hourly/daily observations against environment-configured
limits for:

- heavy rain and elevated rain probability
- high and low temperatures
- high humidity
- strong wind
- frost risk
- a forecast dry period
- weather-related operational caution

Each result contains a stable type, level, title, explanation, and any active crop/stage contexts
found for the farm or field. Crop context explains relevance but does not alter agronomic treatment,
chemical choice, dose, or irrigation volume.

Alert-worthy rules are converted into persisted alerts. Fingerprints include organization, farm,
optional field, alert type, and an hourly start bucket (or provider external ID). This provides
deterministic deduplication while allowing genuinely new events. Rule alerts no longer present in the
latest evaluation are expired; elapsed alerts are also expired during evaluation and listing.

Thresholds are configuration, so operators can review and change policy without rewriting the
provider adapter. They should be validated for the deployment region before production use.
