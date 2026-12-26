# 1. The same stack as Truman 3

**Status:** Accepted

## Context

The lab already runs [Truman 3](https://github.com/Critical-Computing-Cadre/truman3) and [Eutropia](https://github.com/Critical-Computing-Cadre/eutropia). Both are TypeScript in one repository, with the same tools. The first Outer Limits was plain JavaScript, with the extension and the server in separate repositories.

## Decision

Use what Truman 3 uses, at the versions it uses: TypeScript run directly by Node 24, a pnpm workspace, Biome, and Vitest. When a part needs them, it also takes Truman 3's choices of Hono, Postgres with Drizzle, Zod, React with Vite, and Playwright.

The extension is the one part that has to be built, because browsers don't run TypeScript.

## Why

A student who has worked on one of the lab's tools can work on this one. The extension and the server share one definition of a study, so they can't disagree about what a condition is.

## Alternatives

- **Repair the first version's code.** Nearly all of its page script is tied to Old Reddit's page structure, so there would be little left to keep.
- **An extension framework,** such as WXT or Plasmo. They handle builds for several browsers, but add a layer to learn between the code and the browser. We can revisit this if our own build script grows.

## Costs

Relative imports need file extensions, and TypeScript features that need compiling, like `enum`, aren't allowed.
