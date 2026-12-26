# Phase 0: can this work on modern Reddit?

A throwaway extension that finds out, before anything is built on top ([ADR 3](../../docs/adr/0003-throwaway-builds-live-in-spikes.md)). It has two parts so far: **look**, which describes how Reddit is built, and **the barriers**, which keep what someone does to a changed post from reaching the site. The barriers do nothing until a post is marked as changed, and the popup can't do that yet.

Looking answers four questions:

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
4. Pin it: press the puzzle piece beside the address bar, then the pin beside **Outer Limits test**.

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

From the reports made on 2026-12-26, in Chrome 159, with one account. Reddit changes often, and may show other people something different. The raw reports aren't in this repository. [`src/map.ts`](src/map.ts) has the exact names.

**We can tell writing from reading, so the work goes on.**

- **Votes and reads share one address,** `/svc/shreddit/graphql`. We saw eleven kinds of request go there, from a vote to a chat setting. The address alone can't tell them apart. Each one names its operation, though, and a vote names its post.
- **Everything that wrote something was a POST, and the post and its comments came by GET.** So on a changed post's own page, Chrome can block every request that isn't a GET, without looking inside. That also blocks tracking and a few small extras. We don't know yet what else it breaks.
- **In a feed that won't do,** since votes on real posts have to go through. There, something has to look inside each request, as we expected.
- **We could read every request.** None had contents the browser wouldn't show us.

**Reddit seems to get a comment's words before it's posted.** While the test comment was being typed, a request with a field for its text (`commentBody`) went out four times. We don't save values, so we haven't seen the words themselves. Catching the press of the Comment button isn't enough. Typing on a changed post has to be contained too.

**The page is easier to change than we feared.**

- The post, its vote buttons, and its comments are plain to find, and none of them is in a closed shadow root.
- A post's title, author, score, and address are also in attributes on the post, and some are on its menu and share button too. Those need changing as well as the text, or the original could show up when someone shares it.
- Going from the feed to a post doesn't reload the page. Reddit fetches the post and swaps it in, so our barriers have to be up before the click.
- Old Reddit is a completely different page. Signed out, there are vote buttons but no comment box.

**Reddit's service worker** made no requests that we saw. The only request from outside a tab was for a script.

**A feed loads more posts with a GET,** as you scroll. The home feed did it twice, and held 27 posts by the end.

## The barriers

What someone does to a changed post is stopped twice.

1. **The first catches the click or key press** before the site's code sees it (`src/catch.ts`), and tells us what it was.
2. **The second stops the request,** in case the first missed something. It has two halves:
   - **A guard in the page** stands in front of the page's own ways of sending things, and looks inside each request (`src/guard.ts`). On a changed post's own page it lets only reads through. Anywhere else, it holds back what names a changed post, or can't be read.
   - **The browser's own blocking,** on a changed post's own page only (`src/background.ts`). It stops everything from that tab that isn't a read, even what the guard can't see.

A **leak watcher** (`src/leaks.ts`) then checks what really left. If the barriers ever fail, it says so.

**What we know they can't do:**

- **In a feed, there's only the guard,** and it can't see what's sent from a frame or a worker inside the page. The leak watcher can. In the reports, nothing was written from a service worker. They didn't say whether a request came from a frame.
- **Typing gets past the first barrier.** The site's comment box needs the key presses to show the words. Only the second barrier keeps them in, so we should put a comment box of our own there.
- **The page is told "OK" with nothing in it** when the guard holds something back. We don't know yet how Reddit takes that.

## The stand-in

`stand-in/` is a small site that runs on your own computer and is built like Reddit, from the reports. It has a feed that loads more, post pages, and moving between them without a reload. It sends what Reddit sends: votes and reads to one address, a comment's words while they're typed, and tracking about several posts at once. It lists everything that reaches it, which is how the tests know nothing did.

```
pnpm --filter @outer-limits/spike-reddit exec playwright install chromium   # once
pnpm --filter @outer-limits/spike-reddit test:browser
```

Two of its messages are guesses, since the reports didn't cover them: voting on a comment, and saving a post.
