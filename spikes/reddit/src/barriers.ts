import { catchActions } from "./catch.ts";
import type { GuardSettings } from "./guard.ts";
import { SETTINGS_ARRIVED, type Settings } from "./state.ts";

let settings: Settings | undefined;

/** Tells the background script which page this is. By the time it answers, its rules are up. */
async function arrive(): Promise<void> {
  settings = await chrome.runtime.sendMessage({ type: "arrived", path: location.pathname });
}

async function start(): Promise<void> {
  catchActions(
    window,
    () => (settings?.first ? settings.changedIds : []),
    (action) => chrome.runtime.sendMessage({ type: "acted", action }),
  );
  await arrive();
  if (!settings) return;
  const detail: GuardSettings = { on: settings.second, changedIds: settings.changedIds };
  const arrived = new CustomEvent(SETTINGS_ARRIVED, { detail: JSON.stringify(detail) });
  document.dispatchEvent(arrived);
  // Reddit goes from page to page without a reload, and the browser brings old pages back whole.
  navigation.addEventListener("currententrychange", arrive);
  window.addEventListener("pageshow", (event) => event.persisted && arrive());
}

start();
