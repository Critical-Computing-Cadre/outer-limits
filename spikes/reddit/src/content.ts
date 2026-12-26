import { describePage } from "./look.ts";
import { describePath } from "./requests.ts";
import type { LookedAt } from "./state.ts";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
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
