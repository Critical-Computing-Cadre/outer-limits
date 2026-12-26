# Contributing to Outer Limits

Thanks for thinking about it. Outer Limits is research software. Studies will run on it, be published, and be replicated by people who weren't there when it was written. So a contribution is held to one test above the others: **could a student who joins the lab next year follow it, trust it, and change it?**

It's at the very start, and the first builds are experiments that will be thrown away. The most useful thing right now is to **tell us about a study you'd want to run:** which site, what you'd change, and what you'd need to record. Open an [issue](https://github.com/Critical-Computing-Cadre/outer-limits/issues).

**Report a security problem privately.** Open an issue that says only that you have one to report, with no details, and a maintainer will give you a private way to send it.

## How a change gets in

1. **Open an issue first** for anything larger than a small fix, so we can agree on the shape before you write code.
2. **Make a branch.** A pull request is one change that makes sense on its own, with its tests and docs.
3. **Write tests for the behavior first.** At least one should fail without your change.
4. **Record the decision** in [docs/adr](docs/adr) if someone might later question it. Copy the shape of a recent one.
5. **Run the checks:** `pnpm check`, `pnpm typecheck`, `pnpm test`.
6. **Open a pull request.** Say what changed and why, how you tested it, and what you didn't test. A maintainer reviews and merges it.

## Never on a real site

Tests, scripts, and AI agents use the stand-in site, never a real one, and nothing from a real page goes into this repository with people's words or names in it. [ADR 4](docs/adr/0004-people-run-the-live-checks.md) says why.

## Working with AI agents

Much of this is written with an AI coding assistant, under the maintainer's review, and you're welcome to work the same way. You're the author of what you submit, whoever typed it. Read every line, and be ready to explain it. Point your agent at [CLAUDE.md](CLAUDE.md).
