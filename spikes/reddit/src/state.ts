import type { Action } from "./catch.ts";
import type { Place } from "./decide.ts";
import type { PageReport } from "./look.ts";
import type { RequestReport } from "./requests.ts";

/** The README's checklist, one saved report each. */
export const STEPS = {
  "post-page": "1. The owner's post, on its own page",
  "community-feed": "2. The community's feed",
  "home-feed": "3. The home feed",
  vote: "4. Your vote off and on, on your own post",
  comment: "5. Write, then delete, a comment on your own post",
  "feed-to-post": "6. From the feed to your own post",
  "old-reddit": "7. The owner's post, in Old Reddit",
  "signed-out": "8. The owner's post, signed out",
} as const;
export type Step = keyof typeof STEPS;

export type LookedAt = { host: string; path: string; tree: PageReport };

/**
 * Kept in `chrome.storage.session`, since the browser stops the background script when it's idle.
 * Each request is also kept there, under a key of its own, so two arriving together can't
 * overwrite each other. Requests and pages have already been described, so none of their words are
 * stored. An action we caught does hold what the person wrote, and never goes in a report.
 */
export type State = { step: Step; recording: boolean; page: LookedAt | null };
export const FRESH: State = { step: "post-page", recording: false, page: null };

/** What's changed, and which barriers are up. Kept when the browser restarts, unlike the rest. */
export type Settings = { changedIds: string[]; first: boolean; second: boolean };
const NOTHING_CHANGED: Settings = { changedIds: [], first: true, second: true };

export async function readSettings(): Promise<Settings> {
  return (await chrome.storage.local.get(NOTHING_CHANGED)) as Settings;
}

/** The name of the message that carries the settings into the page's own world. */
export const SETTINGS_ARRIVED = "outer-limits:settings";

/** What the pages tell the background script. */
export type Message = { type: "arrived"; path: string } | { type: "acted"; action: Action };

const REQUEST = "request:";

export async function readState(): Promise<State> {
  return { ...FRESH, ...(await chrome.storage.session.get(Object.keys(FRESH) as (keyof State)[])) };
}

export async function keepRequest(order: string, report: RequestReport): Promise<void> {
  await chrome.storage.session.set({ [REQUEST + order]: report });
}

/** The requests in the order they were made. */
export async function readRequests(): Promise<RequestReport[]> {
  const everything = await chrome.storage.session.get(null);
  return Object.entries(everything)
    .filter(([key]) => key.startsWith(REQUEST))
    .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
    .map(([, report]) => report as RequestReport);
}

/** Forgets the last report and gets ready for one on this step. */
export async function startOver(step: Step, recording: boolean): Promise<void> {
  const stored = Object.keys(await chrome.storage.session.get(null));
  await chrome.storage.session.remove(stored.filter((key) => key.startsWith(REQUEST)));
  await chrome.storage.session.set({ step, recording, page: null } satisfies State);
}

/** Keeps an action we caught, or a request that got away, in the order they happened. */
export async function keepInOrder(what: "action" | "leak", value: Action | RequestReport) {
  const key = `${what}:${Date.now()}:${crypto.randomUUID()}`;
  await chrome.storage.session.set({ [key]: value });
}

const pageKey = (tabId: number) => `page:${tabId}`;

/** Which kind of page a tab is on. Not its address, which holds a post's title. */
export async function keepPage(tabId: number, page: Place["page"]): Promise<void> {
  await chrome.storage.session.set({ [pageKey(tabId)]: page });
}

/** A request from outside any tab, or from one we don't know, is judged as if it came from a feed. */
export async function readPage(tabId: number): Promise<Place["page"]> {
  const stored = await chrome.storage.session.get({ [pageKey(tabId)]: "feed" });
  return stored[pageKey(tabId)] as Place["page"];
}
