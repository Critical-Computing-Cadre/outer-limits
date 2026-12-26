export type StandInComment = { id: string; author: string; body: string; score: number };
export type StandInPost = {
  id: string;
  title: string;
  author: string;
  body: string;
  score: number;
  comments: StandInComment[];
};

/** The post a study would change, and one it would leave alone. Both are near the top of the feed. */
export const CHANGED = "t3_1chang";
export const ORDINARY = "t3_1plain";

export const POSTS: StandInPost[] = Array.from({ length: 60 }, (_, i) => ({
  id: i === 1 ? CHANGED : i === 2 ? ORDINARY : `t3_1post${i}`,
  title: `Original title ${i}`,
  author: `original_author_${i}`,
  body: `Original words of post ${i}.`,
  score: 10 + i,
  comments: [1, 2, 3].map((n) => ({
    id: `t1_c${i}x${n}`,
    author: `original_commenter_${n}`,
    body: `Original comment ${n} on post ${i}.`,
    score: n,
  })),
}));

export const permalink = (post: StandInPost) =>
  `/r/StandIn/comments/${post.id.slice(3)}/${post.title.toLowerCase().replaceAll(" ", "_")}/`;
