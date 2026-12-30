# AGENTS.md

## Common rules (same in every PilcQ repo)

- Do not read the whole repository. Start with the files under "What to read first" and read more only when the task needs it.
- Search large files before reading them, and read only the relevant part.
- For bugs, find the cause first: read the failing code and every caller. For security reviews, read all related code.
- Make the smallest change that solves the task. No unrelated refactoring or new dependencies without asking.
- Run the tests before saying a change works. Say what you could not run.
- The repo is public: never commit secrets, private keys, tokens or personal data.
- Work on a branch and open a pull request. Do not push to `main`, tag or release without permission.
- Update `README.md` when behaviour, setup or files change.

## What to read first

Penkistä nousee: bench press training diary, a web app on GitHub Pages with Supabase.

1. `README.md` (the Finnish file table lists every module)
2. `index.html` (structure and script loading)
3. the module the task concerns and its test in `tests/`
4. `supabase/migrations/` (only for database work)

## Where things are

- Accounts and friends: `social.js`; device/account merge: `sync.js`
- Training logic: `workout.js`, `rest.js`, `records.js`, `periods.js`
- Offline: `sw.js`; self-update: `update.js`
- Push function: `supabase/functions/penkki-push/index.ts`
- Libraries and fonts: `vendor/`

## Test

```bash
node --test
python3 -m http.server   # http://localhost:8000
```

Database tests are `tests/penkki_*.sql`; see `README.md` for how to run them.

## Do not break

- When a file changes, raise its `?v=` number in `index.html`; if only `index.html` changes, raise the number in `update.js`.
- No libraries or fonts from outside: keep them in `vendor/`.
- The Supabase project is shared with PilcQ/mukimuisti: change only `penkki` objects, with a new migration.
- The site is served by GitHub Pages, so treat a merge to `main` as publishing.
