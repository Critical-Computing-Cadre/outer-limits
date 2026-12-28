import { emptyResponse, finishEmpty, forgetAnswer } from "./answer.ts";
import { decide, isActivity, placeOf } from "./decide.ts";
import { READS } from "./map.ts";
import { describeRequest, parseText, type SeenRequest } from "./requests.ts";

export type GuardSettings = { on: boolean; changedIds: string[] };
type Body = SeenRequest["body"];

/** Something the page sent, or tried to, and what came of it. Holds nobody's words or names. */
export type Sent = { at: number; line: string };

/**
 * Half of the second barrier: stands in front of the three ways a page's code sends something. It
 * runs in the page itself, so it can look inside a request, which Chrome doesn't let an extension do
 * while there's still time to block it. It can't see what's sent from a frame or a worker.
 *
 * Until the settings arrive it holds everything that isn't a read, rather than letting it go. The
 * page's first activity log may go, as long as nobody has pressed or typed anything.
 */
export function guardPage(
  win: Window & typeof globalThis,
  arriving: Promise<GuardSettings>,
  note: (sent: Sent) => void,
): void {
  let settings: GuardSettings | undefined;
  const ready = arriving.then((arrived) => {
    settings = arrived;
  });
  let firstLog = true;
  for (const name of ["pointerdown", "keydown"]) {
    const touched = (event: Event) => {
      if (event.isTrusted) firstLog = false;
    };
    win.addEventListener(name, touched, true);
  }
  const fullUrl = (url: string) => new URL(url, win.location.href).href;
  const allowed = (method: string, url: string, body: Body): boolean => {
    if (!settings) return false;
    if (!settings.on) return true;
    const place = { ...placeOf(win.location.pathname, settings.changedIds), firstLog };
    const seen = { method, url: fullUrl(url), type: "page", tabId: 0, body };
    const isAllowed = decide(seen, place, READS) === "let through";
    if (isActivity(seen)) firstLog = false;
    return isAllowed;
  };
  /** Starts a line in the timeline. Call what it returns once it's known what came of it. */
  const noting = (method: string, url: string, body: Body, how: string) => {
    const at = win.performance.now();
    const seen = { method, url: fullUrl(url), type: how, tabId: 0, body };
    const { host, path, operation } = describeRequest(seen);
    const where = host === win.location.host ? path : `${host}${path}`;
    const what = [method, where, ...(operation ? [operation] : [])].join(" ");
    return (outcome: string) => note({ at, line: `${what} by ${how}, ${outcome}` });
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
    const url = input instanceof win.Request ? input.url : String(input);
    const cameTo = noting(method.toUpperCase(), url, body, "fetch");
    await ready;
    if (!allowed(method.toUpperCase(), url, body)) {
      cameTo("stopped");
      // An error might put a message on the page, or make it try again.
      return emptyResponse(win, fullUrl(url));
    }
    const response = await realFetch.call(win, input, init);
    const words = response.clone().text();
    const type = response.headers.get("content-type");
    words.then((text) => cameTo(describeAnswer(response.status, type, text))).catch(() => {});
    return response;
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
    forgetAnswer(this);
    opened.set(this, { method: method.toUpperCase(), url: String(url), wait: waits });
    return realOpen.call(this, method, url, waits, ...login);
  };
  const realSend = xhr.send;
  xhr.send = function guardedSend(this: XMLHttpRequest, data) {
    const request = opened.get(this);
    if (!request || onlyReads(request.method)) return realSend.call(this, data);
    const finish = (body: Body) => {
      const cameTo = noting(request.method, request.url, body, "xhr");
      if (allowed(request.method, request.url, body)) {
        const answered = () => {
          const words = this.responseType === "" || this.responseType === "text";
          const type = this.getResponseHeader("content-type");
          cameTo(describeAnswer(this.status, type, words ? this.responseText : ""));
        };
        this.addEventListener("loadend", answered, { once: true });
        return realSend.call(this, data);
      }
      cameTo("stopped");
      const end = () => finishEmpty(win, this, fullUrl(request.url));
      // Never before `send` is over, since the page may only start listening after it.
      if (request.wait) win.setTimeout(end);
      else end();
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
    const finish = (body: Body) => {
      const isAllowed = allowed("POST", String(url), body);
      noting("POST", String(url), body, "beacon")(isAllowed ? "sent" : "stopped");
      return isAllowed ? realBeacon.call(this, url, data) : true;
    };
    const now = bodyNow(data);
    if (settings && now) return finish(now);
    // If the page is closing, one that's held is lost. Better lost than sent.
    ready.then(async () => finish(now ?? (await bodyLater(data as Blob))));
    return true;
  };
}

/** How a real answer is built, so that ours can be made more like it. Only names from its JSON. */
function describeAnswer(status: number, type: string | null, text: string): string {
  const answer = `${status} ${type?.split(";")[0] ?? "of no type"}, ${text.length} characters`;
  const { kind, value } = parseText(text);
  if (kind !== "json" || value === null || typeof value !== "object") return answer;
  const names = Object.keys(value).filter((name) => /^[a-z]\w{0,30}$/i.test(name));
  return names.length > 0 ? `${answer}: ${names.slice(0, 10).join(", ")}` : answer;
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
