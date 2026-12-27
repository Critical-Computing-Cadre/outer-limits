import { BOX, drawBox } from "./box.ts";
import { type Action, catchActions } from "./catch.ts";
import { OURS, photocopy } from "./copy.ts";
import { placeOf } from "./decide.ts";
import { drawComment, feedItems, fillPost, placeInFeed, showMineOn } from "./fill.ts";
import type { GuardSettings } from "./guard.ts";
import { PAGE } from "./map.ts";
import { mineFrom } from "./mine.ts";
import { ADDED_PLACE, type Planted, REPOTTING, WATERING } from "./planted.ts";
import { halfVisible, SeenPosts } from "./seen.ts";
import {
  type Arrival,
  type Message,
  SETTINGS_ARRIVED,
  type Settings,
  type Visit,
} from "./state.ts";
import { coverPosts, hideOriginal, OriginalWatch } from "./timing.ts";

// Runs on every page of the site, before any of the site's own code. It puts the barriers up, draws
// the changes, and keeps a record of what was shown.

/** How long a post can be there without us managing to change it. */
const LIMIT_MS = 3000;

let settings: Settings | undefined;
let actions: Action[] = [];
let planted: Planted | undefined;
const tell = (message: Message) => chrome.runtime.sendMessage(message);

/** Shows the page's posts and feed. Nothing to do once they're showing. */
let uncover: (() => void) | undefined;

/** The page has had long enough. Whatever isn't ready is left out, rather than hiding the rest. */
let isLate = false;

async function start(): Promise<void> {
  uncover = coverPosts();
  document.addEventListener("DOMContentLoaded", () => {
    draw();
    setTimeout(() => {
      isLate = true;
      draw();
    }, LIMIT_MS);
  });
  try {
    catchActions(window, () => (settings?.first ? settings.changedIds : []), acted);
    await arrive();
    const id = settings?.changedIds[0];
    if (!settings || !id) {
      showPage();
      return;
    }
    planted = { ...WATERING, id };
    if (settings.change) hideOriginal(id);
    keepRecords(id, settings.originalTitle);
    new MutationObserver(draw).observe(document, { childList: true, subtree: true });
    draw();
  } catch (problem) {
    // Without the extension's other half there's no study, so the site is left as it was.
    showPage();
    throw problem;
  }
}

function showPage(): void {
  uncover?.();
  uncover = undefined;
}

/** Tells the background script which page this is. By the time it answers, its rules are up. */
async function arrive(): Promise<void> {
  const first = settings === undefined;
  const arrival: Arrival = await tell({ type: "arrived", path: location.pathname });
  settings = arrival.settings;
  if (!first) return;
  actions = arrival.actions;
  const detail: GuardSettings = { on: settings.second, changedIds: settings.changedIds };
  document.dispatchEvent(new CustomEvent(SETTINGS_ARRIVED, { detail: JSON.stringify(detail) }));
  // Reddit goes from page to page without a reload, and the browser brings old pages back whole.
  navigation.addEventListener("currententrychange", moved);
  window.addEventListener("pageshow", (event) => event.persisted && moved());
}

function acted(action: Action): void {
  actions.push(action);
  tell({ type: "acted", action });
  if (action.kind === "back") history.back();
  if (action.kind === "comment") {
    for (const box of document.querySelectorAll(BOX)) {
      box.shadowRoot?.querySelector("form")?.reset();
    }
  }
  showMine();
}

// ---- Drawing -----------------------------------------------------------------------------------

type Attempt = { since: number; missing: string[] };
const attempts = new WeakMap<Element, Attempt>();
/** For each list of comments we've drawn, the site's own comment they're drawn like. */
const drawnLike = new WeakMap<Element, Element>();
let nextTry = 0;

/** Draws whatever isn't drawn yet. Runs after every change to the page, so it's quick when done. */
function draw(): void {
  if (!planted || !settings) return;
  const feed = document.querySelector(PAGE.feed);
  const originals = [...document.querySelectorAll(`${PAGE.post}[id="${planted.id}"]`)];
  if (settings.change) {
    const unfinished = originals.filter((original) => !changed(original));
    const isAdded = !feed || placeInFeed(feed, REPOTTING, ADDED_PLACE) === "done";
    renameTab();
    clearTimeout(nextTry);
    if (unfinished.length > 0) nextTry = window.setTimeout(draw, 100);
    visit.drawn = originals.length > 0 && originals.every((o) => drawnFor(o) !== undefined);
    visit.missing = originals.flatMap((original) => attempts.get(original)?.missing ?? []);
    const isReady = document.readyState !== "loading" && unfinished.length === 0 && isAdded;
    if (isReady || isLate) showPage();
  } else showPage();
  notePage(feed);
}

const drawnFor = (original: Element, what = planted?.id): Element | undefined =>
  [...(original.parentElement?.children ?? [])].find((el) => el.getAttribute(OURS) === what);

/** Draws our version of a post beside the original. Returns whether there's nothing left to do. */
function changed(original: Element): boolean {
  if (!planted || drawnFor(original) || drawnFor(original, "unavailable")) return true;
  const where = original.closest(PAGE.feedItem) ? "feed" : "page";
  // A page still arriving isn't late, however slow the connection.
  const now = performance.now();
  const attempt = attempts.get(original) ?? { since: now, missing: [] };
  if (document.readyState === "loading") attempt.since = now;
  attempts.set(original, attempt);

  const copy = photocopy(original);
  attempt.missing = fillPost(copy, planted, where);
  const drawing: Element[] = [copy];
  if (where === "page") {
    const comments = original.parentElement?.querySelectorAll(PAGE.comment) ?? [];
    const like = [...comments].find((c) => drawComment(c, { ...REPOTTING, score: 0 }));
    if (like) drawing.push(drawBox(planted.id), drawThread(like, planted));
    else attempt.missing.push("a comment to copy");
  }
  if (attempt.missing.length === 0) {
    original.after(...drawing);
    showMine();
    return true;
  }
  if (where === "feed" || now - attempt.since < LIMIT_MS) return false;
  original.after(notAvailable());
  return true;
}

function drawThread(like: Element, { comments }: Planted): Element {
  const thread = document.createElement("div");
  thread.setAttribute(OURS, "thread");
  thread.append(...comments.flatMap((comment) => drawComment(like, comment) ?? []));
  drawnLike.set(thread, like);
  return thread;
}

function notAvailable(): Element {
  const notice = document.createElement("div");
  notice.setAttribute(OURS, "unavailable");
  notice.style.cssText = "padding: 48px 16px; text-align: center";
  notice.textContent = "This page isn't available";
  return notice;
}

/** Shows this person's own votes and comments on everything we've drawn. */
function showMine(): void {
  const mine = mineFrom(actions);
  for (const thread of document.querySelectorAll(`[${OURS}=thread]`)) {
    const like = drawnLike.get(thread);
    for (const comment of mine.comments) {
      const isDrawn = thread.querySelector(`[${OURS}="${comment.id}"]`);
      const drawing = like && !isDrawn && drawComment(like, comment);
      if (drawing) thread.prepend(drawing);
    }
  }
  for (const copy of document.querySelectorAll(`[${OURS}^=t]`)) {
    const id = copy.getAttribute(OURS) ?? "";
    const comments = mine.comments.filter((comment) => comment.on === id);
    showMineOn(copy, mine.votes[id], comments.length);
  }
}

/** The browser tab shows the post's title too. */
function renameTab(): void {
  if (!planted || !settings || document.title === "") return;
  if (placeOf(location.pathname, settings.changedIds).page !== "post") return;
  if (document.title.includes(planted.title)) return;
  document.title = planted.title + (/ : r\/\w+$/.exec(document.title)?.[0] ?? "");
}

// ---- Keeping a record --------------------------------------------------------------------------

const newVisit = (byClick: boolean): Visit => ({
  id: `${Date.now()}-${crypto.randomUUID()}`,
  page: "other",
  byClick,
  originalFrames: 0,
  elsewhere: [],
  missing: [],
  drawn: false,
  addedAt: null,
});
let visit = newVisit(false);
let path = location.pathname;
const seen = new SeenPosts();
let nextSave = 0;

function moved(): void {
  arrive();
  if (location.pathname === path) return;
  save();
  path = location.pathname;
  visit = newVisit(true);
  draw();
}

function keepRecords(id: string, title: string): void {
  new OriginalWatch(
    { id, title },
    () => {
      visit.originalFrames++;
      saveSoon();
    },
    (where) => {
      if (!visit.elsewhere.includes(where)) visit.elsewhere.push(where);
      saveSoon();
    },
  );
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) seen.pause(Date.now());
    else seen.resume(Date.now());
    save();
  });
  window.addEventListener("pagehide", save);
}

function notePage(feed: Element | null): void {
  if (!settings) return;
  const { page } = placeOf(location.pathname, settings.changedIds);
  visit.page = page === "post" ? "post" : feed ? "feed" : "other";
  if (feed) {
    const items = feedItems(feed);
    const added = items.findIndex((item) => item.querySelector(`[${OURS}="${REPOTTING.id}"]`));
    visit.addedAt = added === -1 ? null : added + 1;
    // Nothing has been seen while it's all still covered.
    for (const item of uncover ? [] : items) {
      const post = shownPost(item);
      if (post && !watched.has(post)) {
        watched.add(post);
        onScreen.observe(post);
      }
    }
  }
  saveSoon();
}

const watched = new WeakSet<Element>();
/** What a feed's item shows: our drawing if it has one, or the site's own post. */
function shownPost(item: Element): Element | null {
  const post = item.querySelector(`[${OURS}^=t3_]`) ?? item.querySelector(PAGE.post);
  return settings?.change && post?.id === planted?.id ? null : post;
}

const onScreen = new IntersectionObserver(
  (entries) => {
    for (const { target, intersectionRect, boundingClientRect } of entries) {
      const id = target.getAttribute(OURS) ?? target.id;
      const at = { shown: intersectionRect.height, height: boundingClientRect.height };
      if (!halfVisible({ ...at, screen: window.innerHeight })) {
        seen.hide(id, Date.now());
        continue;
      }
      const item = target.closest(PAGE.feedItem);
      const place = item?.parentElement ? feedItems(item.parentElement).indexOf(item) + 1 : 0;
      const title = target.getAttribute("post-title") ?? "";
      seen.show({ id, title, place, planted: target.hasAttribute(OURS) }, Date.now());
    }
    saveSoon();
  },
  { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
);

/** Saves at most five times a second, however often there's something new. */
function saveSoon(): void {
  nextSave ||= window.setTimeout(save, 200);
}

function save(): void {
  clearTimeout(nextSave);
  nextSave = 0;
  tell({ type: "visited", visit });
  const list = seen.list(Date.now());
  if (list.length > 0) tell({ type: "saw", seen: list });
}
start();
