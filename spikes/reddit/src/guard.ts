import { decide, placeOf } from "./decide.ts";
import { READS } from "./map.ts";
import { parseText, type SeenRequest } from "./requests.ts";

export type GuardSettings = { on: boolean; changedIds: string[] };
type Body = SeenRequest["body"];

/**
 * Half of the second barrier: stands in front of the three ways a page's code sends something. It
 * runs in the page itself, so it can look inside a request, which Chrome doesn't let an extension do
 * while there's still time to block it. It can't see what's sent from a frame or a worker.
 *
 * Until the settings arrive it holds everything that isn't a read, rather than letting it go.
 */
export function guardPage(win: Window & typeof globalThis, arriving: Promise<GuardSettings>): void {
  let settings: GuardSettings | undefined;
  const ready = arriving.then((arrived) => {
    settings = arrived;
  });
  const allowed = (method: string, url: string, body: Body): boolean => {
    if (!settings) return false;
    if (!settings.on) return true;
    const place = placeOf(win.location.pathname, settings.changedIds);
    const seen = {
      method,
      url: new URL(url, win.location.href).href,
      type: "page",
      tabId: 0,
      body,
    };
    return decide(seen, place, READS) === "let through";
  };
  const onlyReads = (method: string) => method === "GET" || method === "HEAD";

  const realFetch = win.fetch;
  win.fetch = async function guardedFetch(input, init) {
    const method = init?.method ?? (input instanceof win.Request ? input.method : "GET");
    if (onlyReads(method.toUpperCase())) return realFetch.call(win, input, init);
    // Only a copy is read. The page's own request goes on untouched, since one we had rebuilt could
    // no longer be read by the leak watcher. A stream can't be copied, so it counts as unreadable.
    const isStream = init?.body instanceof win.ReadableStream;
    const original = input instanceof win.Request ? input.clone() : input;
    const copy = isStream ? undefined : new win.Request(original, init);
    const body: Body = copy ? await bodyOfRequest(copy) : { kind: "unreadable" };
    await ready;
    const url = input instanceof win.Request ? input.url : String(input);
    if (allowed(method.toUpperCase(), url, body)) return realFetch.call(win, input, init);
    // An answer that says nothing. An error might put a message on the page, or make it try again.
    return new win.Response("{}", { headers: { "content-type": "application/json" } });
  };

  const xhr = win.XMLHttpRequest.prototype;
  const opened = new WeakMap<XMLHttpRequest, { method: string; url: string; wait: boolean }>();
  const realOpen = xhr.open;
  xhr.open = function guardedOpen(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    wait?: boolean,
    ...login: [(string | null)?, (string | null)?]
  ) {
    const waits = wait ?? true;
    opened.set(this, { method: method.toUpperCase(), url: String(url), wait: waits });
    return realOpen.call(this, method, url, waits, ...login);
  };
  const realSend = xhr.send;
  xhr.send = function guardedSend(this: XMLHttpRequest, data) {
    const request = opened.get(this);
    if (!request || onlyReads(request.method)) return realSend.call(this, data);
    const finish = (body: Body) => {
      if (allowed(request.method, request.url, body)) return realSend.call(this, data);
      this.dispatchEvent(new win.ProgressEvent("error"));
      this.dispatchEvent(new win.ProgressEvent("loadend"));
    };
    const now = bodyNow(data);
    // A request the page waits for can't be held, so it's judged on what's known already.
    if (!request.wait) return finish(now ?? { kind: "unreadable" });
    if (settings && now) return finish(now);
    ready.then(async () => finish(now ?? (await bodyLater(data as Blob))));
  };

  const navigator = win.Navigator.prototype;
  const realBeacon = navigator.sendBeacon;
  navigator.sendBeacon = function guardedBeacon(this: Navigator, url, data) {
    const finish = (body: Body) =>
      allowed("POST", String(url), body) ? realBeacon.call(this, url, data) : true;
    const now = bodyNow(data);
    if (settings && now) return finish(now);
    // If the page is closing, one that's held is lost. Better lost than sent.
    ready.then(async () => finish(now ?? (await bodyLater(data as Blob))));
    return true;
  };
}

async function bodyOfRequest(request: Request): Promise<Body> {
  try {
    const type = request.headers.get("content-type") ?? "";
    if (type.startsWith("multipart/form-data")) return formBody(await request.formData());
    const text = await request.text();
    return text === "" ? { kind: "none" } : parseText(text);
  } catch {
    return { kind: "unreadable" };
  }
}

/** What can be read at once. A Blob can't. */
function bodyNow(data: unknown): Body | undefined {
  if (data === null || data === undefined) return { kind: "none" };
  if (typeof data === "string") return data === "" ? { kind: "none" } : parseText(data);
  if (data instanceof FormData || data instanceof URLSearchParams) return formBody(data);
  if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
    return parseText(new TextDecoder().decode(data));
  }
  return data instanceof Blob ? undefined : { kind: "unreadable" };
}

const bodyLater = async (data: Blob): Promise<Body> => parseText(await data.text());

function formBody(form: FormData | URLSearchParams): Body {
  const names = [...new Set(form.keys())];
  return { kind: "form", value: Object.fromEntries(names.map((n) => [n, form.getAll(n)])) };
}
