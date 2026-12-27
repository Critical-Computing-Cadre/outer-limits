import type { Action } from "./catch.ts";
import { type Place, placeOf } from "./decide.ts";
import { LeakWatcher } from "./leaks.ts";
import { describeRequest, readBody, type SeenRequest } from "./requests.ts";
import {
  type Arrival,
  keepInOrder,
  keepPage,
  keepRequest,
  keepSeen,
  keepVisit,
  type Message,
  readKept,
  readPage,
  readSettings,
  readState,
} from "./state.ts";

const sites = { urls: chrome.runtime.getManifest().host_permissions ?? [] };

// Watching. `webRequest` can't block anything here: that's what the rules below are for.
const watcher = new LeakWatcher(async (tabId): Promise<Place> => {
  const { changedIds } = await readSettings();
  return changedIds.length > 0
    ? { page: await readPage(tabId), changedIds }
    : { page: "other", changedIds };
});
chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    const { method, url, type, tabId, requestId } = details;
    const seen: SeenRequest = { method, url, type, tabId, body: readBody(details.requestBody) };
    watcher.seen(requestId, seen);
    record(`${details.timeStamp}:${requestId}`, seen);
    return undefined;
  },
  sites,
  ["requestBody"],
);
chrome.webRequest.onSendHeaders.addListener(async ({ requestId }) => {
  const leak = await watcher.sent(requestId);
  if (leak) await keepInOrder("leak", leak);
}, sites);
chrome.webRequest.onErrorOccurred.addListener(({ requestId }) => watcher.stopped(requestId), sites);

async function record(order: string, seen: SeenRequest): Promise<void> {
  if ((await readState()).recording) await keepRequest(order, describeRequest(seen));
}

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  const tabId = sender.tab?.id;
  if (message.type === "acted") keepInOrder("action", message.action);
  if (message.type === "visited") keepVisit(message.visit);
  if (message.type === "saw") keepSeen(message.seen);
  if (message.type !== "arrived" || tabId === undefined) return;
  arrived(tabId, message.path).then(sendResponse);
  return true; // The answer comes later, once the rules are up.
});

async function arrived(tabId: number, path: string): Promise<Arrival> {
  const settings = await readSettings();
  const { page } = placeOf(path, settings.changedIds);
  await keepPage(tabId, page);
  await onlyReads(tabId, settings.second && page === "post");
  await letActivityOut(settings.activity);
  return { settings, actions: await readKept<Action>("action") };
}

/**
 * The other half of the second barrier. On a changed post's own page, the browser itself blocks
 * everything from that tab that isn't a read, however the page tries to send it.
 */
async function onlyReads(tabId: number, on: boolean): Promise<void> {
  const rule: chrome.declarativeNetRequest.Rule = {
    id: tabId,
    action: { type: "block" },
    condition: {
      tabIds: [tabId],
      excludedRequestMethods: ["get", "head", "options"],
      resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest", "ping", "other"],
    },
  };
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [tabId],
    addRules: on ? [rule] : [],
  });
}

/** For comparing. It goes ahead of the rule above, which is the only thing it makes a hole in. */
async function letActivityOut(on: boolean): Promise<void> {
  const id = 2 ** 31 - 1; // The highest there is, since the other rules use the IDs of tabs.
  const rule: chrome.declarativeNetRequest.Rule = {
    id,
    priority: 2,
    action: { type: "allow" },
    condition: { urlFilter: "/svc/shreddit/events^", requestMethods: ["post"] },
  };
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [id],
    addRules: on ? [rule] : [],
  });
}
chrome.tabs.onRemoved.addListener((tabId) => onlyReads(tabId, false));
