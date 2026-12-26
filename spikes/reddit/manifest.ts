/** The extension's manifest. The build for tests can also open pages served by this computer. */
export function manifestFor({ forTests }: { forTests: boolean }): chrome.runtime.ManifestV3 {
  const sites = ["*://*.reddit.com/*", ...(forTests ? ["http://127.0.0.1/*"] : [])];
  return {
    manifest_version: 3,
    name: `Outer Limits test (throwaway${forTests ? ", for tests" : ""})`,
    version: "0.0.1",
    description: "Tries out what a study needs on Reddit's pages, before anything is built on it.",
    minimum_chrome_version: "120",
    // Blocking needs the first of these, and only works on sites the extension can already reach.
    // `webRequest` only lets it watch.
    permissions: ["declarativeNetRequestWithHostAccess", "storage", "webRequest"],
    host_permissions: sites,
    background: { service_worker: "background.js" },
    content_scripts: [
      { matches: sites, js: ["page-world.js"], run_at: "document_start", world: "MAIN" },
      { matches: sites, js: ["barriers.js"], run_at: "document_start" },
      { matches: sites, js: ["content.js"] },
    ],
    action: { default_popup: "popup.html" },
  };
}
