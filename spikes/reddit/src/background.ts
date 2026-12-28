import type { Action } from "./catch.ts";
import { isActivity, type Place, placeOf } from "./decide.ts";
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
  if (changedIds.length === 0) return { page: "other", changedIds };
  return { page: await readPage(tabId), changedIds, firstLog: await awaitsFirstLog(tabId) };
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
chrome.webRequest.onSendHeaders.addListener(async ({ requestId, method, url, type, tabId }) => {
  const leak = await watcher.sent(requestId);
  if (leak) await keepInOrder("leak", leak);
  const isLog = isActivity({ method, url, type, tabId, body: { kind: "none" } });
  if (isLog && (await awaitsFirstLog(tabId))) await letFirstLogOut(tabId, false);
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
  if (tabId === undefined) return;
  if (message.type === "touched") letFirstLogOut(tabId, false);
  if (message.type !== "arrived") return;
  arrived(tabId, message.path, message.isLoad).then(sendResponse);
  return true; // The answer comes later, once the rules are up.
});

async function arrived(tabId: number, path: string, isLoad: boolean): Promise<Arrival> {
  const settings = await readSettings();
  const { page } = placeOf(path, settings.changedIds);
  await keepPage(tabId, page);
  await onlyReads(tabId, settings.second && page === "post");
  await letFirstLogOut(tabId, isLoad && settings.second && page !== "other");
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

/** The highest ID there is, since the rules above use the IDs of tabs. */
const FIRST_LOG = 2 ** 31 - 1;

/** The rule for the tabs whose page hasn't sent its first activity log yet. */
async function firstLogTabs(): Promise<number[]> {
  const rules = await chrome.declarativeNetRequest.getSessionRules({ ruleIds: [FIRST_LOG] });
  return rules[0]?.condition.tabIds ?? [];
}
const awaitsFirstLog = async (tabId: number) => (await firstLogTabs()).includes(tabId);

let lastChange = Promise.resolve();
/**
 * Makes a hole in the rule above, for one address in one tab, or closes it. All tabs share a rule,
 * so changes wait for each other. The guard decides which log uses the hole.
 */
function letFirstLogOut(tabId: number, on: boolean): Promise<void> {
  const change = async () => {
    const others = (await firstLogTabs()).filter((id) => id !== tabId);
    const tabIds = on ? [...others, tabId] : others;
    const rule: chrome.declarativeNetRequest.Rule = {
      id: FIRST_LOG,
      priority: 2,
      action: { type: "allow" },
      condition: { tabIds, urlFilter: "/svc/shreddit/events^", requestMethods: ["post"] },
    };
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [FIRST_LOG],
      addRules: tabIds.length > 0 ? [rule] : [],
    });
  };
  lastChange = lastChange.then(change, change);
  return lastChange;
}

chrome.tabs.onRemoved.addListener((tabId) => {
  onlyReads(tabId, false);
  letFirstLogOut(tabId, false);
});
