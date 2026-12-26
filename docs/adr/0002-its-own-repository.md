# 2. Its own repository

**Status:** Accepted

## Context

Truman 3 already has researcher accounts, a study builder, random assignment, and Prolific. This tool needs all of them.

## Decision

Outer Limits has its own repository, database, and releases, as Eutropia does. It copies the small general pieces it needs from Truman 3. Copied code keeps its copyright notice.

## Why

Truman draws its whole site, and every page is its own. This tool changes pages that belong to someone else, and they change without notice. A quick fix for a change on Reddit shouldn't have to wait for, or risk, a Truman release.

## Alternatives

- **Inside Truman 3.** Accounts and the builder would come free. But each tool would be tied to the other's database and releases.
- **Shared packages that both install.** Worth doing once the copies have settled and we can see what's really the same. Too early now.

## Costs

A fix to a copied piece may need making in more than one place.
