/** The extension's manifest. The build for tests can also open pages served by this computer. */
export function manifestFor({ forTests }: { forTests: boolean }): chrome.runtime.ManifestV3 {
  const sites = ["*://*.reddit.com/*", ...(forTests ? ["http://127.0.0.1/*"] : [])];
  return {
    manifest_version: 3,
    name: `Outer Limits look (throwaway${forTests ? ", for tests" : ""})`,
    version: "0.0.1",
    description: "Describes how Reddit's pages and requests are built. Changes nothing.",
    minimum_chrome_version: "120",
    // Watching requests needs `webRequest`. Blocking them would need a permission not asked for here.
    permissions: ["storage", "webRequest"],
    host_permissions: sites,
    background: { service_worker: "background.js" },
    content_scripts: [{ matches: sites, js: ["content.js"] }],
    action: { default_popup: "popup.html" },
  };
}
