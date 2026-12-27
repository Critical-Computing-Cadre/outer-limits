import { differences, leftOut, matchLook, OURS, sizeDifferences, sourceOf } from "./copy.ts";
import { everyElement } from "./parts.ts";

// A site goes on building a post after its words are showing: buttons arrive, and styles change. A
// copy made early would stay half-built, so each one follows what it was copied from for a while.

/** What a copy still gets wrong, as the names of elements. */
export type Notes = {
  /** Buttons, links, pictures, and numbers that only show in the original, or only in our copy. */
  different: string[];
  /** Parts of a comment that take up more or less room than the original's. */
  sizes: string[];
  /** Parts of a post that we don't copy. */
  leftOut: string[];
};
export const NO_NOTES: Notes = { different: [], sizes: [], leftOut: [] };

type Drawing = {
  source: Element;
  shape: string;
  again: () => Element | undefined;
  since: number;
  isDone: boolean;
  notes: Notes;
};
const drawings = new Map<Element, Drawing>();
const known = new WeakSet<Element>();

/** How long nothing has to change before we take it that the site has finished. */
const QUIET_MS = 10_000;

/** Follows a copy that's already on the page. `again` makes a new one from what's there now. */
export function follow(copy: Element, again: () => Element | undefined): void {
  const source = sourceOf(copy);
  if (!source || known.has(copy)) return;
  known.add(copy);
  const shape = shapeOf(source);
  const since = performance.now();
  drawings.set(copy, { source, shape, again, since, isDone: false, notes: NO_NOTES });
  matchLook(copy);
}

/** Brings every copy up to date. Returns whether any of them was drawn again. */
export function catchUp(): boolean {
  let isRedrawn = false;
  for (const [copy, drawing] of [...drawings]) {
    const { source, shape, again } = drawing;
    if (!copy.isConnected) drawings.delete(copy);
    if (!copy.isConnected || drawing.isDone) continue;
    if (source.isConnected && shapeOf(source) === shape) {
      if (matchLook(copy)) drawing.since = performance.now();
      drawing.notes = notesOn(copy);
      const quiet = performance.now() - drawing.since;
      drawing.isDone = document.readyState === "complete" && quiet > QUIET_MS;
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

const notesOn = (copy: Element): Notes => ({
  different: differences(copy),
  sizes: copy.getAttribute(OURS)?.startsWith("t1_") ? sizeDifferences(copy) : [],
  leftOut: copy.getAttribute(OURS)?.startsWith("t3_") ? leftOut(copy) : [],
});

/** What was last noted about every copy on the page, each thing once. */
export function allNotes(): Notes {
  const notes = [...drawings.values()].map((drawing) => drawing.notes);
  const all = (key: keyof Notes) => [...new Set(notes.flatMap((note) => note[key]))];
  return { different: all("different"), sizes: all("sizes"), leftOut: all("leftOut") };
}

/** Which elements it's made of. It changes when the site adds a part, or moves one. */
const shapeOf = (source: Element): string =>
  [...everyElement(source)]
    .map((el) => `${el.localName}${el.shadowRoot ? "+" : ""}${el.slot && `=${el.slot}`}`)
    .join();
