# 3. Throwaway builds live in `spikes/`

**Status:** Accepted

## Context

The whole design rests on two things we haven't seen work on modern Reddit: changing a post before anyone sees the original, and keeping what people do to it from reaching Reddit. Phase 0 tries both with a small extension before anything depends on them.

## Decision

- Throwaway builds live under `spikes/`. Nothing in `apps/` or `packages/` imports from them.
- They're in the workspace, so the same checks and tests run on them.
- Phase 0 ends with a write-up and a decision record. `spikes/` is deleted at the end of Phase 1, in its own pull request. The code stays in the history at the tag `phase-0`.

## Alternatives

- **Build the real thing and find out on the way.** If Chrome can't keep a vote off Reddit, much of the design changes. It's better to know first.
- **A separate repository.** More to keep track of, for code that lives a few weeks.
