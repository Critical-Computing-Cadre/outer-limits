import { permalink, type StandInComment, type StandInPost } from "./posts.ts";

// The element names, slots, and attributes are the ones the reports found on modern Reddit. What
// goes inside a shadow root is added by page.ts, in the browser.

/** What to do differently on this page, from its address. Each is something a real site might do. */
export type Quirks = {
  /** The post is missing its vote buttons, as if the site had been rebuilt. */
  broken: boolean;
};

/** The page up to where its main part starts, so the rest can be sent late. */
export const pageStart = (title: string) => `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><title>${title} : r/StandIn</title><script src="/page.js" defer></script></head>
<body><shreddit-app>`;
export const pageEnd = (main: string) => `<main>${main}</main>
<flex-left-nav-container><faceplate-partial loading="programmatic" src="${LEFT_NAV}"></faceplate-partial></flex-left-nav-container>
<aside><faceplate-partial loading="programmatic" src="${RIGHT_RAIL}"></faceplate-partial></aside>
</shreddit-app></body></html>`;

const LEFT_NAV = "/svc/shreddit/partial/l/1abc/common-left-nav";
const RIGHT_RAIL = "/svc/shreddit/partial/p/1abc/subreddit-right-rail";
/** The two sidebars, which the site fetches once the page is up. */
export const SIDEBARS: Record<string, string> = {
  [LEFT_NAV]: "<reddit-sidebar-nav>Communities</reddit-sidebar-nav>",
  [RIGHT_RAIL]: "<shreddit-subreddit-header>About this community</shreddit-subreddit-header>",
};

export function feedPage(
  posts: StandInPost[],
  recent: StandInPost | undefined,
  hasMore: boolean,
): string {
  const visited = recent ? `<a href="${permalink(recent)}">${recent.title}</a>` : "";
  return `<shreddit-feed>${feedItems(posts, hasMore)}</shreddit-feed>
<aside><recent-posts>${visited}</recent-posts></aside>`;
}

/** Posts, with an advert among them, then an element that fetches the next ones when it's reached. */
export function feedItems(posts: StandInPost[], hasMore: boolean): string {
  const items = posts.map(
    (post) =>
      `<article data-post-id="${post.id}">${postHtml(post, "feed", { broken: false })}</article><hr>`,
  );
  items.splice(1, 0, "<shreddit-ad-post><p>An advert</p></shreddit-ad-post><hr>");
  const after = posts.at(-1)?.id;
  const more = `<faceplate-partial slot="load-after" src="/svc/shreddit/feeds/home-feed?after=${after}"></faceplate-partial>`;
  return items.join("") + (hasMore ? more : "");
}

export function postPage(post: StandInPost, quirks: Quirks): string {
  return `${postHtml(post, "page", quirks)}
<comment-body-header><comment-composer-host post-id="${post.id}"><faceplate-form><shreddit-composer>
  <div slot="rte" contenteditable="true" role="textbox" aria-label="Write a comment"></div>
  <button slot="cancel-button" type="reset">Cancel</button>
  <button slot="submit-button" type="submit">Comment</button>
</shreddit-composer></faceplate-form></comment-composer-host></comment-body-header>
<div><shreddit-comment-tree post-id="${post.id}"><section>
${post.comments.map((c) => commentHtml(c, post)).join("")}</section></shreddit-comment-tree></div>`;
}

/** Someone's name and picture, linked to their profile. */
const person = (name: string, noun: string) => `<faceplate-tracker noun="${noun}">
  <a href="/user/${name}/" aria-label="${name}'s profile"><span avatar><img src="/avatar/${name}" alt="${name}'s picture"></span>
  <span data-testid="nameplate"><span>${name}</span></span></a></faceplate-tracker>`;

function postHtml(post: StandInPost, where: "feed" | "page", quirks: Quirks): string {
  const link = permalink(post);
  const title =
    where === "feed"
      ? `<a slot="full-post-link" href="${link}"><faceplate-screen-reader-content>${post.title}</faceplate-screen-reader-content></a>
  <a slot="title" id="title-${post.id}" href="${link}">${post.title}</a>`
      : `<h1 slot="title" id="title-${post.id}" aria-label="${post.title}">${post.title}</h1>`;
  return `<shreddit-post id="${post.id}" post-title="${post.title}" author="${post.author}" score="${post.score}"
  comment-count="${post.comments.length}" permalink="${link}" content-href="${link}" subreddit-prefixed-name="r/StandIn"
  view-context="${where}"${quirks.broken ? " broken" : ""}>
  <span slot="credit-bar">${where === "page" ? "<pdp-back-button></pdp-back-button>" : ""}
    ${person(post.author, "user_profile")}
    <shreddit-post-overflow-menu author-name="${post.author}"><button aria-haspopup="menu" aria-label="More">…</button>
      <faceplate-tracker noun="save"><li role="menuitem" tabindex="0">Save</li></faceplate-tracker>
    </shreddit-post-overflow-menu></span>
  ${title}
  <rpl-dropdown slot="repost-button"><button type="button">Repost</button></rpl-dropdown>
  <shreddit-post-text-body slot="text-body"><div slot="text-body"><div><p class="words">${post.body}</p></div></div></shreddit-post-text-body>
</shreddit-post>`;
}

function commentHtml(comment: StandInComment, post: StandInPost): string {
  return `<shreddit-comment thingid="${comment.id}" postid="${post.id}" author="${comment.author}" score="${comment.score}">
  <details open role="article"><summary><svg icon-name="add-circle" width="16" height="16"><rect width="16" height="16"/></svg>
    ${person(comment.author, "comment_author")}
    <faceplate-timeago><time>1d ago</time></faceplate-timeago></summary>
    <div slot="comment"><p>${comment.body}</p></div>
    <shreddit-comment-action-row comment-id="${comment.id}" score="${comment.score}">
      ${voteHtml(comment.id, comment.score)}<button slot="comment-reply" type="button">Reply</button>
    </shreddit-comment-action-row></details>
</shreddit-comment>`;
}

export function voteHtml(thingId: string, score: number): string {
  return `<shreddit-vote-animations thing-id="${thingId}"><span>
    <button upvote aria-pressed="false">Upvote</button>
    <span><faceplate-number number="${score}">${score}</faceplate-number></span>
    <button downvote aria-pressed="false">Downvote</button></span></shreddit-vote-animations>`;
}
