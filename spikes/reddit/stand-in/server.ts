import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { build } from "esbuild";
import { readBody, type SeenRequest } from "../src/requests.ts";
import { POSTS } from "./posts.ts";
import { feedItems, pageHtml, postPage } from "./render.ts";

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
      writes.push(await received(request, url));
      response.setHeader("content-type", "application/json").end("{}");
      return;
    }
    if (url.pathname === "/page.js") {
      response.setHeader("content-type", "text/javascript").end(script);
      return;
    }
    response.setHeader("content-type", "text/html; charset=utf-8");
    const post = POSTS.find(
      (p) => p.id.slice(3) === url.pathname.split("/comments/")[1]?.split("/")[0],
    );
    if (post) {
      response.end(pageHtml(postPage(post)));
      return;
    }
    const start = POSTS.findIndex((p) => p.id === url.searchParams.get("after")) + 1;
    const items = feedItems(POSTS.slice(start, start + PER_PAGE), start + PER_PAGE < POSTS.length);
    response.end(
      url.pathname.startsWith("/svc/")
        ? items
        : pageHtml(`<shreddit-feed>${items}</shreddit-feed>`),
    );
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
