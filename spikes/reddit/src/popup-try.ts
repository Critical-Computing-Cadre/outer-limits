import type { Action } from "./catch.ts";
import { REPOTTING } from "./planted.ts";
import type { RequestReport } from "./requests.ts";
import { type Line, type Results, results } from "./results.ts";
import type { Seen } from "./seen.ts";
import {
  clearResults,
  NOTHING_CHANGED,
  type OpenPost,
  readKept,
  readSettings,
  type Settings,
  type Visit,
} from "./state.ts";

// The popup's first part: change a post, and see how the checks are going.

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const HALVES = {
  "only-change": { change: true, second: false, activity: false },
  "only-block": { change: false, second: true, activity: false },
  "all-but-activity": { change: true, second: true, activity: true },
  both: { change: true, second: true, activity: false },
};
const LABELS: Record<Line["state"], string> = {
  pass: "Passed",
  fail: "Failed",
  "not yet": "Not yet",
  look: "Compare",
};

async function read(): Promise<Results> {
  const [visits, actions, leaks, seen] = await Promise.all([
    readKept<Visit>("visit"),
    readKept<Action>("action"),
    readKept<RequestReport>("leak"),
    readKept<Seen[]>("seen"),
  ]);
  return { visits, actions, leaks, seen: seen[0] ?? [] };
}

export async function drawTry(problem?: string): Promise<void> {
  const { change, second, activity, changedIds } = await readSettings();
  const isOn = changedIds.length > 0;
  const all = await read();
  get("changed").textContent =
    problem ??
    (!isOn
      ? "Nothing is changed. Open the post you want to change, then press the button."
      : !change
        ? "Only blocking. The original shows. Just look, and don't press anything on it."
        : !second
          ? "Only changing. Less is blocked. Just look, and don't press anything on it."
          : activity
            ? "The site's activity log can get out. Just look, and don't press anything on it."
            : "One post is changed. Reload any other Reddit page that was already open.");
  get("stop").hidden = !isOn;
  for (const id of Object.keys(HALVES)) get<HTMLButtonElement>(id).disabled = !isOn;
  get("results").replaceChildren(
    ...results(all).map(({ state, what, detail }) => {
      const line = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = LABELS[state];
      label.dataset.state = state;
      line.append(label, ` ${what}: ${detail}`);
      return line;
    }),
  );
  get("seen").replaceChildren(
    ...all.seen.map(({ title, ms, planted }) => {
      const line = document.createElement("li");
      line.textContent = `${title} (${(ms / 1000).toFixed(1)} s${planted ? ", ours" : ""})`;
      return line;
    }),
  );
}

async function openTab(): Promise<number | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

async function use(settings: Settings, tab: number | undefined): Promise<void> {
  await chrome.storage.local.set(settings);
  if (tab !== undefined) await chrome.tabs.reload(tab);
  await drawTry();
}

get("change").addEventListener("click", async () => {
  const tab = await openTab();
  const ask = async (id: number): Promise<OpenPost | null> =>
    chrome.tabs.sendMessage(id, "which post");
  const post = tab === undefined ? null : await ask(tab).catch(() => null);
  if (!post) {
    await drawTry(
      "Open the post you want to change first, on its own page. Then press this again.",
    );
    return;
  }
  const changedIds = [post.id, REPOTTING.id];
  await use({ ...NOTHING_CHANGED, changedIds, originalTitle: post.title, change: true }, tab);
});

for (const [id, half] of Object.entries(HALVES)) {
  get(id).addEventListener("click", async () => {
    await use({ ...(await readSettings()), ...half }, await openTab());
  });
}

get("stop").addEventListener("click", async () => use(NOTHING_CHANGED, await openTab()));

get("clear").addEventListener("click", async () => {
  await clearResults();
  await drawTry();
});

get("save-results").addEventListener("click", async () => {
  const { visits, actions, leaks, seen } = await read();
  // Nobody's words and no IDs, so this can be shared. The titles stay in the popup.
  const kinds = { t3: "post", t1: "comment" } as Record<string, string>;
  const file = {
    browser: /(Chrome|Firefox)\/\d+/.exec(navigator.userAgent)?.[0] ?? "unknown",
    results: results({ visits, actions, leaks, seen }),
    visits: visits.map(({ id: _, ...visit }) => visit),
    actions: actions.map(({ kind, target, value }) => ({
      kind,
      on: kinds[target.slice(0, 2)],
      // Which arrow. Anything else here would be the words of a comment.
      ...(kind === "vote" && { value }),
    })),
    leaks,
    seen: seen.map(({ place, planted, ms }) => ({ place, planted, ms })),
  };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)]));
  link.download = "try-results.json";
  link.click();
});
