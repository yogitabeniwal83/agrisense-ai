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

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type OrganizationInput = z.infer<typeof organizationSchema>;
export type InvitationInput = z.infer<typeof invitationSchema>;
