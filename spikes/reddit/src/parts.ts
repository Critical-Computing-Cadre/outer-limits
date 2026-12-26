// Finding things in a page whose parts are nested inside open shadow roots.

/** Every element from here down, going into shadow roots. */
export function* everyElement(root: Element | ShadowRoot | Document): Generator<Element> {
  if (root instanceof Element) {
    yield root;
    if (root.shadowRoot) yield* everyElement(root.shadowRoot);
  }
  for (const child of root.children) yield* everyElement(child);
}

export function find(root: Element, selector: string): HTMLElement | undefined {
  for (const el of everyElement(root)) if (el.matches(selector)) return el as HTMLElement;
  return undefined;
}

export const findAll = (root: Element, selector: string): HTMLElement[] =>
  [...everyElement(root)].filter((el): el is HTMLElement => el.matches(selector));

/** The text directly inside an element, without its children's. */
export const ownText = (el: Element): Text[] =>
  [...el.childNodes].filter((node): node is Text => node.nodeType === 3);

export const allText = (root: Element): string =>
  [...everyElement(root)].flatMap((el) => ownText(el).map((text) => text.data)).join("");
