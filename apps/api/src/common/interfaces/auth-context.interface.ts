export interface AuthContext {
  userId: string;
  organizationId: string;
  memberId: string;
  roles: string[];
  permissions: string[];
}

export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
}
