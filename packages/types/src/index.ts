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

export type PreferredLanguage = 'ENGLISH' | 'HINDI';
export type AreaUnit = 'ACRE' | 'HECTARE';
export type FarmType = 'OWNED' | 'LEASED' | 'MANAGED' | 'OTHER';
export type FarmStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
export type FieldStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
export type SoilType =
  | 'ALLUVIAL'
  | 'BLACK'
  | 'RED'
  | 'LATERITE'
  | 'SANDY'
  | 'CLAY'
  | 'LOAM'
  | 'SILT'
  | 'OTHER'
  | 'UNKNOWN';
export type IrrigationSource =
  | 'CANAL'
  | 'TUBE_WELL'
  | 'BOREWELL'
  | 'WELL'
  | 'RIVER'
  | 'POND'
  | 'RAIN_FED'
  | 'DRIP'
  | 'SPRINKLER'
  | 'OTHER';

export interface FarmerProfileData {
  id: string;
  preferredLanguage: PreferredLanguage;
  dateOfBirth: string | null;
  experienceYears: number | null;
  primaryOccupation: string | null;
  educationLevel: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  village: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  postalCode: string | null;
  country: string;
}

export interface FarmerProfileResponse {
  user: AuthUser & { phone: string | null };
  profile: FarmerProfileData | null;
  profileCompleted: boolean;
}

export interface Farm {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  farmType: FarmType;
  totalArea: string;
  areaUnit: AreaUnit;
  addressLine1: string | null;
  addressLine2: string | null;
  village: string | null;
  city: string | null;
  district: string | null;
  state: string;
  postalCode: string | null;
  country: string;
  latitude: string | null;
  longitude: string | null;
  irrigationSources: IrrigationSource[];
  soilType: SoilType | null;
  status: FarmStatus;
  createdAt: string;
  updatedAt: string;
  _count?: { fields: number };
}

export interface FarmSummary extends Farm {
  fieldCount: number;
  activeFieldCount: number;
  allocatedArea: string;
  remainingArea: string;
}

export interface Field {
  id: string;
  farmId: string;
  name: string;
  code: string | null;
  description: string | null;
  area: string;
  areaUnit: AreaUnit;
  soilType: SoilType | null;
  latitude: string | null;
  longitude: string | null;
  status: FieldStatus;
  createdAt: string;
  updatedAt: string;
  farm: { id: string; name: string; totalArea?: string; areaUnit?: AreaUnit; status?: FarmStatus };
}

export type FieldSummary = Field;

export interface PaginatedResponse<T> {
  items: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface FarmerDashboard {
  farmer: { firstName: string; profileCompleted: boolean };
  organization: { id: string; name: string };
  farms: { total: number; active: number; totalAreaAcres: string };
  fields: { total: number; active: number; allocatedAreaAcres: string };
  recentFarms: Farm[];
}
