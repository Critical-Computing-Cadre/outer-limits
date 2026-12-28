/** What the page hears about a request we stopped: that it worked, and that there's nothing to say. */
const WORDS = "{}";
const TYPE = "application/json";

export function emptyResponse(win: typeof globalThis, url: string): Response {
  const response = new win.Response(WORDS, { headers: { "content-type": TYPE } });
  // A response made by hand has no address, and a real one always does.
  Object.defineProperty(response, "url", { value: url });
  return response;
}

const FAKED = ["readyState", "status", "statusText", "responseURL", "responseText", "response"];

/**
 * Ends a request that was never sent the way a real one ends. Some code only listens for the last
 * change of state, so without this it would wait for ever.
 */
export function finishEmpty(win: typeof globalThis, request: XMLHttpRequest, url: string): void {
  const values: unknown[] = [4, 200, "OK", url, WORDS, emptyBody(win, request.responseType)];
  for (const [i, name] of FAKED.entries()) {
    Object.defineProperty(request, name, { value: values[i], configurable: true });
  }
  const type = (name: string) => (name.toLowerCase() === "content-type" ? TYPE : null);
  Object.defineProperty(request, "getResponseHeader", { value: type, configurable: true });
  const all = () => `content-type: ${TYPE}\r\n`;
  Object.defineProperty(request, "getAllResponseHeaders", { value: all, configurable: true });
  request.dispatchEvent(new win.Event("readystatechange"));
  for (const name of ["load", "loadend"]) {
    request.dispatchEvent(
      new win.ProgressEvent(name, { loaded: WORDS.length, total: WORDS.length }),
    );
  }
}

/** The same object can be used for another request, which may be a real one. */
export function forgetAnswer(request: XMLHttpRequest): void {
  for (const name of [...FAKED, "getResponseHeader", "getAllResponseHeaders"]) {
    Reflect.deleteProperty(request, name);
  }
}

function emptyBody(win: typeof globalThis, type: XMLHttpRequestResponseType): unknown {
  if (type === "json") return {};
  if (type === "blob") return new win.Blob([WORDS], { type: TYPE });
  if (type === "arraybuffer") return new win.TextEncoder().encode(WORDS).buffer;
  return type === "document" ? null : WORDS;
}
