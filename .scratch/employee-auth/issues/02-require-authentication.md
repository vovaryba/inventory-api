# 02: Require authentication by default

**What to build:** Only a logged-in employee can use the API. Every request except `GET /health` and `POST /auth/login` needs a valid token, and an endpoint added later is protected without its author doing anything.

See the [spec](../spec.md) for the access rule and API contract.

**Blocked by:** 01 (Create an employee and log in)

**Status:** ready-for-agent

- [ ] `GET /health` and `POST /auth/login` work without a token.
- [ ] Any other request with a missing, malformed, unknown or expired token returns 401 `{ "error": "Unauthorized" }` with `WWW-Authenticate: Bearer`.
- [ ] An unknown address returns 401 without a valid session and 404 with one. The existing 404 test is updated to match.
- [ ] A token works until just before 12 hours after login and stops working at 12 hours. Requests do not extend it.
- [ ] A single guard sits in front of all non-public routes. Routers do not opt in.
- [ ] The guard runs before any request body is parsed.
- [ ] Later handlers can read the authenticated employee and the current session in a typed way.
- [ ] The README explains how to send the token and which endpoints are public.
- [ ] Tests exercise this over HTTP and control the clock instead of waiting.
