import { voteHtml } from "./render.ts";

/** A post as the site builds it, with its shadow root, for tests that don't run the site's code. */
export function buildPost(parent: HTMLElement, where: "feed" | "page"): HTMLElement {
  const title =
    where === "page"
      ? `<h1 slot="title" id="original-title" aria-describedby="original-title">Original title</h1>`
      : `<a slot="full-post-link" data-ks-id="t3_1chang" href="/r/StandIn/comments/1chang/original_title/">Original title</a><a slot="title" href="/r/StandIn/comments/1chang/original_title/">Original title</a>`;
  parent.insertAdjacentHTML(
    "beforeend",
    `<shreddit-post id="t3_1chang" post-title="Original title" author="original_author" score="7"
      comment-count="3" permalink="/r/StandIn/comments/1chang/original_title/" content-href="/r/StandIn/comments/1chang/original_title/" aria-labelledby="original-title">
      <span slot="credit-bar"><faceplate-tracker noun="user_profile"><a href="/user/original_author/"
        aria-label="original_author's profile"><span avatar><img src="/original_author.png" alt=""></span>
        <span>original_author</span></a></faceplate-tracker></span>
      ${title}
      <shreddit-post-text-body slot="text-body"><div slot="text-body"><div><p class="words">Original words.</p></div></div></shreddit-post-text-body>
    </shreddit-post>`,
  );
  const post = parent.lastElementChild as HTMLElement;
  post.attachShadow({
    mode: "open",
  }).innerHTML = `<slot name="title"></slot><rpl-action-bar thing-id="t3_1chang">${voteHtml("t3_1chang", 7)}
     <button name="comments-action-button"><faceplate-number number="3">3</faceplate-number></button></rpl-action-bar>`;
  return post;
}
