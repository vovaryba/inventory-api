# 03: Log out

**What to build:** An employee logs out, and the token they used stops working at once. Their other devices stay logged in.

See the [spec](../spec.md) for the API contract.

**Blocked by:** 02 (Require authentication by default)

**Status:** ready-for-agent

- [ ] `POST /auth/logout` with a valid token returns 204 with no body.
- [ ] After that, any request with the same token returns 401, including a second logout.
- [ ] Another session of the same employee keeps working.
- [ ] Logging out without a valid token returns the standard 401.
- [ ] The README covers logging out.
- [ ] Tests exercise this over HTTP.
