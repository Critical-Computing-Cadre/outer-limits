import { permalink, type StandInComment, type StandInPost } from "./posts.ts";

// The element names, slots, and attributes are the ones the reports found on modern Reddit. What
// goes inside a shadow root is added by page.ts, in the browser.

export function pageHtml(main: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stand-in</title>
<script src="/page.js" defer></script></head>
<body><shreddit-app><main>${main}</main></shreddit-app></body></html>`;
}

/** Posts, then an element that fetches the next ones when it's scrolled into view. */
export function feedItems(posts: StandInPost[], hasMore: boolean): string {
  const items = posts.map(
    (post) => `<article data-post-id="${post.id}">${postHtml(post, "feed")}</article><hr>`,
  );
  const after = posts.at(-1)?.id;
  const more = `<faceplate-partial slot="load-after" src="/svc/shreddit/feeds/home-feed?after=${after}"></faceplate-partial>`;
  return items.join("") + (hasMore ? more : "");
}

export function postPage(post: StandInPost): string {
  return `${postHtml(post, "page")}
<comment-body-header><comment-composer-host post-id="${post.id}"><faceplate-form><shreddit-composer>
  <div slot="rte" contenteditable="true" role="textbox" aria-label="Write a comment"></div>
  <button slot="cancel-button" type="reset">Cancel</button>
  <button slot="submit-button" type="submit">Comment</button>
</shreddit-composer></faceplate-form></comment-composer-host></comment-body-header>
<shreddit-comment-tree>${post.comments.map((c) => commentHtml(c, post)).join("")}</shreddit-comment-tree>`;
}

function postHtml(post: StandInPost, where: "feed" | "page"): string {
  const link = permalink(post);
  return `<shreddit-post id="${post.id}" post-title="${post.title}" author="${post.author}" score="${post.score}"
  comment-count="${post.comments.length}" permalink="${link}" content-href="${link}">
  <span slot="credit-bar">${post.author}
    <shreddit-post-overflow-menu><button aria-haspopup="menu" aria-label="More">…</button>
      <faceplate-tracker noun="save"><li role="menuitem" tabindex="0">Save</li></faceplate-tracker>
    </shreddit-post-overflow-menu></span>
  ${where === "feed" ? `<a slot="title" href="${link}">${post.title}</a>` : `<h1 slot="title">${post.title}</h1>`}
  <shreddit-post-text-body slot="text-body"><div slot="text-body"><p>${post.body}</p></div></shreddit-post-text-body>
</shreddit-post>`;
}

function commentHtml(comment: StandInComment, post: StandInPost): string {
  return `<shreddit-comment thingid="${comment.id}" postid="${post.id}" author="${comment.author}" score="${comment.score}">
  <details open role="article"><summary>${comment.author}</summary>
    <div slot="comment"><p>${comment.body}</p></div>${voteHtml(comment.id, comment.score)}</details>
</shreddit-comment>`;
}

export function voteHtml(thingId: string, score: number): string {
  return `<shreddit-vote-animations thing-id="${thingId}"><span>
    <button upvote aria-pressed="false">Upvote</button>
    <span><faceplate-number number="${score}">${score}</faceplate-number></span>
    <button downvote aria-pressed="false">Downvote</button></span></shreddit-vote-animations>`;
}
