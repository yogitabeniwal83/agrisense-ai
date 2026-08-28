# Security baseline

Secrets are supplied through environment variables and never committed. Production CORS must use an
explicit allowlist. Authentication, token rotation, RBAC, rate limiting, and audit behavior are
scheduled for later prompts and must be threat-modeled before release.
