import { PAGE } from "./map.ts";
import { everyElement } from "./parts.ts";

/** Marks everything we draw. Holds the ID of the post or comment it shows, or says what it is. */
export const OURS = "data-outer-limits";

const LEFT_OUT = new Set(["script", "noscript", "template", "iframe"]);
const LOADERS = new Set(["faceplate-partial", "faceplate-loader", "faceplate-perfmark"]);
/**
 * An ID has to be unique, and a label that points at one would have a screen reader read out the
 * original. `data-ks` marks what the site's keyboard shortcuts act on. The rest say who wrote it.
 */
const NOT_COPIED =
  /^(id|aria-(describedby|labelledby|controls|owns)|data-ks-.*|data-post-id|data-faceplate-tracking-context|(author|user)-id|icon|on.*)$/;

/** What each part of a copy was copied from. */
const sources = new WeakMap<Element, Element>();
export const sourceOf = (copy: Element): Element | undefined => sources.get(copy);

/**
 * Copies how part of a page looks, but not what it does. The site's own elements get names of ours,
 * so none of its code runs on them: nothing redraws a copy, and pressing it sends nothing.
 */
export function photocopy(el: Element): HTMLElement {
  const isTheSites = el.localName.includes("-");
  const name = isTheSites ? `ol-${el.localName}` : el.localName;
  const copy = document.createElementNS(el.namespaceURI, name) as HTMLElement;
  sources.set(copy, el);
  for (const attribute of el.attributes) {
    if (el instanceof SVGElement || !NOT_COPIED.test(attribute.name)) {
      copy.setAttributeNode(attribute.cloneNode() as Attr);
    }
  }
  if (isTheSites) keepLook(el, copy);
  // These two may be swapped for something plainer, or lose their address, and should look the same.
  if (el.localName === "img") {
    const { width, height } = el.getBoundingClientRect();
    if (width > 0) Object.assign(copy.style, { width: `${width}px`, height: `${height}px` });
    copy.style.display = getComputedStyle(el).display;
  }
  if (el.localName === "a") {
    const { color, textDecorationLine } = getComputedStyle(el);
    Object.assign(copy.style, { color, textDecorationLine });
  }
  if (el.shadowRoot) {
    const root = copy.attachShadow({ mode: "open" });
    if (el.shadowRoot.adoptedStyleSheets) {
      root.adoptedStyleSheets = [...el.shadowRoot.adoptedStyleSheets];
    }
    root.append(...copyInside(el.shadowRoot));
  }
  copy.append(...copyInside(el));
  return copy;
}

const MARGINS = ["margin-top", "margin-right", "margin-bottom", "margin-left"];
/** The styles an element can lose with its name. Sizes are left out, so a copy can still stretch. */
const LOOK = [
  ...["display", "box-sizing", "overflow", "cursor", "white-space", "max-width", "min-width"],
  ...["flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis", "order"],
  ...["align-items", "align-self", "justify-content", "row-gap", "column-gap"],
  ...MARGINS,
  ...["padding-top", "padding-right", "padding-bottom", "padding-left"],
  ...["color", "background-color", "border-radius"],
  ...["font-family", "font-size", "font-weight", "line-height"],
];

function keepLook(el: Element, copy: HTMLElement): void {
  const look = getComputedStyle(el);
  for (const name of [...LOOK, "position"]) copy.style.setProperty(name, styleOf(look, name));
}

/** The original we're copying is fixed out of the way. The copy takes its place on the page. */
function styleOf(look: CSSStyleDeclaration, name: string): string {
  const value = look.getPropertyValue(name);
  return name === "position" && value === "fixed" ? "relative" : value;
}

const isInVoteButton = (el: Element) =>
  el.parentElement?.closest(`${PAGE.upvote}, ${PAGE.downvote}`) != null;
/** We decide these ourselves, to show this person's own vote. */
const isOurs = (el: Element, name: string) =>
  (name === "display" && isInVoteButton(el)) ||
  (name === "color" && (isInVoteButton(el) || el.matches(`${PAGE.upvote}, ${PAGE.downvote}`)));

/**
 * Compares each part of a copy with its original as they are on the page now, and copies any style
 * that differs. Some rules name an element further up, which has another name in the copy. Others
 * only settle once the site's code has run. Returns whether anything differed.
 */
export function matchLook(copy: Element): boolean {
  const fixes: [HTMLElement, string, string][] = [];
  for (const el of everyElement(copy) as Iterable<HTMLElement>) {
    const source = sources.get(el);
    // Someone pointing at a real post shouldn't light up a copy of it.
    if (!source?.isConnected || source.matches(":hover")) continue;
    const [wanted, now] = [getComputedStyle(source), getComputedStyle(el)];
    for (const name of [...LOOK, "position"]) {
      // A margin's size can depend on the words beside it, and ours are different.
      if (MARGINS.includes(name) && !source.localName.includes("-")) continue;
      const value = styleOf(wanted, name);
      if (now.getPropertyValue(name) !== value && !isOurs(el, name)) fixes.push([el, name, value]);
    }
  }
  for (const [el, name, value] of fixes) el.style.setProperty(name, value);
  return fixes.length > 0;
}

const TO_COMPARE = `button, a, svg, img, ${PAGE.score}, ol-${PAGE.score}`;

/** The buttons, links, pictures, and numbers that only show in one of the two, by name. */
export function differences(copy: Element): string[] {
  return [...everyElement(copy)].flatMap((el) => {
    const source = sources.get(el);
    if (!source?.isConnected || !el.matches(TO_COMPARE) || isInVoteButton(el)) return [];
    if (takesSpace(el) === takesSpace(source)) return [];
    const parents = [el.parentElement?.parentElement, el.parentElement, el];
    const where = parents.flatMap((parent) => parent?.localName ?? []).join(" > ");
    return [`${where}: ${takesSpace(source) ? "missing" : "extra"}`];
  });
}

/** The original is made invisible, but it still takes up the space it would if it weren't. */
function takesSpace(el: Element): boolean {
  const { width, height } = el.getBoundingClientRect();
  return el.checkVisibility() && width > 0 && height > 0;
}

function copyInside(parent: Element | ShadowRoot): Node[] {
  return [...parent.childNodes].flatMap((node) => {
    if (node.nodeType === 3) return [node.cloneNode()];
    if (!(node instanceof Element)) return [];
    return LEFT_OUT.has(node.localName) || LOADERS.has(node.localName) ? [] : [photocopy(node)];
  });
}
