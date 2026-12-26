# Outer Limits

Controlled experiments on real social media sites, in the participant's own browser.

A researcher designs a study and shares one link. Participants install one extension, join with the link, and use the real site. The extension records what the study says to record, and changes what the study says to change. Nothing the study makes up reaches the site.

This is a rebuild of the [first Outer Limits](https://github.com/Critical-Computing-Cadre/Outer-Limit), and a sibling of [Truman 3](https://github.com/Critical-Computing-Cadre/truman3) and [Eutropia](https://github.com/Critical-Computing-Cadre/eutropia).

**It's at the very start.** Nothing here runs a study yet.

## Working on it

You need Node 24 or later and pnpm.

```
pnpm install
pnpm check       # format and lint (pnpm format to fix)
pnpm typecheck
pnpm test
```

[docs/architecture.md](docs/architecture.md) is the plan in brief, [docs/adr](docs/adr) says why things are the way they are, and [CONTRIBUTING.md](CONTRIBUTING.md) says how a change gets in.

## Credit

The first Outer Limits was built by Chenchen Mao. It's described in [Outer Limits: An Experimental Approach to Controlled Content Manipulation within the Reddit Interface](https://arxiv.org/abs/2608.10115), by Chenchen Mao, Hanjing Shi, Haiyan Jia, Daniel Unguryan, Eric Baumer, and Dominic DiFranzo.

## License

MIT. See `LICENSE`.
