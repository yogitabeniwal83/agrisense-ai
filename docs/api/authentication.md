# Authentication API

All routes are under `/api/v1`. Browser clients receive a short-lived JWT access token in the JSON response and a rotated opaque refresh token in an HttpOnly cookie.

## Public endpoints

- `POST /auth/register` creates a user, a `FARMER` organization, an active membership, and the owner role in one transaction.
- `POST /auth/login` accepts email and password and returns a session. Invalid credentials always use a generic response.
- `POST /auth/refresh` rotates the refresh token. A request body token exists only as an API-client fallback.
- `POST /auth/accept-invitation` accepts a pending invitation token and joins its organization.

## Authenticated endpoints

- `POST /auth/logout` revokes the current refresh token.
- `POST /auth/logout-all` revokes every active refresh token for the user.
- `GET|PATCH /users/me` reads or updates the current profile.
- `GET|PATCH /organizations/current` reads or updates the authenticated organization.
- `/organizations/current/members` and `/organizations/current/invitations` manage tenant-scoped team access.

Send access tokens as `Authorization: Bearer <token>`. Swagger is available at `/api/docs` and includes the bearer scheme.
