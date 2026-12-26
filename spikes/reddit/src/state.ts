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
 * overwrite each other. Everything here has already been described: no words are ever stored.
 */
export type State = { step: Step; recording: boolean; page: LookedAt | null };
export const FRESH: State = { step: "post-page", recording: false, page: null };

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
  await chrome.storage.session.clear();
  await chrome.storage.session.set({ step, recording, page: null } satisfies State);
}
