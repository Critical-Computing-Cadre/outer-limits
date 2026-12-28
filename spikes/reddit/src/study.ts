import { lookAround, NOTHING_AROUND, noteSent, watchPaints, watchReads } from "./around.ts";
import { BOX, drawBox } from "./box.ts";
import { type Action, catchActions } from "./catch.ts";
import { OURS, photocopy } from "./copy.ts";
import { placeOf } from "./decide.ts";
import {
  drawComment,
  drawFeedItem,
  feedItems,
  fillPost,
  placeInFeed,
  showMineOn,
  unvotedFirst,
} from "./fill.ts";
import { allNotes, catchUp, follow, NO_NOTES } from "./follow.ts";
import type { GuardSettings } from "./guard.ts";
import { PAGE } from "./map.ts";
import { mineFrom } from "./mine.ts";
import { everyElement, ownText } from "./parts.ts";
import { ADDED_PLACE, type Planted, type PlantedComment, REPOTTING, WATERING } from "./planted.ts";
import { halfVisible, SeenPosts } from "./seen.ts";
import {
  type Arrival,
  type Message,
  PAGE_SENT,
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

/**
 * Tells the background script something. When the extension is updated, reloaded, or turned off, a
 * page that's already open keeps this script but can't reach the rest. The page goes on working,
 * but there's nobody left to tell.
 */
async function tell(message: Message): Promise<Arrival | undefined> {
  return chrome.runtime?.id ? chrome.runtime.sendMessage(message) : undefined;
}

/** Shows the page's posts and feed. Nothing to do once they're showing. */
let uncover: (() => void) | undefined;

/** The page has had long enough. Whatever isn't ready is left out, rather than hiding the rest. */
let isLate = false;

async function start(): Promise<void> {
  uncover = coverPosts();
  for (const name of ["pointerdown", "keydown"]) addEventListener(name, touched, true);
  document.addEventListener(PAGE_SENT, (event) =>
    noteSent(JSON.parse((event as CustomEvent<string>).detail)),
  );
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
    const anything = { childList: true, characterData: true, subtree: true };
    new MutationObserver(draw).observe(document, anything);
    draw();
    if (settings.change) setInterval(keepUp, 500);
  } catch (problem) {
    // Without the extension's other half there's no study, so the site is left as it was.
    showPage();
    throw problem;
  }
}

/** From now on, what the page sends could be about something this person did. */
function touched(event: Event): void {
  if (!event.isTrusted) return;
  for (const name of ["pointerdown", "keydown"]) removeEventListener(name, touched, true);
  tell({ type: "touched" });
}

function showPage(): void {
  uncover?.();
  uncover = undefined;
}

/** Tells the background script which page this is. By the time it answers, its rules are up. */
async function arrive(): Promise<void> {
  const first = settings === undefined;
  const arrival = await tell({ type: "arrived", path: location.pathname, isLoad: first });
  if (!arrival) return;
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
let nextTry = 0;

/** Draws whatever isn't drawn yet. Runs after every change to the page, so it's quick when done. */
function draw(): void {
  if (!planted || !settings) return;
  const feed = document.querySelector(PAGE.feed);
  const originals = [...document.querySelectorAll(`${PAGE.post}[id="${planted.id}"]`)];
  if (settings.change) {
    const unfinished = originals.filter((original) => !changed(original));
    const isAdded = !feed || placeInFeed(feed, REPOTTING, ADDED_PLACE) === "done";
    const added = feed?.querySelector(`[${OURS}="${REPOTTING.id}"]`)?.closest(PAGE.feedItem);
    if (feed && added) follow(added, () => drawFeedItem(feed, REPOTTING));
    renameTab();
    renameAnnouncement();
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
    const thread = drawThread(original, planted);
    if (thread) drawing.push(drawBox(planted.id), thread);
    else attempt.missing.push("a comment to copy");
  }
  if (attempt.missing.length === 0) {
    original.after(...drawing);
    const { parentElement } = original;
    const post = planted;
    follow(copy, () => {
      const now = parentElement?.querySelector(`${PAGE.post}[id="${post.id}"]`);
      const next = now && photocopy(now);
      return next && fillPost(next, post, where).length === 0 ? next : undefined;
    });
    for (const thread of drawing.filter((el) => el.matches(`[${OURS}=thread]`))) {
      for (const [i, comment] of post.comments.entries()) followComment(thread, i, comment);
    }
    showMine();
    return true;
  }
  if (where === "feed" || now - attempt.since < LIMIT_MS) return false;
  original.after(notAvailable());
  return true;
}

function drawThread(original: Element, { comments }: Planted): Element | undefined {
  const thread = document.createElement("div");
  thread.setAttribute(OURS, "thread");
  thread.append(
    ...comments.flatMap((comment) => drawLikeAny(original.parentElement, comment) ?? []),
  );
  return thread.childElementCount === comments.length ? thread : undefined;
}

function followComment(thread: Element, index: number, comment: PlantedComment): void {
  const drawing = thread.children[index];
  if (drawing) follow(drawing, () => drawLikeAny(thread.parentElement, comment));
}

/** Draws a comment like one of the site's own on this page. */
function drawLikeAny(page: Element | null, comment: PlantedComment): HTMLElement | undefined {
  for (const like of unvotedFirst([...(page?.querySelectorAll(PAGE.comment) ?? [])])) {
    const drawing = drawComment(like, comment);
    if (drawing) return drawing;
  }
  return undefined;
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
    for (const comment of mine.comments) {
      if (thread.querySelector(`[${OURS}="${comment.id}"]`)) continue;
      const drawing = drawLikeAny(thread.parentElement, comment);
      if (!drawing) continue;
      thread.prepend(drawing);
      followComment(thread, 0, comment);
    }
  }
  for (const copy of document.querySelectorAll(`[${OURS}^=t1_], [${OURS}^=t3_]`)) {
    const id = copy.getAttribute(OURS) ?? "";
    const comments = mine.comments.filter((comment) => comment.on === id);
    showMineOn(copy, mine.votes[id], comments.length);
  }
}

/** The site may still be building what we copied, so our copies keep up with it for a while. */
function keepUp(): void {
  if (catchUp()) showMine();
  Object.assign(visit, allNotes());
  saveSoon();
}

/** The site reads the original's title out to screen readers. */
function renameAnnouncement(): void {
  const announcer = document.querySelector(PAGE.announcer);
  if (!announcer || !planted || !settings?.originalTitle) return;
  for (const text of [...everyElement(announcer)].flatMap(ownText)) {
    const renamed = text.data.replaceAll(settings.originalTitle, () => planted?.title ?? "");
    if (renamed !== text.data) text.data = renamed;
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

function partsOf(settings: Settings | undefined): Visit["parts"] {
  if (!settings?.change) return "only block";
  return settings.second ? "both" : "only change";
}

const newVisit = (byClick: boolean): Visit => ({
  id: `${Date.now()}-${crypto.randomUUID()}`,
  page: "other",
  byClick,
  originalFrames: 0,
  elsewhere: [],
  missing: [],
  drawn: false,
  ...NO_NOTES,
  parts: partsOf(settings),
  around: NOTHING_AROUND,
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
  arrivedAt = performance.now();
  draw();
}

/** The page around the post comes in over some seconds, so this looks again until it should have. */
function noteAround(): void {
  if (performance.now() - arrivedAt > AROUND_MS) return;
  visit.around = lookAround(arrivedAt);
  saveSoon();
}
const AROUND_MS = 30_000;
let arrivedAt = 0;

function keepRecords(id: string, title: string): void {
  // The settings weren't here yet when this was first made.
  visit = newVisit(false);
  watchPaints();
  watchReads();
  setInterval(noteAround, 1000);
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
