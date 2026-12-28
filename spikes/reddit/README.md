# Phase 0: can this work on modern Reddit?

A throwaway extension that finds out, before anything is built on top ([ADR 3](../../docs/adr/0003-throwaway-builds-live-in-spikes.md)). It has three parts:

- **Look** describes how Reddit is built.
- **Change** puts a made-up post in place of a real one, adds another to the feed, and records what was on screen.
- **The barriers** keep what someone does to a changed post from reaching the site.

Nothing is changed or blocked until you press **Change the post on this page**. Only the browser it's installed in sees the change.

Looking answers four questions:

- Where on the page are a post, its votes, and its comments?
- Which requests write something to Reddit, such as a vote?
- Do reads and writes go to the same address? If so, blocking by address alone won't do.
- Does Reddit send anything from a service worker, outside the page?

## What a look report holds

How the page and its requests are built: the names of elements, attributes, and fields, and how long each piece of text is. **It leaves out post text, comment text, usernames, and IDs,** and replaces names in addresses with `{id}`. The popup shows the whole report before it's saved. Read it before sharing it, since a site could still use a person's name somewhere we didn't expect.

It sees only requests to `reddit.com` addresses. Pictures and scripts from Reddit's other addresses don't show up.

## Load it

1. Run `pnpm install`, then `pnpm --filter @outer-limits/spike-reddit build`.
2. In the test account's own Chrome profile, open `chrome://extensions` and turn on **Developer mode**, at the top right.
3. Press **Load unpacked** and choose `spikes/reddit/dist/chrome`.
4. Pin it: press the puzzle piece beside the address bar, then the pin beside **Outer Limits test**.

## The look checklist

A person does this, signed in to the test account, in the lab's test community ([ADR 4](../../docs/adr/0004-people-run-the-live-checks.md)). "Your own post" is the one the test account made. "The owner's post" is the other one. **Don't vote or comment on the owner's post.**

For every row: open the page, click the extension, open **Look at how a page is built**, choose the step, and press **Start recording**. Do what the row says. Then click the extension again, press **Stop and look**, and press **Save report**.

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

## The change checklist

One pass by a person, in the same browser profile and community. "The owner's post" is the one that gets changed. The extension counts as you go, so you only have to use the site. Throughout, you should never see the original.

1. **Reload the extension:** open `chrome://extensions` and press the round arrow on **Outer Limits test**. If it has an **Errors** button, press that and then **Clear all**. Then reload any Reddit page that's already open.
2. **Open the owner's post and take a screenshot** of the post and its comments, to compare with later. Then click the extension and press **Change the post on this page**. The page reloads, and the post is now "Water every plant once a week. That's the whole secret."
3. **Press three things:** the up arrow under the post, once, so 128 turns into 129. The up arrow under the first comment, once, so 41 turns into 42. Then post the comment "test". Reload the page. All three should still be there.
4. **Reload it once more on a slow connection:** open the developer tools (Cmd+Option+I, or F12 on Windows), open **Network**, and change **No throttling** to **Slow 4G**. Then change it back and close the tools.
5. **Open the community's page.** "Repotted this one today and it already looks happier" should be the third post. Reload it once.
6. **Click the changed post, and go back. Do it twice.**
7. **Take your vote off your own post, then put it back.** It should work as usual.
8. **Open Reddit's home page and scroll past 20 posts.** Click the extension and open **What was on screen in the last feed**. It should match what you scrolled past.
9. **Take a screenshot of the changed post, and of the feed around the added one.** Does anything give them away? Is anything else on the page broken?
10. **Press Save results.** It saves `try-results.json`, with no titles, names, or IDs in it.
11. **Check that nothing got out:** turn the extension off in `chrome://extensions`, and reload the owner's post. It should have no new vote and no "test" comment. Your own post should still have your vote. If something did get through, take it off.

### If part of the page is missing

The popup can turn on one half of the extension at a time, to find out which half a problem comes from. Open the owner's post while it's changed, click the extension, and open **Try each half by itself**. After each press, wait ten seconds and note what's missing. Don't press anything on the post.

1. **Only change:** our post shows, and less is blocked.
2. **Only block:** the original shows, and nothing can be sent.
3. **Both again:** the usual way.
4. Press **Save results**. It has a timeline of what the page asked for and what we stopped, and lists the pieces that never came.
5. Press **Clear results** before going on with the checklist, since what got out during the comparison counts against it.

### If something else goes wrong

If you ever see the original, or "This page isn't available", keep going if you can. That's a result too, and the file will say which part was missing.

Chrome's list of errors for the extension may say "A preload for … is found, but is not used". You can ignore it. It's about a file the site asks for twice, and Chrome gives the same warning without the extension. Our script is named because the page's requests pass through it.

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
   - **A guard in the page** stands in front of the page's own ways of sending things, and looks inside each request (`src/guard.ts`). On a changed post's own page it lets only reads through, and the page's first message to the site's log of what people do ([ADR 5](../../docs/adr/0005-let-a-page-say-it-was-opened.md)). Anywhere else, it holds back what names a changed post, or can't be read.
   - **The browser's own blocking,** on a changed post's own page only (`src/background.ts`). It stops everything from that tab that isn't a read, even what the guard can't see. The way out for that first message is shut once it has gone, or once someone touches the page.

A **leak watcher** (`src/leaks.ts`) then checks what really left. If the barriers ever fail, it says so.

**What we know they can't do:**

- **In a feed, there's only the guard,** and it can't see what's sent from a frame or a worker inside the page. The leak watcher can. In the reports, nothing was written from a service worker. They didn't say whether a request came from a frame.
- **The site's keyboard shortcuts** might vote on the original while it's hidden. Only the second barrier would stop that.
- **The page is told "OK" with nothing in it** when the guard holds something back (`src/answer.ts`). A real answer may say more. Reddit needed it once that we know of, and there may be others.

## Changing a post

**We never edit Reddit's own post.** Its words are in dozens of places, and Reddit can redraw it at any moment. Instead:

1. **A style rule hides the original,** by its ID, before the browser draws anything (`src/timing.ts`). A rule can't be late and doesn't miss a redraw.
2. **We make a photocopy** of how the post looks (`src/copy.ts`). Reddit's own elements get new names in it, so none of Reddit's code runs on the copy. Pressing its vote button does nothing by itself.
3. **We fill the copy with the study's words** and put it beside the original (`src/fill.ts`). If a part is missing, it isn't used. After three seconds, the page says "This page isn't available".

An added post is a copy of one of the feed's other posts. Comments are copies of one of the post's real comments, so for now the post needs at least one.

The feed stays hidden until our posts are in it, for up to three seconds. Otherwise they'd pop in among the real ones.

**Reddit goes on building a post after its words are showing,** so a copy made early can be half-finished. Each copy follows its original until nothing has changed for ten seconds (`src/follow.ts`). If a part is added or moved, we make the copy again. If only a style differs, we copy the style. The results list any button, link, picture, or number that shows in one but not the other.

**Screen readers are told the title of each page,** in a hidden element near the end of the page. We put the study's title there instead.

**The comment box is ours,** so the site's code never hears the typing. The typing now has two barriers as well.

**To check the original never shows,** the extension looks on every frame, and also looks for its title elsewhere on the page.

**What doesn't work yet:**

- **Share, Repost, the "…" menu, and Reply do nothing** on a changed post, though each press is recorded.
- Your own comment is signed "You", not with your username.
- If the extension is updated or reloaded while a page is open, the page keeps working but nothing done there is recorded until it's reloaded.
- If someone had already voted on the original, the copy may keep the color Reddit gave its vote buttons.
- The address of the page still has the original's title in it.
- The sidebar's list of recent posts is hidden, since it would give the original's title.
- The box to search and sort comments is hidden too.

## What trying it on Reddit showed

Both on 2026-12-27, in Chrome 159.

**First try.** The post was changed on all three loads, the original never showed, and two votes on the post were caught. Nothing got out. Three things were wrong:

| What was wrong                                | What we think caused it                                                           | What we did                                       |
| --------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------- |
| Our comments had no arrows or score           | We copied a comment before Reddit had finished it                                 | Copies now follow the original                    |
| Two icons showed where Reddit shows one       | A style that depends on the name of an element further up, which our copy renames | Styles are compared, and copied where they differ |
| Screen readers were told the original's title | Reddit announces each page's title                                                | We change the announcement                        |

**Second try.** All three were right. A vote on the post, a vote on a comment, and a new comment showed, were still there after a reload, and never left the browser. Next to a screenshot of the original, some differences were left:

| What was wrong                                    | Where it stands                                                                                                                                     |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Both sidebars and the account picture never came  | See the comparison below.                                                                                                                           |
| Our comment box was big before anyone used it     | Fixed. It's one line until it's used.                                                                                                               |
| A new comment said it was a day old               | Fixed. It says "now".                                                                                                                               |
| The words of a comment start a few pixels too low | Not fixed. We thought it was the circle we put in place of a picture, and that didn't change it on Reddit. The results now say which styles differ. |
| The repost button was missing                     | Fixed. We only copy the parts of a post we know, and we didn't know that one.                                                                       |

**The comparison.** We expected hiding the original to be what kept the sidebars away. It was the blocking:

| What was on   | Visits | Both sidebars came |
| ------------- | ------ | ------------------ |
| Only changing | 3      | 3                  |
| Only blocking | 1      | 0                  |
| Both          | 5      | 0                  |

**Third try.** A timeline of each page's requests showed the rest. Reddit did fetch both sidebars, and never put them on the page. The difference was the page's first message to its activity log, `/svc/shreddit/events`. It normally gets an answer of 1,735 characters, and later ones get 2. We were giving the first an empty answer too, and Reddit then reported an error in its own code. When that log was let out, the sidebars came.

So the first message may now go, and only that one. [ADR 5](../../docs/adr/0005-let-a-page-say-it-was-opened.md) says why, and what else we considered. The next try on Reddit will show whether the first message alone is enough.

We also fixed something that turned out not to be the cause. A request made with `XMLHttpRequest` never reached its last state when we stopped it, so code waiting for that would wait for ever. Reddit's log doesn't use it, but other parts might.

## The stand-in

`stand-in/` is a small site that runs on your own computer and is built like Reddit, from the reports. It has a feed that loads more, post pages, and moving between them without a reload. It can also be slow, redraw a post, or leave part of one out. It sends what Reddit sends: votes and reads to one address, a comment's words while they're typed, and tracking about several posts at once. It lists everything that reaches it, which is how the tests know nothing did.

```
pnpm --filter @outer-limits/spike-reddit exec playwright install chromium   # once
pnpm --filter @outer-limits/spike-reddit test:browser
```

Two of its messages are guesses, since the reports didn't cover them: voting on a comment, and saving a post.
