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

/**
 * Copies how part of a page looks, but not what it does. The site's own elements get names of ours,
 * so none of its code runs on them: nothing redraws a copy, and pressing it sends nothing.
 */
export function photocopy(el: Element): HTMLElement {
  const isTheSites = el.localName.includes("-");
  const name = isTheSites ? `ol-${el.localName}` : el.localName;
  const copy = document.createElementNS(el.namespaceURI, name) as HTMLElement;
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

/** The styles an element can lose with its name. Sizes are left out, so a copy can still stretch. */
const LOOK = [
  ...["display", "box-sizing", "overflow", "cursor", "white-space", "max-width", "min-width"],
  ...["flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis", "order"],
  ...["align-items", "align-self", "justify-content", "row-gap", "column-gap"],
  ...["margin-top", "margin-right", "margin-bottom", "margin-left"],
  ...["padding-top", "padding-right", "padding-bottom", "padding-left"],
  ...["color", "background-color", "border-radius"],
  ...["font-family", "font-size", "font-weight", "line-height"],
];

function keepLook(el: Element, copy: HTMLElement): void {
  const look = getComputedStyle(el);
  for (const name of LOOK) copy.style.setProperty(name, look.getPropertyValue(name));
  // The original we're copying is fixed out of the way. The copy takes its place on the page.
  copy.style.position = look.position === "fixed" ? "relative" : look.position;
}

function copyInside(parent: Element | ShadowRoot): Node[] {
  return [...parent.childNodes].flatMap((node) => {
    if (node.nodeType === 3) return [node.cloneNode()];
    if (!(node instanceof Element)) return [];
    return LEFT_OUT.has(node.localName) || LOADERS.has(node.localName) ? [] : [photocopy(node)];
  });
}
