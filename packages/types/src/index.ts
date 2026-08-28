export type UserRole =
  'SUPER_ADMIN' | 'FARMER' | 'FARM_MANAGER' | 'BUSINESS_OWNER' | 'BUSINESS_STAFF';

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}
