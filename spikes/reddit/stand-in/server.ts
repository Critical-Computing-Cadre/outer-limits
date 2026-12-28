import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import { readBody, type SeenRequest } from "../src/requests.ts";
import { POSTS } from "./posts.ts";
import { feedItems, feedPage, pageEnd, pageStart, postPage, SIDEBARS } from "./render.ts";

const PER_PAGE = 10;

export type StandIn = {
  url: string;
  /** Everything that reached the site and wasn't a plain read, in order. */
  writes: SeenRequest[];
  close(): Promise<void>;
};

/** Starts a small site on this computer that's built, and behaves, like modern Reddit. */
export async function startStandIn(): Promise<StandIn> {
  const page = new URL("page.ts", import.meta.url).pathname;
  const bundle = await build({ entryPoints: [page], bundle: true, write: false, format: "iife" });
  const script = bundle.outputFiles[0]?.text ?? "";
  const writes: SeenRequest[] = [];

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
    if (request.method !== "GET") {
      const write = await received(request, url);
      writes.push(write);
      const isLog = url.pathname === "/svc/shreddit/events";
      response.setHeader("content-type", isLog ? "text/plain" : "application/json");
      response.end(isOpeningLog(write) ? "x".repeat(1735) : "{}");
      return;
    }
    if (url.pathname === "/page.js") {
      // A site's code often arrives after its posts are already showing.
      await delay(200);
      response.setHeader("content-type", "text/javascript").end(script);
      return;
    }
    if (url.pathname.startsWith("/avatar/")) {
      response.setHeader("content-type", "image/svg+xml");
      response.end(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"/>`);
      return;
    }
    response.setHeader("content-type", "text/html; charset=utf-8");
    // Strict, so that anything of ours a page's own rules could stop shows up here first.
    response.setHeader("content-security-policy", "default-src 'self'");
    const post = POSTS.find(
      (p) => p.id.slice(3) === url.pathname.split("/comments/")[1]?.split("/")[0],
    );
    if (post) {
      // `?late=2000` sends the top of the page at once, and the post two seconds later.
      response.write(pageStart(post.title));
      const wait = (name: string) => delay(Number(url.searchParams.get(name) ?? 0));
      await wait("late");
      const rest = pageEnd(postPage(post, { broken: url.searchParams.has("broken") }));
      // `?slow=2000` sends the post, and its comments two seconds later.
      const comments = rest.indexOf("<comment-body-header>");
      response.write(rest.slice(0, comments));
      await wait("slow");
      response.end(rest.slice(comments));
      return;
    }
    const start = POSTS.findIndex((p) => p.id === url.searchParams.get("after")) + 1;
    // `?short` is a feed with a single post in it.
    const perPage = url.searchParams.has("short") ? 1 : PER_PAGE;
    const posts = POSTS.slice(start, start + perPage);
    if (SIDEBARS[url.pathname]) {
      response.end(SIDEBARS[url.pathname]);
    } else if (url.pathname.startsWith("/svc/")) {
      response.end(feedItems(posts, start + PER_PAGE < POSTS.length));
    } else response.end(pageStart("Home") + pageEnd(feedPage(posts, POSTS[1], perPage > 1)));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    writes,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}

/** Whether this is the log a page sends when it has just loaded. */
export const isOpeningLog = (write: SeenRequest): boolean =>
  JSON.stringify(write.body.value ?? "").includes('"action":"load"');

async function received(request: IncomingMessage, url: URL): Promise<SeenRequest> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  const all = Buffer.concat(chunks);
  const type = request.headers["content-type"] ?? "";
  const body = type.startsWith("multipart/form-data")
    ? { formData: Object.fromEntries(await formEntries(all, type)) }
    : { raw: [{ bytes: new Uint8Array(all).buffer }] };
  return {
    method: request.method ?? "",
    url: url.href,
    type: "received",
    tabId: 0,
    body: readBody(body),
  };
}

async function formEntries(body: Buffer, type: string): Promise<[string, unknown[]][]> {
  const headers = { "content-type": type };
  const form = await new Response(new Uint8Array(body), { headers }).formData();
  return [...form.keys()].map((name) => [name, form.getAll(name)]);
}
