## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

A feature is finished when every ticket in its `issues/` folder has `Status:` set to `done`. To learn how a finished feature works, read the code, tests, README and ADRs: its `spec.md` is a historical record that is not kept up to date. Do not read that spec unless the user asks for it.

### Triage labels

The five default labels, recorded as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Ticket workflow

After `implement`, the ticket waits for the user's review: leave its `Status:` line unchanged. A ticket is done only when the user says the review has passed; an agent's `code-review` does not count.

When the user says so:

1. Commit all of the ticket's uncommitted changes.
2. Set `Status:` to `done` in the ticket's Markdown file and commit that change separately.
3. Push the commits.

Write commit messages in English, in Conventional Commits format. Every commit for a ticket names the ticket's number and name as the scope, for example `feat(01-register): add registration endpoint`.
