import { differences, matchLook, sourceOf } from "./copy.ts";
import { everyElement } from "./parts.ts";

// A site goes on building a post after its words are showing: buttons arrive, and styles change. A
// copy made early would stay half-built, so each one follows what it was copied from for a while.

type Drawing = { source: Element; shape: string; again: () => Element | undefined; since: number };
const drawings = new Map<Element, Drawing>();
const known = new WeakSet<Element>();

/** How long nothing has to change before we take it that the site has finished. */
const QUIET_MS = 10_000;

/** Follows a copy that's already on the page. `again` makes a new one from what's there now. */
export function follow(copy: Element, again: () => Element | undefined): void {
  const source = sourceOf(copy);
  if (!source || known.has(copy)) return;
  known.add(copy);
  drawings.set(copy, { source, shape: shapeOf(source), again, since: performance.now() });
  matchLook(copy);
}

/** Brings every copy up to date. Returns whether any of them was drawn again. */
export function catchUp(): boolean {
  let isRedrawn = false;
  for (const [copy, drawing] of [...drawings]) {
    const { source, shape, again, since } = drawing;
    const isDone = document.readyState === "complete" && performance.now() - since > QUIET_MS;
    if (!copy.isConnected || isDone) {
      drawings.delete(copy);
      continue;
    }
    if (source.isConnected && shapeOf(source) === shape) {
      if (matchLook(copy)) drawing.since = performance.now();
      continue;
    }
    const next = again();
    if (!next) continue;
    drawings.delete(copy);
    copy.replaceWith(next);
    follow(next, again);
    isRedrawn = true;
  }
  return isRedrawn;
}

/** What the copies we're following still get wrong, as the names of elements. */
export const wrongCopies = (): string[] => [
  ...new Set([...drawings.keys()].flatMap((copy) => differences(copy))),
];

/** Which elements it's made of. It changes when the site adds a part, or moves one. */
const shapeOf = (source: Element): string =>
  [...everyElement(source)]
    .map((el) => `${el.localName}${el.shadowRoot ? "+" : ""}${el.slot && `=${el.slot}`}`)
    .join();
