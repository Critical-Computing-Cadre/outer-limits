import { placeOf } from "./decide.ts";
import { PAGE } from "./map.ts";

export type Action = {
  kind: "vote" | "comment" | "share" | "save" | "report" | "award" | "other";
  target: string;
  value?: string;
};

const CONTROL = "button, [role=button], [role=menuitem], [type=submit]";
/** Controls that send nothing by themselves: they open a menu, a reply box, or the post. */
const HARMLESS =
  "[aria-haspopup], [name=comments-action-button], [noun=reply_comment] button, [type=reset]";
const PRESSES = ["pointerdown", "mousedown", "pointerup", "mouseup", "touchstart", "touchend"];
const KEYS = ["keydown", "keypress", "keyup"];

/**
 * The first barrier. Catches a click or key press on a changed post's controls before the site sees
 * it. It has to be called before any of the page's own code runs. Returns a function that stops it.
 *
 * It doesn't catch typing. The site's comment box needs those events to show the words at all, so
 * until we put a box of our own there, the second barrier is what keeps the words in.
 */
export function catchActions(
  win: Window,
  changedIds: () => string[],
  onAction: (action: Action) => void,
): () => void {
  const handle = (event: Event) => {
    const path = event.composedPath().filter((el): el is Element => el instanceof Element);
    const key = KEYS.includes(event.type) ? (event as KeyboardEvent) : undefined;
    const submitsByKey =
      key?.key === "Enter" && (key.ctrlKey || key.metaKey) && inside(path, PAGE.composer);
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

  const types = [...PRESSES, ...KEYS, "click", "dblclick", "submit"];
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
  const post = path.find((el) => el.matches(PAGE.post) && changedIds.includes(el.id));
  const place = placeOf(pathname, changedIds);
  const thread = inside(path, `${PAGE.commentTree}, ${PAGE.composer}`);
  if (!post && !(place.page === "post" && thread)) return undefined;
  if (control?.matches(HARMLESS)) return undefined;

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
  if (control?.matches(PAGE.upvote)) return { kind: "vote", target, value: "up" };
  if (control?.matches(PAGE.downvote)) return { kind: "vote", target, value: "down" };
  if (
    inside(
      path,
      "shreddit-post-share-button, shreddit-comment-share-button, [slot=ssr-share-button]",
    )
  ) {
    return { kind: "share", target };
  }
  const noun = inside(path, "[noun]")?.getAttribute("noun");
  const known = (["save", "report", "award"] as const).find((kind) => noun?.startsWith(kind));
  return { kind: known ?? "other", target };
}
