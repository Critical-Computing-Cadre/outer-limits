import { describeRequest, readBody } from "./requests.ts";
import { keepRequest, readState } from "./state.ts";

// Watching only. The manifest doesn't ask for the permission that would allow blocking.
chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    keep(details);
    return undefined;
  },
  { urls: chrome.runtime.getManifest().host_permissions ?? [] },
  ["requestBody"],
);

async function keep(details: chrome.webRequest.OnBeforeRequestDetails): Promise<void> {
  if (!(await readState()).recording) return;
  const { method, url, type, tabId } = details;
  const report = describeRequest({ method, url, type, tabId, body: readBody(details.requestBody) });
  await keepRequest(`${details.timeStamp}:${details.requestId}`, report);
}
