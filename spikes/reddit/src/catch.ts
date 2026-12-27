import { BOX } from "./box.ts";
import { OURS } from "./copy.ts";
import { placeOf } from "./decide.ts";
import { PAGE } from "./map.ts";

export type Action = {
  kind:
    | "vote"
    | "comment"
    | "reply"
    | "share"
    | "save"
    | "report"
    | "award"
    | "profile"
    | "open"
    | "back"
    | "other";
  target: string;
  value?: string;
};

// A link without an address is one of ours that goes nowhere.
const CONTROL = "button, [role=button], [role=menuitem], [type=submit], a:not([href])";
/** Controls that send nothing by themselves: they open a menu, a reply box, or the post. */
const HARMLESS =
  "[aria-haspopup], [name=comments-action-button], [noun=reply_comment] button, [type=reset]";
const PRESSES = ["pointerdown", "mousedown", "pointerup", "mouseup", "touchstart", "touchend"];
const KEYS = ["keydown", "keypress", "keyup"];
/** Everything else that could tell the site's code what's being written in our comment box. */
const TYPING = [
  ...["beforeinput", "input", "change", "paste", "copy", "cut", "focusin", "focusout", "focus"],
  ...["compositionstart", "compositionupdate", "compositionend", "selectionchange", "reset"],
];

/**
 * The first barrier. Catches a click or key press on a changed post's controls before the site sees
 * it. It has to be called before any of the page's own code runs. Returns a function that stops it.
 *
 * It also keeps typing in our own comment box from the site. It can't do that for the site's box,
 * which needs those events to show the words at all.
 */
export function catchActions(
  win: Window,
  changedIds: () => string[],
  onAction: (action: Action) => void,
): () => void {
  const handle = (event: Event) => {
    if (changedIds().length === 0) return;
    const path = event.composedPath().filter((el): el is Element => el instanceof Element);
    // Only stops others from hearing about it. The browser still does what it does with a key press.
    const box = inside(path, BOX);
    if (box) event.stopImmediatePropagation();
    const key = KEYS.includes(event.type) ? (event as KeyboardEvent) : undefined;
    const submitsByKey =
      key?.type === "keydown" &&
      key.key === "Enter" &&
      (key.ctrlKey || key.metaKey) &&
      (box ?? inside(path, PAGE.composer));
    const control = path.find((el) => el.matches(CONTROL));
    if (!submitsByKey && (!control || (key && key.key !== "Enter" && key.key !== " "))) return;
    const action = describe(path, control, win.location.pathname, changedIds());
    if (!action) return;

    event.stopImmediatePropagation();
    // A real button turns Enter and Space into a click, which is caught when it comes.
    const pressed =
      event.type === "keydown" && (submitsByKey || !(control instanceof HTMLButtonElement));
    if (event.type === "click" || event.type === "submit" || pressed) event.preventDefault();
    if (event.type === "click" || pressed) onAction(action);
  };

  const types = [...PRESSES, ...KEYS, ...TYPING, "click", "dblclick", "submit"];
  for (const type of types) win.addEventListener(type, handle, { capture: true });
  return () => {
    for (const type of types) win.removeEventListener(type, handle, { capture: true });
  };
}

const inside = (path: Element[], selector: string) => path.find((el) => el.matches(selector));

/** What pressing this control would do to a changed post, or nothing if it's not our business. */
function describe(
  path: Element[],
  control: Element | undefined,
  pathname: string,
  changedIds: string[],
): Action | undefined {
  const ours = path.find((el) => /^t\d_/.test(el.getAttribute(OURS) ?? ""));
  if (ours) return describeOurs(path, control, ours.getAttribute(OURS) ?? "");
  const ourBox = inside(path, BOX);
  if (ourBox) {
    if (control && !control.matches("[type=submit]")) return undefined;
    const value = ourBox.shadowRoot?.querySelector("textarea")?.value ?? "";
    return { kind: "comment", target: ourBox.getAttribute("post-id") ?? "", value };
  }
  const post = path.find((el) => el.matches(PAGE.post) && changedIds.includes(el.id));
  const place = placeOf(pathname, changedIds);
  const thread = inside(path, `${PAGE.commentTree}, ${PAGE.composer}`);
  if (!post && !(place.page === "post" && thread)) return undefined;
  if (control?.matches(HARMLESS) || inside(path, PAGE.back)) return undefined;

  const comment = inside(path, PAGE.comment)?.getAttribute("thingid");
  const page = changedIds.find((id) => pathname.includes(`/${id.replace(/^t\d_/, "")}`));
  const target = comment ?? post?.id ?? page ?? "";
  const box = inside(path, PAGE.composer);
  if (box) {
    if (control && !control.matches("[type=submit]")) return undefined;
    const words = box.querySelector("[contenteditable], textarea");
    const value = words instanceof HTMLTextAreaElement ? words.value : (words?.textContent ?? "");
    return { kind: "comment", target, value };
  }
  return vote(control, target) ?? { kind: kindOf(path), target };
}

/** On something we drew, nothing works by itself, so every press is caught. */
function describeOurs(path: Element[], control: Element | undefined, target: string): Action {
  if (inside(path, `ol-${PAGE.back}`)) return { kind: "back", target };
  if (inside(path, "[noun=user_profile], [noun^=comment_author], [noun=community]")) {
    return { kind: "profile", target };
  }
  const kind = control?.matches("a") ? "open" : kindOf(path);
  return vote(control, target) ?? { kind, target };
}

function vote(control: Element | undefined, target: string): Action | undefined {
  if (control?.matches(PAGE.upvote)) return { kind: "vote", target, value: "up" };
  if (control?.matches(PAGE.downvote)) return { kind: "vote", target, value: "down" };
  return undefined;
}

const SHARE = ["shreddit-post-share-button", "shreddit-comment-share-button"]
  .flatMap((tag) => [tag, `ol-${tag}`])
  .join();

function kindOf(path: Element[]): Action["kind"] {
  if (inside(path, `${SHARE}, [slot=ssr-share-button]`)) return "share";
  const noun = inside(path, "[noun]")?.getAttribute("noun");
  return (
    (["save", "report", "award", "reply"] as const).find((k) => noun?.startsWith(k)) ?? "other"
  );
}
