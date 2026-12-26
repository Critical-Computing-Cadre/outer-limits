# Phase 0: can this work on modern Reddit?

A throwaway extension that finds out, before anything is built on top ([ADR 3](../../docs/adr/0003-throwaway-builds-live-in-spikes.md)). This first part only looks. It changes nothing on the page, and it can't block or change a request.

It answers four questions:

- Where on the page are a post, its votes, and its comments?
- Which requests write something to Reddit, such as a vote?
- Do reads and writes go to the same address? If so, blocking by address alone won't do.
- Does Reddit send anything from a service worker, outside the page?

## What a report holds

How the page and its requests are built: the names of elements, attributes, and fields, and how long each piece of text is. **It leaves out post text, comment text, usernames, and IDs,** and replaces names in addresses with `{id}`. The popup shows the whole report before it's saved. Read it before sharing it, since a site could still use a person's name somewhere we didn't expect.

It sees only requests to `reddit.com` addresses. Pictures and scripts from Reddit's other addresses don't show up.

## Load it

1. Run `pnpm install`, then `pnpm --filter @outer-limits/spike-reddit build`.
2. In the test account's own Chrome profile, open `chrome://extensions` and turn on **Developer mode**, at the top right.
3. Press **Load unpacked** and choose `spikes/reddit/dist/chrome`.
4. Pin it: press the puzzle piece beside the address bar, then the pin beside **Outer Limits look**.

## The checklist

A person does this, signed in to the test account, in the lab's test community ([ADR 4](../../docs/adr/0004-people-run-the-live-checks.md)). "Your own post" is the one the test account made. "The owner's post" is the other one. **Don't vote or comment on the owner's post.**

For every row: open the page, click the extension, choose the step, and press **Start recording**. Do what the row says. Then click the extension again, press **Stop and look**, and press **Save report**.

| Step | Start on                                                     | While it's recording                                                                       |
| ---- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| 1    | The owner's post                                             | Reload the page. Scroll to the last comment.                                               |
| 2    | The community's page                                         | Reload the page. Scroll to the bottom.                                                     |
| 3    | Reddit's home page                                           | Reload the page. Scroll down about five screens.                                           |
| 4    | Your own post                                                | Press the up arrow to take your vote off. Wait two seconds. Press it again to put it back. |
| 5    | Your own post                                                | Write the comment "test" and post it. Then delete it.                                      |
| 6    | The community's page                                         | Click your own post, and wait for it to open.                                              |
| 7    | The owner's post, with `www` in the address changed to `old` | Reload the page.                                                                           |
| 8    | The owner's post, after signing out                          | Reload the page. Scroll to the last comment. Sign back in when you're done.                |

You should end up with eight files whose names start with `look-`. If the extension says it couldn't look at a page, reload the page and press **Stop and look** again.

When you've finished, turn the extension off in `chrome://extensions`.

## What we learned

Nothing yet. This is filled in from the reports.
