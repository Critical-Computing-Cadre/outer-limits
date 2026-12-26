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

function track(info: object[]): void {
  const request = new XMLHttpRequest();
  request.open("POST", "/svc/shreddit/events");
  request.setRequestHeader("content-type", "application/json");
  request.send(JSON.stringify({ CSRF: "token", info }));
}

/** Everything the site does once a page, or a new piece of one, is showing. */
function arrive(): void {
  graphql("UserCommunityAchievements", { subredditId: "t5_1stand" });
  const metrics = JSON.stringify({ meta: { page_type: "stand-in" } });
  navigator.sendBeacon("/svc/shreddit/perfMetrics", metrics);
  trackViews();
}

function trackViews(): void {
  const posts = [...document.querySelectorAll("shreddit-post:not([seen])")];
  for (const post of posts) post.setAttribute("seen", "");
  if (posts.length > 0) track(posts.map((post) => ({ action: "view", post: { id: post.id } })));
}

customElements.define(
  "shreddit-post",
  class extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML = `
        <slot name="credit-bar"></slot><slot name="title"></slot><slot name="text-body"></slot>
        <rpl-action-bar><div data-testid="action-row"><span>${voteHtml(this.id, Number(this.getAttribute("score")))}</span>
        <button name="comments-action-button" type="button">Comments</button></div></rpl-action-bar>`;
      root
        .querySelector("[name=comments-action-button]")
        ?.addEventListener("click", () => open(this.getAttribute("permalink") ?? "/"));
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

const nearTheEnd = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) if (isIntersecting) loadMore(target);
});
customElements.define(
  "faceplate-partial",
  class extends HTMLElement {
    connectedCallback() {
      nearTheEnd.observe(this);
    }
  },
);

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
  document
    .querySelector("main")
    ?.replaceWith(document.adoptNode(next.querySelector("main") as Node));
  arrive();
}
addEventListener("popstate", () => open(location.pathname, false));
document.addEventListener("click", (event) => {
  const link = (event.target as Element).closest("a");
  if (!link) return;
  event.preventDefault();
  open(link.pathname);
});

arrive();
