/** A request as the browser shows it to us. It holds people's words, so it's never saved. */
export type SeenRequest = {
  method: string;
  url: string;
  type: string;
  /** The browser uses -1 for a request that no tab made, such as one from a service worker. */
  tabId: number;
  body: { kind: "none" | "form" | "json" | "unreadable"; value?: unknown };
};

/** How a request is built, with nothing anyone wrote and no names. Safe to save. */
export type RequestReport = {
  method: string;
  host: string;
  path: string;
  queryFields: string[];
  type: string;
  fromTab: boolean;
  bodyKind: SeenRequest["body"]["kind"];
  bodyFields: string[];
  operation?: string;
};

/** What Chrome gives us for a request's contents. */
type BrowserBody = {
  raw?: { bytes?: ArrayBuffer; file?: string }[];
  formData?: Record<string, unknown[]>;
  error?: string;
};

const OPERATION_FIELDS = ["operation", "operationName"];

export function describeRequest(r: SeenRequest): RequestReport {
  const url = new URL(r.url);
  const operation = operationOf(r);
  return {
    method: r.method,
    host: url.host,
    path: describePath(url.pathname),
    queryFields: fieldNames(Object.fromEntries(url.searchParams)),
    type: r.type,
    fromTab: r.tabId >= 0,
    bodyKind: r.body.kind,
    // A form gives every field a list of values, so only the outer names mean anything.
    bodyFields: fieldNames(
      r.body.kind === "form" ? firstValues(r.body.value as object) : r.body.value,
    ),
    ...(operation === undefined ? {} : { operation }),
  };
}

/** The name a request gives for what it does, such as `UpdatePostVoteState`. */
export function operationOf(r: SeenRequest): string | undefined {
  const query = Object.fromEntries(new URL(r.url).searchParams);
  return operationIn(r.body.value) ?? operationIn(query);
}

/** Words in a path after which the next part is a name, an ID, or a title. */
const NAMED_AFTER = new Set(["r", "u", "user", "m", "comments", "comment"]);

/** Lone words we've seen in Reddit's addresses that aren't anyone's name. */
const KNOWN_WORDS = new Set(
  (
    "svc shreddit graphql events perfMetrics partial l p token reports policy search submit submitted " +
    "hot new top rising best controversial related feeds api media gallery " +
    [...NAMED_AFTER].join(" ")
  ).split(" "),
);

/**
 * A path with every name, ID, and title replaced by `{id}`. When unsure, it replaces. Reddit puts
 * community names in the middle of addresses, so a lone word is kept only if it's a known one. Words
 * joined by hyphens are kept, since a community's name can't have a hyphen.
 */
export function describePath(path: string): string {
  const parts = path.split("/");
  return parts
    .map((part, i) => {
      if (part === "") return part;
      if (NAMED_AFTER.has(parts[i - 1] ?? "")) return "{id}";
      // comments/<post>/<title>, though some links go straight to comments/<post>/comment/<id>.
      if (parts[i - 2] === "comments" && part !== "comment") return "{id}";
      const joined = part.length <= 40 && /^[a-z]+(-[a-z]+)+$/.test(part);
      return joined || KNOWN_WORDS.has(part) || /^v\d$/.test(part) ? part : "{id}";
    })
    .join("/");
}

export function readBody(body: BrowserBody | null | undefined): SeenRequest["body"] {
  if (!body) return { kind: "none" };
  if (body.formData) return { kind: "form", value: body.formData };
  const pieces = body.raw?.map((piece) => piece.bytes);
  if (body.error || !pieces || pieces.some((bytes) => bytes === undefined)) {
    return { kind: "unreadable" };
  }
  const decoder = new TextDecoder();
  const text =
    pieces.map((bytes) => decoder.decode(bytes, { stream: true })).join("") + decoder.decode();
  return text === "" ? { kind: "none" } : parseText(text);
}

/** Reads a request's contents from text: as JSON, or as a form. */
export function parseText(text: string): SeenRequest["body"] {
  try {
    return { kind: "json", value: JSON.parse(text) };
  } catch {
    if (!/^[\w.[\]%-]+=\S*$/.test(text)) return { kind: "unreadable" };
    const form = new URLSearchParams(text);
    const names = [...new Set(form.keys())];
    return { kind: "form", value: Object.fromEntries(names.map((n) => [n, form.getAll(n)])) };
  }
}

function firstValues(form: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(form).map(([name, value]) => [name, Array.isArray(value) ? value[0] : value]),
  );
}

/** The names of the fields that hold values, such as `variables.id`. Never the values. */
function fieldNames(value: unknown): string[] {
  const names = new Set<string>();
  const visit = (v: unknown, path: string) => {
    const inside: [string, unknown][] = Array.isArray(v)
      ? v.map((item) => [`${path}[]`, item])
      : v !== null && typeof v === "object"
        ? Object.entries(v).map(([k, item]) => [
            path ? `${path}.${safeName(k)}` : safeName(k),
            item,
          ])
        : [];
    if (inside.length === 0 && path) names.add(path);
    for (const [name, item] of inside) visit(item, name);
  };
  visit(value, "");
  return [...names].sort();
}

/** Some data is filed under an ID or a username, so a field's name can be private too. */
function safeName(name: string): string {
  const looksLikeCode = /^[a-z_$][a-z0-9_$]{0,39}$/i.test(name);
  const looksLikeAnId = /^t\d_/i.test(name) || /\d$/.test(name);
  return looksLikeCode && !looksLikeAnId ? name : "{id}";
}

function operationIn(value: unknown): string | undefined {
  if (value === null || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    const found = value.map(operationIn).filter((name) => name !== undefined);
    return found.length > 0 ? found.join("+") : undefined;
  }
  for (const field of OPERATION_FIELDS) {
    const given = (value as Record<string, unknown>)[field];
    const name = Array.isArray(given) ? given[0] : given;
    if (typeof name === "string") return /^[a-z]\w{0,79}$/i.test(name) ? name : "{other}";
  }
  return undefined;
}
