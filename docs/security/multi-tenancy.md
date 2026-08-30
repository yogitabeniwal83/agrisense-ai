# Multi-tenancy

The active tenant is derived from the validated access-token membership, never from a client-supplied organization identifier. The JWT strategy verifies that the user, organization, and membership remain active and loads that membership's roles and permissions.

Every organization and membership operation adds `organizationId` from this server-side context to its Prisma query. Member IDs and invitation IDs are therefore insufficient to cross tenant boundaries. Unique constraints protect duplicate memberships, while soft-delete and status filters prevent inactive records from being reused accidentally.

Future farm and field models must include an organization relation and follow the same query pattern.
