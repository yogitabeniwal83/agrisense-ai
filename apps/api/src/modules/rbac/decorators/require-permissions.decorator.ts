import { SetMetadata } from '@nestjs/common';
import type { PermissionCode } from '../constants/rbac.constants';

export const REQUIRED_PERMISSIONS_KEY = 'requiredPermissions';
export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);
