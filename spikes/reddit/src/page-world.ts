import { type GuardSettings, guardPage } from "./guard.ts";
import { PAGE_SENT, SETTINGS_ARRIVED } from "./state.ts";

// Runs in the page's own world, before any of the page's code. It can't ask the extension for
// anything from here, so study.ts asks and passes the answer on.
guardPage(
  window,
  new Promise<GuardSettings>((resolve) => {
    document.addEventListener(
      SETTINGS_ARRIVED,
      (event) => resolve(JSON.parse((event as CustomEvent<string>).detail)),
      { once: true },
    );
  }),
  (sent) => document.dispatchEvent(new CustomEvent(PAGE_SENT, { detail: JSON.stringify(sent) })),
);
