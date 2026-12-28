import { voteHtml } from "./render.ts";

// What the stand-in's pages do in the browser. It sends what the reports saw Reddit send: votes and
// reads to one address, a comment's words while they're typed, and tracking about several posts at
// once. It uses every way a page has of sending something. Some operation names are made up, for
// actions the reports didn't cover: a vote on a comment, and saving.

const GRAPHQL = "/svc/shreddit/graphql";

function graphql(operation: string, variables: object): void {
  fetch(GRAPHQL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ operation, variables, csrf_token: "token" }),
  });
}

function track(info: object[]): Promise<Response> {
  return fetch("/svc/shreddit/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ CSRF: "token", info }),
  });
}

/** The first log of a page that was just loaded. Its answer is the only one with much in it. */
async function logOpening(): Promise<string> {
  const id = document.querySelector("shreddit-post[view-context=page]")?.id;
  const info = [{ action: "load", adblock: { enabled: false }, ...(id && { post: { id } }) }];
  return (await track(info)).text();
}

/** Everything the site does once a page, or a new piece of one, is showing. */
function arrive(): void {
  graphql("UserCommunityAchievements", { subredditId: "t5_1stand" });
  const metrics = JSON.stringify({ meta: { page_type: "stand-in" } });
  navigator.sendBeacon("/svc/shreddit/perfMetrics", metrics);
  announce();
  trackViews();
}

function trackViews(): void {
  const posts = [...document.querySelectorAll("shreddit-post:not([seen])")];
  for (const post of posts) post.setAttribute("seen", "");
  if (posts.length > 0) track(posts.map((post) => ({ action: "view", post: { id: post.id } })));
}

const styles = new CSSStyleSheet();
styles.replaceSync(`
  :host { display: block; padding: 12px; }
  rpl-action-bar { display: flex; color: rgb(10, 90, 40); }
  :host([view-context="page"]) rpl-action-bar { color: rgb(90, 10, 40); }`);

customElements.define(
  "pdp-back-button",
  class extends HTMLElement {
    connectedCallback() {
      const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
      root.innerHTML = `<button aria-label="Back" type="button">Back</button>`;
      root.querySelector("button")?.addEventListener("click", () => history.back());
    }
  },
);

customElements.define(
  "shreddit-post",
  class extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      const root = this.attachShadow({ mode: "open" });
      root.adoptedStyleSheets = [styles];
      const votes = this.hasAttribute("broken")
        ? ""
        : voteHtml(this.id, Number(this.getAttribute("score")));
      const link = this.getAttribute("permalink") ?? "/";
      const comments = this.getAttribute("comment-count");
      const count = `<faceplate-number number="${comments}">${comments}</faceplate-number> Comments`;
      const toComments =
        this.getAttribute("view-context") === "feed"
          ? `<a name="comments-action-button" href="${link}">${count}</a>`
          : `<button name="comments-action-button" type="button">${count}</button>`;
      root.innerHTML = `<slot name="full-post-link"></slot><slot name="credit-bar"></slot>
        <slot name="title"></slot><slot name="text-body"></slot>
        <rpl-action-bar><div data-testid="action-row"><span>${votes}</span>${toComments}
        <slot name="repost-button"></slot><slot name="share-button"><shreddit-post-share-button permalink="${link}">
        <button type="button">Share</button></shreddit-post-share-button></slot></div></rpl-action-bar>`;
      root.querySelector("a")?.addEventListener("click", (event) => {
        event.preventDefault();
        open(link);
      });
      const save = this.querySelector("[noun=save] [role=menuitem]");
      const saveIt = () => graphql("UpdatePostSaveState", { input: { postId: this.id } });
      save?.addEventListener("click", saveIt);
      save?.addEventListener("keydown", (e) => (e as KeyboardEvent).key === "Enter" && saveIt());
    }
  },
);

customElements.define(
  "shreddit-vote-animations",
  class extends HTMLElement {
    connectedCallback() {
      this.addEventListener("click", (event) => {
        const button = (event.target as Element).closest("button");
        if (!button) return;
        const pressed = button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", String(pressed));
        const voteState = pressed ? (button.hasAttribute("upvote") ? "UP" : "DOWN") : "NONE";
        const id = this.getAttribute("thing-id") ?? "";
        if (id.startsWith("t3_")) {
          graphql("UpdatePostVoteState", { input: { postId: id, voteState } });
        } else graphql("UpdateCommentVoteState", { input: { commentId: id, voteState } });
        track([{ action: "click", noun: "vote", post: { id } }]);
      });
    }
  },
);

// Two things the first run on Reddit suggested. Some styles depend on the name of an element further
// up, and a comment's buttons are only finished some time after the comment arrives.
const pageStyles = new CSSStyleSheet();
pageStyles.replaceSync(`
  shreddit-comment details[open] [icon-name="add-circle"] { display: none; }
  shreddit-comment-action-row > shreddit-vote-animations { display: none; }
  rpl-dropdown { display: contents; }
  img { vertical-align: middle; }
  screen-reader-alert-outlet { position: absolute; width: 1px; height: 1px; overflow: hidden; }`);
document.adoptedStyleSheets = [pageStyles];

customElements.define(
  "shreddit-comment-action-row",
  class extends HTMLElement {
    connectedCallback() {
      setTimeout(() => {
        if (this.shadowRoot) return;
        this.querySelector("shreddit-vote-animations")?.remove();
        const votes = voteHtml(
          this.getAttribute("comment-id") ?? "",
          Number(this.getAttribute("score")),
        );
        this.attachShadow({
          mode: "open",
        }).innerHTML = `<div>${votes}<slot name="comment-reply"></slot></div>`;
      }, 600);
    }
  },
);

/** Tells screen readers which page this is, since they can't tell when there's no reload. */
function announce(): void {
  document.querySelector("screen-reader-alert-outlet")?.remove();
  const outlet = document.createElement("screen-reader-alert-outlet");
  outlet.innerHTML = `<faceplate-screen-reader-content aria-live="polite"><span></span></faceplate-screen-reader-content>`;
  document.querySelector("shreddit-app")?.append(outlet);
  // Filled in a moment later, or a screen reader wouldn't notice.
  const title = document.querySelector("shreddit-post h1")?.textContent;
  setTimeout(() => {
    const words = outlet.querySelector("span");
    if (words) words.textContent = title ? `${title} : r/StandIn` : "r/StandIn";
  }, 100);
}

customElements.define(
  "shreddit-composer",
  class extends HTMLElement {
    connectedCallback() {
      const postId = this.closest("comment-composer-host")?.getAttribute("post-id") ?? "";
      const words = this.querySelector<HTMLElement>("[slot=rte]");
      let waiting = 0;
      words?.addEventListener("input", () => {
        clearTimeout(waiting);
        waiting = window.setTimeout(() => {
          const commentBody = words.textContent;
          graphql("EvaluateCommentAutomationsByPostId", { postId, input: { commentBody } });
        }, 100);
      });
      this.querySelector("[slot=submit-button]")?.addEventListener("click", () => {
        const form = new FormData();
        form.set("content", words?.textContent ?? "");
        fetch(`/svc/shreddit/${postId}/create-comment`, { method: "POST", body: form });
      });
    }
  },
);

// Before the end is on screen, so whether more posts come doesn't depend on a pixel or two.
const nearTheEnd = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) if (isIntersecting) loadMore(target);
  },
  { rootMargin: "300px" },
);
customElements.define(
  "faceplate-partial",
  class extends HTMLElement {
    connectedCallback() {
      if (this.getAttribute("loading") !== "programmatic") nearTheEnd.observe(this);
    }
  },
);

/**
 * Fetches the sidebars, but only shows them once the first log has had its full answer. Reddit did
 * the same: with an empty answer it fetched them and never showed them.
 */
async function loadSidebars(answer: Promise<string>): Promise<void> {
  // `?stuck` is a page whose sidebars never come.
  if (location.search.includes("stuck")) return;
  for (const partial of document.querySelectorAll("faceplate-partial[loading=programmatic]")) {
    const html = await (await fetch(partial.getAttribute("src") ?? "")).text();
    if ((await answer).length > 2) partial.innerHTML = html;
  }
}

async function loadMore(partial: Element): Promise<void> {
  nearTheEnd.unobserve(partial);
  const response = await fetch(partial.getAttribute("src") ?? "");
  partial.outerHTML = await response.text();
  trackViews();
}

/** Going from page to page without a reload, as Reddit does. */
async function open(path: string, remember = true): Promise<void> {
  const response = await fetch(`${path}?screen_view_count=2`);
  const next = new DOMParser().parseFromString(await response.text(), "text/html");
  if (remember) history.pushState(null, "", path);
  document.title = next.title;
  showMain(next);
  arrive();
}

function showMain(next: Document): void {
  const main = document.adoptNode(next.querySelector("main") as Element);
  document.querySelector("main")?.replaceWith(main);
}

/** Draws the post again, then the whole page, the way a live site might at any moment. */
async function redraw(): Promise<void> {
  const text = await (await fetch(location.pathname)).text();
  const next = new DOMParser().parseFromString(text, "text/html");
  const post = next.querySelector("shreddit-post")?.cloneNode(true);
  if (post) document.querySelector("shreddit-post")?.replaceWith(post);
  setTimeout(showMain, 500, next);
}
if (new URLSearchParams(location.search).has("redraw")) setTimeout(redraw, 500);

addEventListener("popstate", () => open(location.pathname, false));
document.addEventListener("click", (event) => {
  const link = (event.target as Element).closest("a");
  if (!link?.href) return;
  event.preventDefault();
  open(link.pathname);
});

loadSidebars(logOpening());
arrive();
