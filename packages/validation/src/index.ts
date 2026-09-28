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
