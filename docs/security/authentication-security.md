# Authentication security

Passwords use Argon2id with configurable memory and time costs. The application never stores or logs plaintext passwords, refresh tokens, or invitation tokens.

Access tokens expire after 15 minutes by default and contain only `sub`, `organizationId`, and `memberId`. Roles and permissions are loaded from the database for every authenticated request so revocations take effect without waiting for token expiry.

Refresh tokens are 256-bit opaque secrets, stored as keyed SHA-256 hashes, delivered in `HttpOnly` cookies, rotated after every successful refresh, and revoked on logout. Reuse of a rotated token revokes the user's remaining sessions. Production must enable secure cookies, HTTPS, trusted CORS origins, and strong independent JWT secrets.

Authentication is globally guarded. Only routes marked public bypass JWT authentication. Request validation strips unknown fields, login/registration are covered by global rate limiting, and audit logs record sensitive account and membership actions without raw secrets.
