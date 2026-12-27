import { OURS, photocopy, swapPicture } from "./copy.ts";
import { PAGE } from "./map.ts";
import { everyElement, find, findAll, ownText } from "./parts.ts";
import type { Planted, PlantedComment } from "./planted.ts";

/** The parts of a post we know how to fill. Anything else might show the original, so it goes. */
const KNOWN_SLOTS = [
  ...["full-post-link", "credit-bar", "title", "text-body"],
  ...["repost-button", "ssr-share-button"],
];
/** Badges that say something about the person whose post or comment was copied. */
const BADGES = [
  "shreddit-comment-author-modifier-icon",
  "shreddit-comment-badges",
  "author-flair-event-handler",
  "shreddit-distinguished-post-tags",
  "shreddit-status-icons",
]
  .map((tag) => `ol-${tag}`)
  .join();
const PERSON =
  "[noun=user_profile], [noun=comment_author], [noun=comment_author_avatar], [noun=community]";
const NUMBER = `ol-${PAGE.score}`;

/** Fills a photocopy of a post. Returns the parts it couldn't find; if there are any, don't use it. */
export function fillPost(copy: HTMLElement, planted: Planted, where: "feed" | "page"): string[] {
  for (const child of [...copy.children]) {
    if (!KNOWN_SLOTS.includes(child.getAttribute("slot") ?? "")) child.remove();
  }
  const title = find(copy, PAGE.title);
  const credit = find(copy, PAGE.credit);
  const body = find(copy, PAGE.body);
  const votes = votesOf(copy);
  const missing = [
    ...(title ? [] : ["title"]),
    ...(credit ? [] : ["author line"]),
    ...(body || where === "feed" ? [] : ["body"]),
    ...(votes ? [] : ["votes"]),
  ];
  if (!title || !credit || !votes || missing.length > 0) return missing;

  const { community } = planted;
  const swaps: [string | null, string][] = [
    [copy.getAttribute("post-title"), planted.title],
    [copy.getAttribute("author"), planted.author],
  ];
  if (community) {
    swaps.push([copy.getAttribute("subreddit-prefixed-name"), community]);
    swaps.push([copy.getAttribute("subreddit-name"), community.replace("r/", "")]);
  }
  // First, so that it can't touch our own words.
  swapWords(copy, swaps);
  title.textContent = planted.title;
  if (body) fillBody(body, planted.body);
  hidePeople(copy, planted.author, community !== undefined);
  copy.setAttribute(OURS, planted.id);
  copy.setAttribute("score", String(planted.score));
  copy.setAttribute("comment-count", String(planted.comments.length));
  showMineOn(copy, undefined, 0);
  return [];
}

/** A comment of ours, drawn like this one of the site's. Nothing if a part is missing. */
export function drawComment(like: Element, comment: PlantedComment): HTMLElement | undefined {
  const copy = photocopy(like);
  for (const reply of findAll(copy, `ol-${PAGE.comment}`).slice(1)) reply.remove();
  for (const more of findAll(copy, `[data-more-replies-link], ${BADGES}`)) more.remove();
  const body = find(copy, PAGE.commentBody);
  if (!body || !votesOf(copy)) return undefined;
  swapWords(copy, [[copy.getAttribute("author"), comment.author]]);
  fillBody(body, comment.body);
  hidePeople(copy, comment.author, false);
  const time = find(copy, `ol-${PAGE.time}`);
  if (time && comment.when) {
    const words = find(time, "time") ?? time;
    words.textContent = comment.when;
    // These hold the full date of the comment it was drawn like.
    for (const name of ["datetime", "title", "ts"]) {
      for (const el of [time, words]) el.removeAttribute(name);
    }
  }
  copy.setAttribute(OURS, comment.id);
  copy.setAttribute("score", String(comment.score));
  showMineOn(copy, undefined, 0);
  return copy;
}

/** The posts in a feed, ours included, in order. Adverts sit outside these. */
export const feedItems = (feed: Element): Element[] =>
  [...feed.children].filter(
    (el) => el.matches(PAGE.feedItem) && el.querySelector(`${PAGE.post}, [${OURS}]`),
  );

/** Adds a made-up post to a feed, drawn like one of the posts already there. Once only. */
export function placeInFeed(
  feed: Element,
  planted: Planted,
  place: number,
): "done" | "no room yet" {
  if (feed.querySelector(`[${OURS}="${planted.id}"]`)) return "done";
  const posts = feedItems(feed);
  const before = posts[place - 2];
  if (!before) return "no room yet";
  const item = drawFeedItem(feed, planted);
  if (!item) return "no room yet";
  const line = before.nextElementSibling?.matches("hr") ? before.nextElementSibling : undefined;
  (line ?? before).after(item, ...(line ? [line.cloneNode()] : []));
  return "done";
}

/** Draws a made-up post like one of the site's own in this feed. */
export function drawFeedItem(feed: Element, planted: Planted): Element | undefined {
  const posts = unvotedFirst(feedItems(feed).filter((item) => item.querySelector(PAGE.post)));
  // Better to copy a post that shows its body, so ours can too.
  for (const where of ["page", "feed"] as const) {
    for (const post of posts) {
      const item = photocopy(post);
      // A changed post has our version of it beside the original.
      for (const ours of item.querySelectorAll(`[${OURS}]`)) ours.remove();
      const card = find(item, `ol-${PAGE.post}`);
      if (!card || fillPost(card, planted, where).length > 0) continue;
      // It has no page of its own to open.
      for (const link of findAll(item, "a")) unlink(link);
      return item;
    }
  }
  return undefined;
}

const isVotedOn = (el: Element) =>
  find(el, `:is(${PAGE.upvote}, ${PAGE.downvote})[aria-pressed=true]`) !== undefined;
/** The site colors in the vote buttons of what someone has voted on, and a copy would keep that. */
export const unvotedFirst = (els: Element[]): Element[] => [
  ...els.filter((el) => !isVotedOn(el)),
  ...els.filter(isVotedOn),
];

type Votes = { up: HTMLElement; down: HTMLElement; score: HTMLElement };
function votesOf(copy: Element): Votes | undefined {
  const up = find(copy, PAGE.upvote);
  const control = up?.closest(`ol-${PAGE.votes}`);
  const down = control && find(control, PAGE.downvote);
  const score = control && find(control, NUMBER);
  return up && down && score ? { up, down, score } : undefined;
}

/** Shows this person's own vote on a copy, and counts their comments. */
export function showMineOn(copy: Element, vote: string | undefined, myComments: number): void {
  const votes = votesOf(copy);
  if (!votes) return;
  const change = vote === "up" ? 1 : vote === "down" ? -1 : 0;
  setNumber(votes.score, Number(copy.getAttribute("score")) + change);
  press(votes.up, vote === "up", "#d93a00");
  press(votes.down, vote === "down", "#6a5cff");
  const comments = find(copy, "[name=comments-action-button]");
  const count = comments && find(comments, NUMBER);
  if (count) setNumber(count, Number(copy.getAttribute("comment-count")) + myComments);
}

function press(button: HTMLElement, pressed: boolean, color: string): void {
  button.setAttribute("aria-pressed", String(pressed));
  button.style.color = pressed ? color : "";
  // The site draws each arrow twice, as an outline and filled in, and shows one of them.
  for (const icon of findAll(button, "svg[icon-name]")) {
    const isFilled = icon.getAttribute("icon-name")?.endsWith("-fill") ?? false;
    const holder = icon.parentElement;
    if (holder) holder.style.display = isFilled === pressed ? "inline-flex" : "none";
  }
}

function setNumber(el: HTMLElement, value: number): void {
  el.setAttribute("number", String(value));
  el.textContent = value < 1000 ? String(value) : `${(value / 1000).toFixed(1)}K`;
}

/** Puts our paragraphs where the original's were, each looking like the first of them. */
function fillBody(body: HTMLElement, text: string): void {
  const first = find(body, "p");
  const like = first ?? document.createElement("p");
  const paragraphs = text.split("\n\n").map((words) => {
    const paragraph = like.cloneNode() as HTMLElement;
    paragraph.textContent = words;
    return paragraph;
  });
  (first?.parentElement ?? body).replaceChildren(...paragraphs);
}

/** Replaces the original's words wherever they are, in text and in attributes. */
function swapWords(copy: Element, swaps: [string | null, string][]): void {
  const swap = (text: string) => {
    // The end of a post's address is made from its title. The site finds the post without it.
    let result = text.replace(/(\/comments\/\w+\/)[^/?#\s]+\/?/, "$1");
    for (const [from, to] of swaps) if (from) result = replaceWhole(result, from, to);
    return result;
  };
  for (const el of everyElement(copy)) {
    for (const attribute of el.attributes) {
      const swapped = swap(attribute.value);
      if (swapped !== attribute.value) attribute.value = swapped;
    }
    for (const text of ownText(el)) {
      const swapped = swap(text.data);
      if (swapped !== text.data) text.data = swapped;
    }
  }
}

/** Only whole words, since a username can be part of another word. */
function replaceWhole(text: string, from: string, to: string): string {
  const literal = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`(?<![\\w-])${literal}(?![\\w-])`, "g"), () => to);
}

/** Takes away the picture and profile link of whoever was copied. */
function hidePeople(copy: Element, name: string, communityToo: boolean): void {
  for (const badge of findAll(copy, BADGES)) badge.remove();
  for (const person of findAll(copy, PERSON)) {
    if (person.matches("[noun=community]") && !communityToo) continue;
    for (const link of findAll(person, "a")) unlink(link);
    for (const picture of findAll(person, "img")) {
      const plain = document.createElement("span");
      plain.className = picture.className;
      plain.style.cssText = picture.style.cssText;
      if (plain.style.display === "inline") plain.style.display = "inline-block";
      Object.assign(plain.style, { borderRadius: "50%", background: hue(name) });
      swapPicture(picture, plain);
    }
  }
}

/** A made-up name might be a real person's, so its link goes nowhere. */
function unlink(link: HTMLElement): void {
  link.removeAttribute("href");
  link.style.cursor = "pointer";
}

function hue(name: string): string {
  const sum = [...name].reduce((total, letter) => total + letter.charCodeAt(0), 0);
  return `hsl(${(sum * 37) % 360} 45% 60%)`;
}
