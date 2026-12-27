import type { Around } from "./around.ts";
import type { Action } from "./catch.ts";
import type { Place } from "./decide.ts";
import type { Notes } from "./follow.ts";
import type { PageReport } from "./look.ts";
import type { RequestReport } from "./requests.ts";
import type { Seen } from "./seen.ts";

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
export type Settings = {
  /** The real post being changed, then the IDs of any we made up. None means no study is on. */
  changedIds: string[];
  /** Only kept in this browser, to check it doesn't show up anywhere. */
  originalTitle: string;
  /** Whether to draw the changes. Without it there are only the barriers, for testing them. */
  change: boolean;
  first: boolean;
  second: boolean;
  /** Lets the site's log of what people do past the second barrier. Only for comparing. */
  activity: boolean;
};
export const NOTHING_CHANGED: Settings = {
  changedIds: [],
  originalTitle: "",
  change: false,
  first: true,
  second: true,
  activity: false,
};

export async function readSettings(): Promise<Settings> {
  return (await chrome.storage.local.get(NOTHING_CHANGED)) as Settings;
}

/** The name of the message that carries the settings into the page's own world. */
export const SETTINGS_ARRIVED = "outer-limits:settings";
/** And of the one that says what the page has sent, or tried to. */
export const PAGE_SENT = "outer-limits:sent";

/** The post a tab is showing on its own page. */
export type OpenPost = { id: string; title: string };

/** What happened on one page, from arriving to leaving. Holds nobody's words. */
export type Visit = {
  id: string;
  page: "post" | "feed" | "other";
  /** Came from another page of the site without a reload. */
  byClick: boolean;
  /** How many frames showed any of the original. */
  originalFrames: number;
  /** Where else on the page its title showed, as the names of elements. */
  elsewhere: string[];
  /** Parts of the post we couldn't find. */
  missing: string[];
  drawn: boolean;
  /** Which halves were on. Only a page with both counts towards the results. */
  parts: "both" | "only change" | "only block" | "all but activity";
  around: Around;
  /** The place in the feed of the post we added. */
  addedAt: number | null;
} & Notes;

/** What the pages tell the background script. */
export type Message =
  | { type: "arrived"; path: string }
  | { type: "acted"; action: Action }
  | { type: "visited"; visit: Visit }
  | { type: "saw"; seen: Seen[] };
/** Its answer to the first of those. */
export type Arrival = { settings: Settings; actions: Action[] };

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
  // Finer than a millisecond, for a double click.
  const now = (performance.timeOrigin + performance.now()).toFixed(3);
  await chrome.storage.session.set({ [`${what}:${now}:${crypto.randomUUID()}`]: value });
}

export async function readKept<T>(what: "action" | "leak" | "visit" | "seen"): Promise<T[]> {
  const everything = await chrome.storage.session.get(null);
  const keys = Object.keys(everything).filter((key) => key.startsWith(`${what}:`));
  return keys.sort().map((key) => everything[key] as T);
}

export async function keepVisit(visit: Visit): Promise<void> {
  await chrome.storage.session.set({ [`visit:${visit.id}`]: visit });
}

/** The list from the feed that was looked at last. */
export async function keepSeen(seen: Seen[]): Promise<void> {
  await chrome.storage.session.set({ "seen:last": seen });
}

export async function clearResults(): Promise<void> {
  const keys = Object.keys(await chrome.storage.session.get(null));
  const kept = keys.filter((key) => /^(action|leak|visit|seen):/.test(key));
  await chrome.storage.session.remove(kept);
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
