# HospiBazaar

Git root holds product and QA documents. Run app commands inside `hospi-bazaar/`. Check `git status --short` and preserve existing work, including untracked files. Keep secrets out of output and patches. Avoid reading or staging `.env`, even when tracked.

## Branch and release workflow

- Start each task on a dedicated branch based on `dev`. Use the `codex/` prefix for Codex task branches unless the user requests another name.
- Complete the task and run the relevant checks on its branch. Review the diff and merge verified changes into `dev`. Use `dev` for integration and staging verification.
- For a production release, finish release testing on `dev`, confirm launch approval and merge the tested `dev` into `main`. Deploy production from the resulting `main` commit. Follow any stricter repository merge requirements.

## Load only what applies

From Git root, `node .agent/find.cjs CART_PRICE_CHANGED` lists up to 12 matching source locations. Substitute a literal symbol, path fragment or error code. Inspect relevant snippets before expanding. Skip generated output, lockfiles and full reports unless needed.

| Task | Guide |
| --- | --- |
| React screens and role flows | [.agent/skills/panel-ui/SKILL.md](.agent/skills/panel-ui/SKILL.md) |
| Express endpoints and permissions | [.agent/skills/api-change/SKILL.md](.agent/skills/api-change/SKILL.md) |
| Schema and database upgrades | [.agent/skills/db-change/SKILL.md](.agent/skills/db-change/SKILL.md) |
| Checkout, payments or refunds | [.agent/rules/commerce.md](.agent/rules/commerce.md) |
| HB issues and release checks | [.agent/skills/verify-qa/SKILL.md](.agent/skills/verify-qa/SKILL.md) |

## Checks

- Client build from app root with `npm --prefix client run build`.
- Server tests write data. Select an isolated local database and local service doubles first. Follow [.agent/rules/testing.md](.agent/rules/testing.md). `db:fresh` drops the database.
- Report changed behavior, checks run and remaining gaps. Separate historical QA results from current evidence.
