# Role-based access control

RBAC uses normalized `Role`, `Permission`, `RolePermission`, and `MemberRole` tables. Run the idempotent seed after migrations to create system roles and permissions.

Farmer roles are organization owner, organization admin, farm manager, and farm staff. Owners and administrators can manage the organization and team. Managers can manage future farm and field resources. Staff have read-oriented access. Business roles are seeded as a foundation for the business portal; super admin is created only when explicit seed credentials are supplied.

Controllers declare permission codes. The permission guard evaluates them against database-backed authorization context. The frontend permission hook improves usability by hiding unavailable controls, but the API remains authoritative.
