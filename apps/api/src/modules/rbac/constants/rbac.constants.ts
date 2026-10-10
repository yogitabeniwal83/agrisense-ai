export const ROLE_CODES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ORGANIZATION_OWNER: 'ORGANIZATION_OWNER',
  ORGANIZATION_ADMIN: 'ORGANIZATION_ADMIN',
  FARM_MANAGER: 'FARM_MANAGER',
  FARM_STAFF: 'FARM_STAFF',
  BUSINESS_OWNER: 'BUSINESS_OWNER',
  BUSINESS_STAFF: 'BUSINESS_STAFF',
} as const;

export const PERMISSION_CODES = {
  ORGANIZATION_READ: 'organization.read',
  ORGANIZATION_UPDATE: 'organization.update',
  MEMBER_READ: 'member.read',
  MEMBER_INVITE: 'member.invite',
  MEMBER_UPDATE: 'member.update',
  MEMBER_REMOVE: 'member.remove',
  PROFILE_READ: 'profile.read',
  PROFILE_UPDATE: 'profile.update',
  FARM_READ: 'farm.read',
  FARM_CREATE: 'farm.create',
  FARM_UPDATE: 'farm.update',
  FARM_DELETE: 'farm.delete',
  FIELD_READ: 'field.read',
  FIELD_CREATE: 'field.create',
  FIELD_UPDATE: 'field.update',
  FIELD_DELETE: 'field.delete',
  CROP_CYCLE_READ: 'crop_cycle.read',
  CROP_CYCLE_CREATE: 'crop_cycle.create',
  CROP_CYCLE_UPDATE: 'crop_cycle.update',
  CROP_CYCLE_DELETE: 'crop_cycle.delete',
  CROP_STAGE_READ: 'crop_stage.read',
  CROP_STAGE_UPDATE: 'crop_stage.update',
  CROP_ACTIVITY_READ: 'crop_activity.read',
  CROP_ACTIVITY_CREATE: 'crop_activity.create',
  CROP_ACTIVITY_UPDATE: 'crop_activity.update',
  CROP_ACTIVITY_DELETE: 'crop_activity.delete',
  WEATHER_READ: 'weather.read',
  WEATHER_ALERT_READ: 'weather_alert.read',
  WEATHER_ALERT_ACKNOWLEDGE: 'weather_alert.acknowledge',
  ACCOUNTING_READ: 'accounting.read',
  ACCOUNTING_TRANSACTION_CREATE: 'accounting.transaction.create',
  ACCOUNTING_TRANSACTION_UPDATE: 'accounting.transaction.update',
  ACCOUNTING_TRANSACTION_DELETE: 'accounting.transaction.delete',
  ACCOUNTING_CATEGORY_MANAGE: 'accounting.category.manage',
  ACCOUNTING_COUNTERPARTY_READ: 'accounting.counterparty.read',
  ACCOUNTING_COUNTERPARTY_CREATE: 'accounting.counterparty.create',
  ACCOUNTING_COUNTERPARTY_UPDATE: 'accounting.counterparty.update',
  ACCOUNTING_COUNTERPARTY_DELETE: 'accounting.counterparty.delete',
  ACCOUNTING_REPORT_READ: 'accounting.report.read',
  ACCOUNTING_EXPORT: 'accounting.export',
} as const;

export type RoleCode = (typeof ROLE_CODES)[keyof typeof ROLE_CODES];
export type PermissionCode = (typeof PERMISSION_CODES)[keyof typeof PERMISSION_CODES];

export const FARMER_ASSIGNABLE_ROLES: RoleCode[] = [
  ROLE_CODES.ORGANIZATION_ADMIN,
  ROLE_CODES.FARM_MANAGER,
  ROLE_CODES.FARM_STAFF,
];

const allPermissions = Object.values(PERMISSION_CODES);

export const ROLE_DEFINITIONS: Array<{
  code: RoleCode;
  name: string;
  description: string;
  permissions: PermissionCode[];
}> = [
  {
    code: ROLE_CODES.SUPER_ADMIN,
    name: 'Super Admin',
    description: 'Platform-wide administrative role created only through an explicit seed.',
    permissions: allPermissions,
  },
  {
    code: ROLE_CODES.ORGANIZATION_OWNER,
    name: 'Organization Owner',
    description: 'Owns and manages a farmer organization.',
    permissions: allPermissions,
  },
  {
    code: ROLE_CODES.ORGANIZATION_ADMIN,
    name: 'Organization Admin',
    description: 'Administers organization members and operational data.',
    permissions: allPermissions,
  },
  {
    code: ROLE_CODES.FARM_MANAGER,
    name: 'Farm Manager',
    description: 'Manages farm and field operations without organization administration.',
    permissions: [
      PERMISSION_CODES.ORGANIZATION_READ,
      PERMISSION_CODES.MEMBER_READ,
      PERMISSION_CODES.PROFILE_READ,
      PERMISSION_CODES.PROFILE_UPDATE,
      PERMISSION_CODES.FARM_READ,
      PERMISSION_CODES.FARM_CREATE,
      PERMISSION_CODES.FARM_UPDATE,
      PERMISSION_CODES.FIELD_READ,
      PERMISSION_CODES.FIELD_CREATE,
      PERMISSION_CODES.FIELD_UPDATE,
      PERMISSION_CODES.CROP_CYCLE_READ,
      PERMISSION_CODES.CROP_CYCLE_CREATE,
      PERMISSION_CODES.CROP_CYCLE_UPDATE,
      PERMISSION_CODES.CROP_STAGE_READ,
      PERMISSION_CODES.CROP_STAGE_UPDATE,
      PERMISSION_CODES.CROP_ACTIVITY_READ,
      PERMISSION_CODES.CROP_ACTIVITY_CREATE,
      PERMISSION_CODES.CROP_ACTIVITY_UPDATE,
      PERMISSION_CODES.WEATHER_READ,
      PERMISSION_CODES.WEATHER_ALERT_READ,
      PERMISSION_CODES.WEATHER_ALERT_ACKNOWLEDGE,
      PERMISSION_CODES.ACCOUNTING_READ,
      PERMISSION_CODES.ACCOUNTING_TRANSACTION_CREATE,
      PERMISSION_CODES.ACCOUNTING_TRANSACTION_UPDATE,
      PERMISSION_CODES.ACCOUNTING_TRANSACTION_DELETE,
      PERMISSION_CODES.ACCOUNTING_COUNTERPARTY_READ,
      PERMISSION_CODES.ACCOUNTING_COUNTERPARTY_CREATE,
      PERMISSION_CODES.ACCOUNTING_COUNTERPARTY_UPDATE,
      PERMISSION_CODES.ACCOUNTING_COUNTERPARTY_DELETE,
      PERMISSION_CODES.ACCOUNTING_REPORT_READ,
      PERMISSION_CODES.ACCOUNTING_EXPORT,
    ],
  },
  {
    code: ROLE_CODES.FARM_STAFF,
    name: 'Farm Staff',
    description: 'Reads assigned organization, farm, and field information.',
    permissions: [
      PERMISSION_CODES.ORGANIZATION_READ,
      PERMISSION_CODES.PROFILE_READ,
      PERMISSION_CODES.PROFILE_UPDATE,
      PERMISSION_CODES.FARM_READ,
      PERMISSION_CODES.FIELD_READ,
      PERMISSION_CODES.CROP_CYCLE_READ,
      PERMISSION_CODES.CROP_STAGE_READ,
      PERMISSION_CODES.CROP_ACTIVITY_READ,
      PERMISSION_CODES.CROP_ACTIVITY_CREATE,
      PERMISSION_CODES.WEATHER_READ,
      PERMISSION_CODES.WEATHER_ALERT_READ,
      PERMISSION_CODES.ACCOUNTING_READ,
      PERMISSION_CODES.ACCOUNTING_TRANSACTION_CREATE,
      PERMISSION_CODES.ACCOUNTING_COUNTERPARTY_READ,
      PERMISSION_CODES.ACCOUNTING_REPORT_READ,
    ],
  },
  {
    code: ROLE_CODES.BUSINESS_OWNER,
    name: 'Business Owner',
    description: 'Future agricultural business organization owner.',
    permissions: [
      PERMISSION_CODES.ORGANIZATION_READ,
      PERMISSION_CODES.ORGANIZATION_UPDATE,
      PERMISSION_CODES.MEMBER_READ,
      PERMISSION_CODES.MEMBER_INVITE,
      PERMISSION_CODES.MEMBER_UPDATE,
      PERMISSION_CODES.MEMBER_REMOVE,
      PERMISSION_CODES.PROFILE_READ,
      PERMISSION_CODES.PROFILE_UPDATE,
    ],
  },
  {
    code: ROLE_CODES.BUSINESS_STAFF,
    name: 'Business Staff',
    description: 'Future agricultural business staff role.',
    permissions: [
      PERMISSION_CODES.ORGANIZATION_READ,
      PERMISSION_CODES.PROFILE_READ,
      PERMISSION_CODES.PROFILE_UPDATE,
    ],
  },
];

export const PERMISSION_DEFINITIONS = allPermissions.map((code) => ({
  code,
  name: code
    .split('.')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' '),
  description: `Allows ${code.replace('.', ' ')}`,
}));
