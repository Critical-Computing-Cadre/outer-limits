# Architecture

**Nothing described here exists yet.** This is the plan in brief, so the words mean the same thing everywhere. It becomes a map of the code as the code is written.

## How it will work

```
 researcher ── admin app / command line
                     │
                    API ── Postgres, S3
                     │  only this person's condition
 join page ──▶ extension ──▶ engine ──▶ adapter ──▶ the real page
                     ▲          │
                     └── events ┘        votes and comments stop here
```

1. A participant opens a study's link, reads the consent page, and installs the extension.
2. The server assigns a condition. The extension is sent that condition and no other.
3. They use the real site. The extension makes the study's changes and records what the study says to record. What they do to a changed post never reaches the site.
4. They finish, take a survey, and read a debrief.

## Words

- **Site:** a real platform, such as Reddit.
- **Adapter:** the code that knows one site: how to find a post, change it, and catch its buttons.
- **Target:** the real page a study changes, named by its address.
- **Change:** one kind of thing done to a target, such as replacing a post. Which ones apply is set by condition.
- **Engine:** the code that applies changes and records what happens. It knows nothing about which browser it's in.
- **Study, version, launch, condition, event:** as in [Truman 3](https://github.com/Critical-Computing-Cadre/truman3).

## Where we are

Phase 0: a throwaway extension in `spikes/` that finds out whether this works on modern Reddit, in Chrome, in Firefox, and on a phone ([ADR 3](adr/0003-throwaway-builds-live-in-spikes.md)).
