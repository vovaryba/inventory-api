# 05: Limit password guessing

**What to build:** After 5 failed logins within 15 minutes for one username from one IP address, further attempts are refused, and the response says how long to wait. An employee logging in from another address is not affected.

See the [spec](../spec.md) for the full rules. Until this ticket is done, nothing limits password guessing, so do not expose the server to a network.

**Blocked by:** 01 (Create an employee and log in)

**Status:** ready-for-agent

- [ ] After 5 failures, the next attempt for the same username and IP address returns 429 `{ "error": "Too many login attempts" }` with `Retry-After` in seconds, even if the password is correct.
- [ ] Attempts are allowed again once the oldest of those failures is 15 minutes old.
- [ ] The count ignores the case of the username and also applies to unknown usernames.
- [ ] A different username or a different IP address is not affected.
- [ ] A successful login clears the count for that pair. Responses with 400 or 429 do not add to it.
- [ ] Parallel attempts cannot get past the limit.
- [ ] Counts live in memory, separately for each app instance, and expired entries are removed.
- [ ] `TRUST_PROXY` accepts a non-negative integer and defaults to 0. Any other value stops the server at startup with a clear error.
- [ ] With `TRUST_PROXY` at 0, forwarded headers do not change the IP address used for the count. With a trusted proxy, the forwarded client address is used.
- [ ] The README and the example environment file cover `TRUST_PROXY`, including the effect of leaving it at 0 behind a proxy.
- [ ] Tests exercise the limit over HTTP, controlling the clock instead of waiting, and `TRUST_PROXY` through configuration loading. No new packages are added.
