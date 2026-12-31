import { z } from 'zod';

export const emailSchema = z.email();

export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128)
  .regex(/[a-z]/, 'Add a lowercase letter')
  .regex(/[A-Z]/, 'Add an uppercase letter')
  .regex(/\d/, 'Add a number');
export const loginSchema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});
export const registerSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  email: z.email('Enter a valid email'),
  organizationName: z.string().trim().min(2, 'Enter your farm or organization name').max(200),
  password: passwordSchema,
});
export const profileSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(32).optional(),
});
export const organizationSchema = z.object({
  name: z.string().trim().min(2, 'Organization name is required').max(200),
});
export const invitationSchema = z.object({
  email: z.email('Enter a valid email'),
  roleCode: z.enum(['ORGANIZATION_ADMIN', 'FARM_MANAGER', 'FARM_STAFF']),
});
export const acceptInvitationSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  password: passwordSchema,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type OrganizationInput = z.infer<typeof organizationSchema>;
export type InvitationInput = z.infer<typeof invitationSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(''));
const positiveDecimal = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,8})?$/, 'Enter a valid positive area')
  .refine((value) => Number(value) > 0, 'Area must be greater than zero');
const optionalCoordinate = z
  .string()
  .trim()
  .regex(/^-?\d+(?:\.\d{1,8})?$/, 'Enter a valid coordinate')
  .optional()
  .or(z.literal(''));

export const areaUnitSchema = z.enum(['ACRE', 'HECTARE']);
export const farmTypeSchema = z.enum(['OWNED', 'LEASED', 'MANAGED', 'OTHER']);
export const farmStatusSchema = z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']);
export const fieldStatusSchema = z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']);
export const soilTypeSchema = z.enum([
  'ALLUVIAL',
  'BLACK',
  'RED',
  'LATERITE',
  'SANDY',
  'CLAY',
  'LOAM',
  'SILT',
  'OTHER',
  'UNKNOWN',
]);
export const irrigationSourceSchema = z.enum([
  'CANAL',
  'TUBE_WELL',
  'BOREWELL',
  'WELL',
  'RIVER',
  'POND',
  'RAIN_FED',
  'DRIP',
  'SPRINKLER',
  'OTHER',
]);

export const farmerProfileSchema = z.object({
  preferredLanguage: z.enum(['ENGLISH', 'HINDI']),
  dateOfBirth: optionalText(10),
  experienceYears: z.number().int().min(0).max(100).optional(),
  primaryOccupation: optionalText(120),
  educationLevel: optionalText(120),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  village: optionalText(120),
  city: optionalText(120),
  district: z.string().trim().min(2, 'District is required').max(120),
  state: z.string().trim().min(2, 'State is required').max(120),
  postalCode: optionalText(20),
  country: z.string().trim().min(2).max(120),
});

export const createFarmSchema = z.object({
  name: z.string().trim().min(2, 'Farm name is required').max(120),
  code: z
    .string()
    .trim()
    .max(40)
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'Use letters, numbers, dashes or underscores')
    .optional()
    .or(z.literal('')),
  description: optionalText(1000),
  farmType: farmTypeSchema,
  totalArea: positiveDecimal,
  areaUnit: areaUnitSchema,
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  village: optionalText(120),
  city: optionalText(120),
  district: optionalText(120),
  state: z.string().trim().min(2, 'State is required').max(120),
  postalCode: optionalText(20),
  country: z.string().trim().min(2).max(120),
  latitude: optionalCoordinate.refine(
    (value) => !value || (Number(value) >= -90 && Number(value) <= 90),
    'Latitude must be between -90 and 90',
  ),
  longitude: optionalCoordinate.refine(
    (value) => !value || (Number(value) >= -180 && Number(value) <= 180),
    'Longitude must be between -180 and 180',
  ),
  soilType: soilTypeSchema.optional(),
  irrigationSources: z.array(irrigationSourceSchema).max(10),
});
export const updateFarmSchema = createFarmSchema
  .partial()
  .extend({ status: z.enum(['ACTIVE', 'INACTIVE']).optional() });

export const createFieldSchema = z.object({
  name: z.string().trim().min(2, 'Field name is required').max(120),
  code: z
    .string()
    .trim()
    .max(40)
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'Use letters, numbers, dashes or underscores')
    .optional()
    .or(z.literal('')),
  description: optionalText(1000),
  area: positiveDecimal,
  areaUnit: areaUnitSchema,
  soilType: soilTypeSchema.optional(),
  latitude: optionalCoordinate.refine(
    (value) => !value || (Number(value) >= -90 && Number(value) <= 90),
    'Latitude must be between -90 and 90',
  ),
  longitude: optionalCoordinate.refine(
    (value) => !value || (Number(value) >= -180 && Number(value) <= 180),
    'Longitude must be between -180 and 180',
  ),
});
export const updateFieldSchema = createFieldSchema
  .partial()
  .extend({ status: z.enum(['ACTIVE', 'INACTIVE']).optional() });
export const farmFiltersSchema = z.object({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  status: farmStatusSchema.optional(),
  farmType: farmTypeSchema.optional(),
});
export const fieldFiltersSchema = z.object({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  farmId: z.string().optional(),
  status: fieldStatusSchema.optional(),
  soilType: soilTypeSchema.optional(),
});

export type FarmerProfileInput = z.infer<typeof farmerProfileSchema>;
export type CreateFarmInput = z.infer<typeof createFarmSchema>;
export type UpdateFarmInput = z.infer<typeof updateFarmSchema>;
export type CreateFieldInput = z.infer<typeof createFieldSchema>;
export type UpdateFieldInput = z.infer<typeof updateFieldSchema>;
export type FarmFilters = z.infer<typeof farmFiltersSchema>;
export type FieldFilters = z.infer<typeof fieldFiltersSchema>;

export const cropSeasonSchema = z.enum(['RABI', 'KHARIF', 'ZAID', 'PERENNIAL', 'OTHER']);
export const cropCycleStatusSchema = z.enum([
  'PLANNED',
  'ACTIVE',
  'HARVESTED',
  'FAILED',
  'CANCELLED',
  'ARCHIVED',
]);
export const cropActivityTypeSchema = z.enum([
  'LAND_PREPARATION',
  'SOWING',
  'TRANSPLANTING',
  'IRRIGATION',
  'FERTILIZER',
  'PESTICIDE',
  'HERBICIDE',
  'WEEDING',
  'INSPECTION',
  'HARVEST',
  'OTHER',
]);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const createCropCycleSchema = z
  .object({
    farmId: z.string().uuid('Select a farm'),
    fieldId: z.string().uuid('Select a field'),
    cropId: z.string().uuid('Select a crop'),
    cropVarietyId: z.string().uuid().optional().or(z.literal('')),
    name: z.string().trim().min(2, 'Cycle name is required').max(160),
    season: cropSeasonSchema,
    seasonYear: z.string().trim().min(4).max(20),
    sowingDate: dateSchema,
    expectedHarvestDate: dateSchema.optional().or(z.literal('')),
    cultivationArea: positiveDecimal,
    areaUnit: areaUnitSchema,
    expectedYield: positiveDecimal.optional().or(z.literal('')),
    expectedYieldUnit: optionalText(40),
    notes: optionalText(2000),
  })
  .superRefine((value, context) => {
    if (value.expectedHarvestDate && value.expectedHarvestDate < value.sowingDate)
      context.addIssue({
        code: 'custom',
        path: ['expectedHarvestDate'],
        message: 'Expected harvest must be on or after sowing',
      });
    if (value.expectedYield && !value.expectedYieldUnit)
      context.addIssue({
        code: 'custom',
        path: ['expectedYieldUnit'],
        message: 'Yield unit is required when expected yield is provided',
      });
  });

export const harvestCropCycleSchema = z.object({
  actualHarvestDate: dateSchema,
  actualYield: positiveDecimal.optional().or(z.literal('')),
  actualYieldUnit: optionalText(40),
  notes: optionalText(2000),
});
export const failCropCycleSchema = z.object({
  reason: z.string().trim().min(2).max(1000),
  date: dateSchema,
  notes: optionalText(2000),
});
export const changeCropStageSchema = z.object({
  stageDefinitionId: z.string().uuid(),
  startedAt: dateSchema,
  notes: optionalText(1000),
});
export const createCropActivitySchema = z.object({
  type: cropActivityTypeSchema,
  title: z.string().trim().min(2).max(160),
  description: optionalText(2000),
  activityDate: dateSchema,
  quantity: positiveDecimal.optional().or(z.literal('')),
  unit: optionalText(40),
  cost: positiveDecimal.optional().or(z.literal('')),
  currency: z.string().trim().length(3).default('INR'),
});
export const cropCycleFiltersSchema = z.object({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  farmId: z.string().uuid().optional(),
  fieldId: z.string().uuid().optional(),
  cropId: z.string().uuid().optional(),
  status: cropCycleStatusSchema.optional(),
  season: cropSeasonSchema.optional(),
  seasonYear: z.string().optional(),
});

export type CreateCropCycleInput = z.infer<typeof createCropCycleSchema>;
export type HarvestCropCycleInput = z.infer<typeof harvestCropCycleSchema>;
export type FailCropCycleInput = z.infer<typeof failCropCycleSchema>;
export type ChangeCropStageInput = z.infer<typeof changeCropStageSchema>;
export type CreateCropActivityInput = z.infer<typeof createCropActivitySchema>;
export type CropCycleFilters = z.infer<typeof cropCycleFiltersSchema>;

export const diseaseDetectionSelectionSchema = z.object({
  cropCycleId: z.string().uuid('Select an active crop cycle'),
});

export type DiseaseDetectionSelectionInput = z.infer<typeof diseaseDetectionSelectionSchema>;

export const financialTransactionTypeSchema = z.enum(['EXPENSE', 'INCOME']);
export const financialPaymentMethodSchema = z.enum([
  'CASH',
  'UPI',
  'BANK_TRANSFER',
  'CHEQUE',
  'CARD',
  'CREDIT',
  'OTHER',
]);
export const financialPaymentStatusSchema = z.enum(['UNPAID', 'PARTIALLY_PAID', 'PAID']);
export const counterpartyTypeSchema = z.enum(['VENDOR', 'CUSTOMER', 'BOTH', 'OTHER']);
const moneySchema = z.string().regex(/^\d+(?:\.\d{1,2})?$/, 'Enter a valid monetary amount');

export const financialTransactionSchema = z
  .object({
    farmId: z.string().uuid().optional().or(z.literal('')),
    fieldId: z.string().uuid().optional().or(z.literal('')),
    cropCycleId: z.string().uuid().optional().or(z.literal('')),
    expenseCategoryId: z.string().uuid().optional().or(z.literal('')),
    incomeCategoryId: z.string().uuid().optional().or(z.literal('')),
    counterpartyId: z.string().uuid().optional().or(z.literal('')),
    transactionDate: dateSchema,
    amount: moneySchema.refine((value) => Number(value) > 0, 'Amount must be greater than zero'),
    paidAmount: moneySchema.default('0'),
    currency: z.string().trim().length(3).default('INR'),
    paymentMethod: financialPaymentMethodSchema,
    title: z.string().trim().min(2).max(180),
    description: optionalText(2000),
    notes: optionalText(2000),
    referenceNumber: optionalText(120),
    idempotencyKey: optionalText(120),
  })
  .superRefine((value, context) => {
    if (Number(value.paidAmount) > Number(value.amount))
      context.addIssue({
        code: 'custom',
        path: ['paidAmount'],
        message: 'Paid amount cannot exceed amount',
      });
  });

export const counterpartySchema = z.object({
  type: counterpartyTypeSchema,
  name: z.string().trim().min(2).max(160),
  email: z.string().email().optional().or(z.literal('')),
  phone: optionalText(32),
  address: optionalText(500),
  taxIdentifier: optionalText(80),
  notes: optionalText(1000),
});

export const financialCategorySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),
  name: z.string().trim().min(2).max(120),
  description: optionalText(500),
});

export const financialTransactionFiltersSchema = z.object({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(100).default(20),
  type: financialTransactionTypeSchema.optional(),
  farmId: z.string().uuid().optional(),
  fieldId: z.string().uuid().optional(),
  cropCycleId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  counterpartyId: z.string().uuid().optional(),
  paymentStatus: financialPaymentStatusSchema.optional(),
  paymentMethod: financialPaymentMethodSchema.optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  minAmount: moneySchema.optional(),
  maxAmount: moneySchema.optional(),
  search: z.string().optional(),
});

export const accountingReportFiltersSchema = z.object({
  farmId: z.string().uuid().optional(),
  fieldId: z.string().uuid().optional(),
  cropCycleId: z.string().uuid().optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  currency: z.string().length(3).default('INR'),
});

export type FinancialTransactionInput = z.infer<typeof financialTransactionSchema>;
export type CounterpartyInput = z.infer<typeof counterpartySchema>;
export type FinancialCategoryInput = z.infer<typeof financialCategorySchema>;
export type FinancialTransactionFilters = z.infer<typeof financialTransactionFiltersSchema>;
export type AccountingReportFilters = z.infer<typeof accountingReportFiltersSchema>;

export const marketPriceUnitSchema = z.enum(['KG', 'QUINTAL', 'TONNE']);
export const marketWatchDirectionSchema = z.enum(['ABOVE', 'BELOW']);
export const marketTargetPriceSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, 'Enter a valid monetary amount with up to 2 decimals')
  .refine((value) => Number(value) > 0, 'Target price must be greater than zero');
export const marketWatchSchema = z
  .object({
    cropId: z.string().uuid(),
    marketId: z.string().uuid().optional().or(z.literal('')),
    state: optionalText(120),
    district: optionalText(120),
    targetPrice: marketTargetPriceSchema,
    currency: z.string().trim().length(3).default('INR'),
    unit: marketPriceUnitSchema.default('QUINTAL'),
    direction: marketWatchDirectionSchema,
  })
  .superRefine((value, context) => {
    if (!value.marketId && !value.state && !value.district)
      context.addIssue({
        code: 'custom',
        path: ['marketId'],
        message: 'Select a market or enter a state/district scope',
      });
  });

export const marketPriceFiltersSchema = z.object({
  cropId: z.string().uuid().optional(),
  marketId: z.string().uuid().optional(),
  farmId: z.string().uuid().optional(),
  fieldId: z.string().uuid().optional(),
  state: z.string().trim().optional(),
  district: z.string().trim().optional(),
  unit: marketPriceUnitSchema.optional(),
  currency: z.string().trim().length(3).optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
});

export type MarketWatchInput = z.infer<typeof marketWatchSchema>;
export type MarketPriceFilters = z.infer<typeof marketPriceFiltersSchema>;
