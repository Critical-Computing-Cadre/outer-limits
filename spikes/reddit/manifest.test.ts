import { expect, test } from "vitest";
import { manifestFor } from "./manifest.ts";

test("can reach Reddit and nothing else, and can't block or change a request", () => {
  const manifest = manifestFor({ forTests: false });
  expect(manifest.host_permissions).toEqual(["*://*.reddit.com/*"]);
  expect(manifest.content_scripts?.[0]?.matches).toEqual(["*://*.reddit.com/*"]);
  expect(manifest.permissions).toEqual(["storage", "webRequest"]);
});

test("the build for tests can also open this computer's own pages", () => {
  const manifest = manifestFor({ forTests: true });
  expect(manifest.host_permissions).toEqual(["*://*.reddit.com/*", "http://127.0.0.1/*"]);
});
