# 5. Let a page say it was opened

**Status:** Accepted for the test build. Phase 1 should look at it again.

## Context

On a changed post's own page, we meant to let nothing out but reads. On Reddit that left the page without its sidebars and the account picture. As soon as a page loads, it sends a message to Reddit's log of what people do (`/svc/shreddit/events`), and it doesn't show those parts until that message has had its full answer. We were giving it an empty one.

Later messages to the same address can hold what someone did, and even the words of a new comment.

## Decision

Each page may send its **first** message to that log, and no other about a changed post. It's stopped like the rest if:

- someone has already clicked, tapped, or pressed a key on the page
- it mentions a comment, or we can't read it

The guard in the page checks this. Chrome's own blocking opens for that one address in that one tab, and shuts again once the message has gone or someone touches the page. The leak watcher reports anything else.

## Why

The message says that this account opened this post, with details of the browser and connection. Reddit knows about the visit already, because it has just sent the page. Nothing the person does with the changed post is in it, because they haven't done anything yet.

## Alternatives

- **Make up an answer.** Nothing would leave, but we'd be guessing at 1,735 characters whose meaning we don't know, and they may be there to protect the site. We don't forge those.
- **Let the whole log out.** Simpler, and the page works. But it would send Reddit what people do on a changed post, which the barriers exist to prevent.
- **Leave the sidebars missing.** Participants would notice that something is wrong with the page.

## Costs

Reddit is told that the post was opened, so opening it may affect what Reddit recommends to that person. If someone clicks before the message goes, which is usually within a second, the sidebars don't come on that visit. And if Reddit changes how this works, the sidebars go missing again, so the results check for them.
