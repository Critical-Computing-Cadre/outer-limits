export type FeedPost = { id: string; title: string; place: number; planted: boolean };
/** `firstSeen` is a clock time, and `ms` is how long it was on screen in all. */
export type Seen = FeedPost & { firstSeen: number; ms: number };

/** Keeps the list of what came on screen in a feed, in the order it was first seen. */
export class SeenPosts {
  #posts = new Map<string, Seen>();
  #since = new Map<string, number>();
  #paused: string[] = [];

  show(post: FeedPost, now: number): void {
    if (!this.#posts.has(post.id)) this.#posts.set(post.id, { ...post, firstSeen: now, ms: 0 });
    if (!this.#since.has(post.id)) this.#since.set(post.id, now);
  }

  hide(id: string, now: number): void {
    const since = this.#since.get(id);
    const post = this.#posts.get(id);
    if (since === undefined || !post) return;
    post.ms += now - since;
    this.#since.delete(id);
  }

  /** For when the tab is hidden. What was on screen comes back when it's shown again. */
  pause(now: number): void {
    this.#paused = [...this.#since.keys()];
    for (const id of this.#paused) this.hide(id, now);
  }

  resume(now: number): void {
    for (const id of this.#paused) this.#since.set(id, now);
    this.#paused = [];
  }

  list(now: number): Seen[] {
    return [...this.#posts.values()].map((post) => ({
      ...post,
      ms: post.ms + now - (this.#since.get(post.id) ?? now),
    }));
  }
}

/** Half of a post, or enough of a long one to fill half the screen. */
export function halfVisible(at: { shown: number; height: number; screen: number }): boolean {
  return at.shown > 0 && (at.shown >= at.height / 2 || at.shown >= at.screen / 2);
}
