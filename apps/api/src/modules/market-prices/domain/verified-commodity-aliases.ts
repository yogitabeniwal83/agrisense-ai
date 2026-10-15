/**
 * Explicit provider terminology verified against the configured official
 * data.gov.in AGMARKNET resource. Crop codes are used so a renamed crop does
 * not silently acquire an alias. Never add inferred, fuzzy, or partial names.
 */
const VERIFIED_DATA_GOV_IN_COMMODITY_ALIASES: Readonly<Record<string, readonly string[]>> = {
  SOYBEAN: ['Soyabean'],
};

export function verifiedCommodityAliases(provider: string, cropCode: string) {
  if (provider !== 'data-gov-in') return [];
  return VERIFIED_DATA_GOV_IN_COMMODITY_ALIASES[cropCode] ?? [];
}
