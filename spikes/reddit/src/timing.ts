import { OURS } from "./copy.ts";
import { PAGE } from "./map.ts";
import { everyElement, ownText } from "./parts.ts";

/**
 * Hides posts and feeds before the page can draw one, until we know what's changed and it's in
 * place. Otherwise ours would pop in among the real posts. Returns a function that shows them again.
 */
export function coverPosts(): () => void {
  const style = addStyle(
    `${PAGE.feed}, ${PAGE.feed} *, ${PAGE.post}, ${PAGE.post} ~ :not([${OURS}]), ${PAGE.recent},
    ${PAGE.announcer} {
      visibility: hidden !important;
    }`,
  );
  return () => style.remove();
}

/**
 * Keeps the original out of sight for good, with its comments and everything else after it on its
 * page. A rule can't be late or miss a redraw, since the browser applies it before drawing.
 *
 * It's still laid out, so the site finishes building it and we have something to copy.
 */
export function hideOriginal(id: string): void {
  const post = `${PAGE.post}[id="${id}"]`;
  addStyle(`
    ${post}, ${post} ~ :not([${OURS}]) {
      position: fixed !important; top: 0 !important; left: 0 !important; width: 640px !important;
      opacity: 0 !important; visibility: hidden !important; z-index: -1 !important;
    }
    ${post}, ${post} *, ${post} ~ :not([${OURS}]) * { pointer-events: none !important; }
    /* The sidebar's list of posts you've opened would give the original's title. */
    ${PAGE.recent} { display: none !important; }`);
}

function addStyle(css: string): HTMLStyleElement {
  const style = document.createElement("style");
  style.textContent = css;
  document.documentElement.append(style);
  return style;
}

const canBeSeen = (el: Element) =>
  el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });

/**
 * Checks on every frame whether any of the original can be seen, and, less often, whether its title
 * shows up anywhere else on the page.
 */
export class OriginalWatch {
  #post: string;
  #title: string;

  constructor(
    { id, title }: { id: string; title: string },
    onFrame: () => void,
    onElsewhere: (where: string) => void,
  ) {
    this.#post = `${PAGE.post}[id="${id}"]`;
    this.#title = title;
    const everyFrame = () => {
      if (this.#originalShows()) onFrame();
      requestAnimationFrame(everyFrame);
    };
    requestAnimationFrame(everyFrame);
    setInterval(() => {
      for (const where of this.#elsewhere()) onElsewhere(where);
    }, 500);
  }

  #originalShows(): boolean {
    const words = `:is(${PAGE.title}, ${PAGE.body}, ${PAGE.commentBody})`;
    const parts = document.querySelectorAll(
      `${this.#post} ${words}, ${this.#post} ~ :not([${OURS}]) ${words}`,
    );
    return [...parts].some(canBeSeen);
  }

  /** Says where by the names of elements, so a report holds none of the words. */
  #elsewhere(): string[] {
    if (!this.#title) return [];
    const found: string[] = [];
    for (const el of everyElement(document)) {
      const hasTitle = ownText(el).some((text) => text.data.includes(this.#title));
      if (!hasTitle || el.closest(this.#post) || !canBeSeen(el)) continue;
      const parents = [el.parentElement?.parentElement, el.parentElement, el];
      found.push(parents.flatMap((parent) => parent?.localName ?? []).join(" > "));
    }
    return found;
  }
}
