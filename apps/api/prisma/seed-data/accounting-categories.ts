export const EXPENSE_CATEGORY_SEEDS = [
  'SEEDS',
  'FERTILIZER',
  'PESTICIDE',
  'HERBICIDE',
  'LABOUR',
  'IRRIGATION',
  'MACHINERY',
  'FUEL',
  'ELECTRICITY',
  'LAND_PREPARATION',
  'TRANSPORT',
  'STORAGE',
  'RENT',
  'LEASE',
  'REPAIR_MAINTENANCE',
  'SOIL_TESTING',
  'PACKAGING',
  'INSURANCE',
  'OTHER',
] as const;

export const INCOME_CATEGORY_SEEDS = [
  'CROP_SALE',
  'BYPRODUCT_SALE',
  'EQUIPMENT_RENTAL',
  'LAND_RENT',
  'SUBSIDY',
  'INSURANCE_CLAIM',
  'OTHER',
] as const;

export function categoryName(code: string) {
  return code
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
