/** How part of a page is built, with nothing anyone wrote and no names. Safe to save. */
export type PageReport = {
  tag: string;
  /** Names only, except for the few in CODE_ATTRIBUTES and the kind of an ID. */
  attributes: string[];
  slot?: string;
  shadow: "none" | "open" | "closed";
  /** How many characters of text sit directly inside. */
  textLength: number;
  /** How many like siblings this one stands for. */
  repeats: number;
  children: PageReport[];
};

/** Attributes whose values are written by the site's developers, not by the people using it. */
const CODE_ATTRIBUTES = new Set([
  "action",
  "bundlename",
  "data-testid",
  "icon-name",
  "noun",
  "role",
  "source",
  "type",
  "view-context",
  "view-type",
]);
/** `name` is a developer's word on these, but could be a person's on anything else. */
const NAMED_BY_CODE = new Set(["slot", "button", "input", "select", "textarea"]);
const NOT_SHOWN = new Set(["script", "style", "noscript", "template", "link", "meta"]);

const isCodeName = (value: string) => /^[a-z][a-z_-]{0,39}$/.test(value);

export function describePage(
  root: Element,
  shadowOf: (el: Element) => ShadowRoot | null,
): PageReport {
  const tag = root.localName;
  const shadowRoot = root.shadowRoot ?? shadowOf(root);
  const inside = (parent: ParentNode) =>
    // A drawing's shapes say nothing useful, and there are a lot of them.
    tag === "svg"
      ? []
      : fold(
          [...parent.children]
            .filter((child) => !NOT_SHOWN.has(child.localName))
            .map((child) => describePage(child, shadowOf)),
        );

  const children = inside(root);
  if (shadowRoot) {
    children.unshift({
      tag: "#shadow",
      attributes: [],
      shadow: "none",
      textLength: ownTextLength(shadowRoot),
      repeats: 1,
      children: inside(shadowRoot),
    });
  }
  const slot = root.getAttribute("slot");
  return {
    tag,
    attributes: describeAttributes(root),
    ...(slot ? { slot: isCodeName(slot) ? slot : "{id}" } : {}),
    shadow: root.shadowRoot ? "open" : shadowRoot ? "closed" : "none",
    textLength: ownTextLength(root),
    repeats: 1,
    children,
  };
}

function ownTextLength(node: Node): number {
  return [...node.childNodes]
    .filter((child) => child.nodeType === 3)
    .reduce((sum, child) => sum + (child.textContent ?? "").trim().length, 0);
}

function describeAttributes(el: Element): string[] {
  const described = [...el.attributes]
    .filter(({ name }) => name !== "slot")
    .map(({ name, value }) => {
      const kindOfId = /^(t\d)_[a-z0-9]+$/i.exec(value)?.[1];
      if (kindOfId) return `${name}=${kindOfId}_{id}`;
      const fromCode =
        CODE_ATTRIBUTES.has(name) || (name === "name" && NAMED_BY_CODE.has(el.localName));
      return fromCode && isCodeName(value) ? `${name}=${value}` : name;
    });
  return [...new Set(described)].sort();
}

/** Describes like siblings once, so a feed of 25 posts is one entry that repeats 25 times. */
function fold(reports: PageReport[]): PageReport[] {
  const folded = new Map<string, PageReport>();
  for (const report of reports) {
    const key = likeness(report);
    const first = folded.get(key);
    const repeats = (first?.repeats ?? 0) + report.repeats;
    folded.set(key, first ? { ...merge(first, report), repeats } : report);
  }
  return [...folded.values()];
}

/**
 * Two siblings with the same likeness are described as one. The site's own elements and list items
 * match on what they are, since one post has a picture and the next has none. Plain elements, such
 * as a div, have to be built the same all the way down.
 */
function likeness(report: PageReport): string {
  const codes = report.attributes.filter((a) => a.includes("=") && !a.endsWith("{id}"));
  const whatItIs = [report.tag, report.slot ?? "", ...codes].join(" ");
  if (report.tag.includes("-") || report.tag === "article" || report.tag === "li") return whatItIs;
  return `${whatItIs} [${report.attributes.join(" ")}] (${report.children.map(likeness).join(", ")})`;
}

function merge(a: PageReport, b: PageReport): PageReport {
  const children = new Map(a.children.map((child) => [likeness(child), child]));
  for (const child of b.children) {
    const key = likeness(child);
    const match = children.get(key);
    children.set(key, match ? merge(match, child) : child);
  }
  return {
    ...a,
    attributes: [...new Set([...a.attributes, ...b.attributes])].sort(),
    shadow: a.shadow === "none" ? b.shadow : a.shadow,
    textLength: Math.max(a.textLength, b.textLength),
    repeats: Math.max(a.repeats, b.repeats),
    children: [...children.values()],
  };
}
