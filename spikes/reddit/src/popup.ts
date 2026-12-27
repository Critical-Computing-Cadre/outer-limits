import { drawTry } from "./popup-try.ts";
import type { LookedAt, Step } from "./state.ts";
import { readRequests, readState, STEPS, startOver } from "./state.ts";

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const step = get<HTMLSelectElement>("step");
const start = get<HTMLButtonElement>("start");
const look = get<HTMLButtonElement>("look");
const save = get<HTMLButtonElement>("save");
const status = get("status");
const shown = get<HTMLTextAreaElement>("report");

for (const [value, label] of Object.entries(STEPS)) step.add(new Option(label, value));

/** Draws what's stored. The popup closes whenever the page is clicked, so nothing lives here. */
async function draw(problem?: string): Promise<void> {
  const state = await readState();
  const requests = await readRequests();
  step.value = state.step;
  step.disabled = state.recording;
  start.disabled = state.recording;
  save.disabled = state.recording || !state.page;
  status.textContent =
    problem ??
    (state.recording
      ? "Recording. Do the step on the page, then come back and press Stop and look."
      : state.page
        ? requests.length > 0
          ? `Ready to save: this page, and ${requests.length} requests. Read it below first.`
          : "Ready to save, but no requests were recorded. If the step says to reload the page, start again and reload it while recording."
        : "Press Start recording, or Stop and look for the page alone.");
  await chrome.action.setBadgeText({ text: state.recording ? "REC" : "" });
  shown.hidden = !state.page;
  shown.value = state.page ? await report() : "";
}

async function report(): Promise<string> {
  const { step, page } = await readState();
  const madeWith = {
    browser: /(Chrome|Firefox)\/\d+/.exec(navigator.userAgent)?.[0] ?? "unknown",
    extension: chrome.runtime.getManifest().version,
  };
  return JSON.stringify({ step, madeWith, page, requests: await readRequests() }, null, 1);
}

start.addEventListener("click", async () => {
  await startOver(step.value as Step, true);
  await draw();
});

look.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    if (tab?.id === undefined) throw new Error("no tab");
    const page: LookedAt = await chrome.tabs.sendMessage(tab.id, "look");
    if (!(await readState()).recording) await startOver(step.value as Step, false);
    await chrome.storage.session.set({ recording: false, page });
    await draw();
  } catch {
    // Still recording, if it was. Nothing is lost by trying again.
    await draw("Couldn't look at this page. Is it Reddit? If so, reload it and try again.");
  }
});

save.addEventListener("click", async () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([await report()], { type: "application/json" }));
  link.download = `look-${(await readState()).step}.json`;
  link.click();
  status.textContent = `Saved as ${link.download}, in your downloads.`;
});

await draw();
await drawTry();
