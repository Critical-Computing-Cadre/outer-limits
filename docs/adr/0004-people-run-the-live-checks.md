# 4. People run the live checks

**Status:** Accepted

## Context

This tool changes real sites, so at some point it has to be tried on one. But a test that goes wrong on a real site does something real: it votes, or posts a comment, where other people can see it.

## Decision

- **Automated tests never open a real social media site.** They use a small stand-in site that runs on the same computer and is built to behave like the real one. This covers CI, scripts, and AI coding agents.
- **A person runs the live checks,** from a written checklist, signed in to a test account, in a community the lab owns. The extension saves a report of what it saw.
- **Reports in this repository describe structure only.** They hold no post text, comment text, or usernames. The names of the lab's test account and community stay out of the repository too.

## Why

A person notices when something looks wrong and stops. No password has to be stored where a script can use it. And CI passes or fails because of our code, not because a site changed that morning.

## Alternatives

- **A scheduled script that opens the real site.** It would find changes sooner. But it's automated traffic on a site we study, it needs a stored login, and a mistake would repeat on its own.
- **Only the stand-in.** It's built from what we already know about the real site, so it can't show what we got wrong.

## Costs

Live checks are slower and happen less often, and the stand-in can fall behind the real site. Once studies run, participants' extensions can report when a change couldn't be made, which would show that a site has changed without any visits from us.
