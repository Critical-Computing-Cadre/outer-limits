import type { ReadRule } from "./decide.ts";

// Where things are on modern Reddit, from reports made on 2026-12-26 in Chrome, with one account.
// Reddit changes, and may show other people something else. The README says what we learned.

/** Selectors. Each part of a post is inside the post, though some are inside its shadow root. */
export const PAGE = {
  post: "shreddit-post",
  title: '[slot="title"]',
  credit: '[slot="credit-bar"]',
  body: '[slot="text-body"]',
  // The same vote control is used for posts and comments. Its score is a `faceplate-number`.
  votes: "shreddit-vote-animations",
  upvote: "button[upvote]",
  downvote: "button[downvote]",
  score: "faceplate-number",
  commentTree: "shreddit-comment-tree",
  comment: "shreddit-comment",
  commentBody: '[slot="comment"]',
  composer: "shreddit-composer",
  back: "pdp-back-button",
  // The sidebar's list of posts this person has opened. It gives their titles.
  recent: "recent-posts",
  // Tells screen readers the title of the page someone has just gone to.
  announcer: "screen-reader-alert-outlet",
  time: "faceplate-timeago",
  // A piece of the page that's fetched later. Both sidebars come this way.
  partial: "faceplate-partial",
  leftSidebar: "reddit-sidebar-nav",
  rightSidebar: "aside shreddit-subreddit-header",
  feed: "shreddit-feed",
  // In a feed, each post sits in one of these, with an `hr` after it. Ads are `shreddit-ad-post`.
  feedItem: "article",
} as const;

/** Attributes that also hold a post's words or numbers, so changing the text isn't enough. */
export const POST_ATTRIBUTES = [
  "post-title",
  "author",
  "score",
  "comment-count",
  "permalink",
  "content-href",
] as const;

const GRAPHQL = "/svc/shreddit/graphql";

/** Requests that send what someone did or wrote. All are POSTs to www.reddit.com. */
export const WRITES = [
  { what: "vote on a post", path: GRAPHQL, operation: "UpdatePostVoteState" },
  {
    what: "a comment's words, while typing",
    path: GRAPHQL,
    operation: "EvaluateCommentAutomationsByPostId",
  },
  { what: "post a comment", path: "/svc/shreddit/{id}/create-comment" },
  { what: "delete a comment", path: GRAPHQL, operation: "DeleteComment" },
  { what: "tracking, which can hold a new comment's words", path: "/svc/shreddit/events" },
] as const;

/**
 * The site's log of what people do. The first one after a page loads says the page was opened, and
 * Reddit only shows its sidebars once that's been answered. Later ones can hold a comment's words.
 */
export const ACTIVITY: ReadRule = { method: "POST", path: /^\/svc\/shreddit\/events$/ };

/** Every GET we saw only read something, and a post and its comments came by GET. */
export const READS: ReadRule[] = [
  { method: "GET", path: /./ },
  { method: "HEAD", path: /./ },
];
