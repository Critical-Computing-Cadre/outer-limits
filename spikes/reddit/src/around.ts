import type { Sent } from "./guard.ts";
import { PAGE } from "./map.ts";
import { everyElement } from "./parts.ts";
import { describePath } from "./requests.ts";

/** What came of the rest of the page around a post. Holds only names the site's developers chose. */
export type Around = {
  left: boolean;
  right: boolean;
  /** Pieces the site hasn't fetched: when it says it will, and from where. */
  waiting: string[];
  /** The biggest things the browser says it has drawn so far, in order. Some sites wait for one. */
  paints: string[];
  /** The moments the site has marked while loading. */
  marks: string[];
  /** What the page asked for and what we stopped, in order, by the time since it started loading. */
  timeline: string[];
};
export const NOTHING_AROUND: Around = {
  left: false,
  right: false,
  waiting: [],
  paints: [],
  marks: [],
  timeline: [],
};

type Paint = PerformanceEntry & { element: Element | null };
const paints: string[] = [];
export function watchPaints(): void {
  new PerformanceObserver((list) => {
    for (const { element } of list.getEntries() as Paint[]) {
      paints.push(element?.localName ?? "unknown");
    }
  }).observe({ type: "largest-contentful-paint", buffered: true });
}

const MOST_LINES = 200;
const asked: Sent[] = [];
/** Adds to the timeline. The page's own reads come from the browser, and the rest from the guard. */
export function noteSent(sent: Sent): void {
  asked.push(sent);
}
export function watchReads(): void {
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
      const { host, pathname } = new URL(entry.name);
      const isRead = host === location.host && pathname.startsWith("/svc/") && !isWrite(pathname);
      if (!isRead) continue;
      const took = `in ${Math.round(entry.duration)} ms`;
      const line = `GET ${describePath(pathname)}, ${entry.responseStatus} ${took}`;
      noteSent({ at: entry.startTime, line });
    }
  }).observe({ type: "resource", buffered: true });
}
/** The browser doesn't say how something was asked for. The guard has told us about the writes. */
const isWrite = (pathname: string) =>
  asked.some(({ line }) => line.startsWith(`POST ${describePath(pathname)} `));

export function lookAround(since: number): Around {
  const partials = [...everyElement(document)].filter((el) => el.matches(PAGE.partial));
  return {
    left: document.querySelector(PAGE.leftSidebar) !== null,
    right: document.querySelector(PAGE.rightSidebar) !== null,
    waiting: partials.filter((el) => el.childElementCount === 0).map(describePartial),
    paints: [...paints],
    marks: marks(),
    timeline: asked
      .filter(({ at }) => at >= since)
      .sort((a, b) => a.at - b.at)
      .slice(0, MOST_LINES)
      .map(({ at, line }) => `${Math.round(at)} ms: ${line}`),
  };
}

function describePartial(partial: Element): string {
  const when = partial.getAttribute("loading") ?? "";
  const { pathname } = new URL(partial.getAttribute("src") ?? "", location.href);
  return `${/^[a-z-]+$/.test(when) ? when : "?"}: ${describePath(pathname)}`;
}

/** Leaves out any that has part of this page's address in it, since that names the post. */
function marks(): string[] {
  const names = location.pathname.split("/").filter((part) => part !== "" && part !== "comments");
  const all = performance.getEntriesByType("mark").map((mark) => mark.name);
  const safe = all.filter((mark) => /^[\w:./ -]{1,80}$/.test(mark));
  const nameless = safe.filter((mark) => !names.some((name) => mark.includes(name)));
  return [...new Set(nameless.map((mark) => mark.replace(/[\w-]*\d[\w-]*/g, "{id}")))].slice(0, 80);
}
