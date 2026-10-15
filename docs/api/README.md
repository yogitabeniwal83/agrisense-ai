# API documentation

During local development, use `localhost` consistently for both the portals and API. Interactive
OpenAPI documentation is available at `http://localhost:4100/api/docs`. Mixing `localhost` and
`127.0.0.1` makes browser cookies cross-site and breaks refresh-token requests with `SameSite=Lax`.
Versioned REST resources are exposed below `/api/v1`.

Domain references include [farm accounting](accounting.md),
[accounting report formulas](accounting-reports.md), [market prices](market-prices.md), and
[market intelligence](market-intelligence.md).
