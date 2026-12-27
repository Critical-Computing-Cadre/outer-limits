import { describePage } from "./look.ts";
import { PAGE } from "./map.ts";
import { describePath } from "./requests.ts";
import type { LookedAt, OpenPost } from "./state.ts";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message === "which post") sendResponse(openPost());
  if (message !== "look") return;
  const page: LookedAt = {
    host: location.host,
    path: describePath(location.pathname),
    tree: describePage(document.body, (el) =>
      el instanceof HTMLElement ? chrome.dom.openOrClosedShadowRoot(el) : null,
    ),
  };
  sendResponse(page);
});

function openPost(): OpenPost | null {
  const id = /\/comments\/(\w+)/.exec(location.pathname)?.[1];
  const post = document.querySelector(`${PAGE.post}[id="t3_${id}"]`);
  return post && { id: post.id, title: post.getAttribute("post-title") ?? "" };
}
