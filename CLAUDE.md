# Outer Limits

Controlled experiments on real social media sites, in the participant's own browser. Start with `docs/architecture.md` for the map and `docs/adr/` for why things are the way they are.

The full design is in the maintainer's own notes, outside this repository: `Outer Limits Next/Notes/Design plan v2`, with the current steps in `Phase 0 plan` beside it. If you can't read them, work from `docs/` and the issue you're working on, and ask when those don't settle a question.

## Commands

```
pnpm install
pnpm check       # format and lint (pnpm format to fix)
pnpm typecheck
pnpm test
pnpm --filter @outer-limits/spike-reddit test:browser   # a real browser on the stand-in site
```

## Never on a real site

- **Never open, script, or automate a real social media site,** from a test, a script, or an agent's browser. Use the stand-in site. A person runs the live checks (ADR 4).
- **This repository is public.** Never commit post text, comment text, usernames, or a page saved from a real site with its words still in it. Keep the names of the lab's test account and community out too.

## How we work

People have to be able to follow and extend everything here, including students who join later and didn't see it being built.

- **Small pull requests.** Each one has a plain-language summary of what changed and why, and says how it was tested, including anything that wasn't.
- **Record decisions.** A choice someone might later question gets a short ADR in `docs/adr/`, with the alternatives considered.
- **Tests show intended behavior.** New behavior comes with tests, written first. Run the real thing as well when a test can't cover it.
- **Prefer boring, explicit code** over clever abstractions. Add a package or dependency when something needs it, not in advance.
- **Follow Truman 3** for tools, versions, and conventions, so the lab has one way of working (ADR 1).

## Code rules

- Relative imports include the `.ts` or `.tsx` extension. Node runs TypeScript directly, so TypeScript features that need compiling, like `enum`, are not allowed.
- Nothing in `apps/` or `packages/` imports from `spikes/` (ADR 3).
- Secrets go in `.env`, which is not committed.

## Credit

The first Outer Limits was built by Chenchen Mao. Code copied from it or from Truman 3 keeps its credit and copyright notice.
