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

Alert-worthy rules and normalized provider events are converted into the same persisted alert model
without merging their identities. AgriSense-rule fingerprints include organization, farm, optional
field, source, and rule type. Provider fingerprints prefer provider name plus external event ID; when
no event ID exists they use provider, type, normalized title, and exact start time. Location and
source remain part of every fingerprint, so the same event at another farm/field does not collide and
a provider warning cannot merge with a similarly titled AgriSense rule.

Rule alerts no longer present in the latest evaluation are expired. Provider alerts no longer
returned by the same provider for the same location are also expired, and elapsed end times are
enforced after persistence. A later occurrence starts as a new alert without inheriting per-user
acknowledgements from the expired occurrence.

The current Open-Meteo `/v1/forecast` integration does not return authoritative alert/event objects.
Its normalized `providerAlerts` collection therefore remains empty; rain, wind, temperature, and
other threshold-based warnings continue to use `AGRISENSE_RULE`.

Thresholds are configuration, so operators can review and change policy without rewriting the
provider adapter. They should be validated for the deployment region before production use.
