import { expect, test } from "vitest";
import { manifestFor } from "./manifest.ts";

test("can reach Reddit and nothing else", () => {
  const manifest = manifestFor({ forTests: false });
  expect(manifest.host_permissions).toEqual(["*://*.reddit.com/*"]);
  for (const script of manifest.content_scripts ?? []) {
    expect(script.matches).toEqual(["*://*.reddit.com/*"]);
  }
  expect(manifest.permissions).toEqual([
    // Blocks requests, only to sites the extension can already reach.
    "declarativeNetRequestWithHostAccess",
    "storage",
    "webRequest",
  ]);
});

test("the barriers go up before any of the page's own code runs", () => {
  const early = manifestFor({ forTests: false }).content_scripts?.filter(
    (script) => script.run_at === "document_start",
  );
  expect(early?.map((script) => script.js)).toEqual([["page-world.js"], ["barriers.js"]]);
});

test("the build for tests can also open this computer's own pages", () => {
  const manifest = manifestFor({ forTests: true });
  expect(manifest.host_permissions).toEqual(["*://*.reddit.com/*", "http://127.0.0.1/*"]);
});
