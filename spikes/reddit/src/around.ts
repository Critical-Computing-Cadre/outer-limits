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
};
export const NOTHING_AROUND: Around = {
  left: false,
  right: false,
  waiting: [],
  paints: [],
  marks: [],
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

export function lookAround(): Around {
  const partials = [...everyElement(document)].filter((el) => el.matches(PAGE.partial));
  return {
    left: document.querySelector(PAGE.leftSidebar) !== null,
    right: document.querySelector(PAGE.rightSidebar) !== null,
    waiting: partials.filter((el) => el.childElementCount === 0).map(describePartial),
    paints: [...paints],
    marks: marks(),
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
