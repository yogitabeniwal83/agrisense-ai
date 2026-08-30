export type UserRole =
  | 'SUPER_ADMIN'
  | 'ORGANIZATION_OWNER'
  | 'ORGANIZATION_ADMIN'
  | 'FARM_MANAGER'
  | 'FARM_STAFF'
  | 'BUSINESS_OWNER'
  | 'BUSINESS_STAFF';

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface AuthUser {
  id: string;
  email: string | null;
  firstName: string;
  lastName: string;
}
export interface Organization {
  id: string;
  name: string;
  type: 'FARMER' | 'AGRI_BUSINESS' | 'FPO' | 'ENTERPRISE';
  status?: string;
  _count?: { memberships: number };
}
export interface AuthSession {
  accessToken: string;
  user: AuthUser;
  organization: Organization;
}
export interface Profile extends AuthUser {
  phone: string | null;
  status: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  authorization: { roles: UserRole[]; permissions: string[] };
  memberships: Array<{
    id: string;
    joinedAt: string;
    organization: Organization;
    roles: Array<{ role: { code: UserRole; name: string } }>;
  }>;
}
export interface OrganizationMember {
  id: string;
  status: string;
  joinedAt: string;
  user: AuthUser;
  roles: Array<{ role: { code: UserRole; name: string } }>;
}
export interface Invitation {
  id: string;
  email: string;
  status: string;
  expiresAt: string;
  role: { code: UserRole; name: string };
}
