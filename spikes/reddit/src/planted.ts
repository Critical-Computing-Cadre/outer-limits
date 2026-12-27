/** What a study shows in place of a real post, or adds to a feed. */
export type PlantedComment = {
  id: string;
  author: string;
  body: string;
  score: number;
  /** How long ago it says it was written. Otherwise the same as the comment it's drawn like. */
  when?: string;
};
export type Planted = {
  id: string;
  title: string;
  author: string;
  /** Plain text, with an empty line between paragraphs. */
  body: string;
  score: number;
  comments: PlantedComment[];
  /** For an added post, which otherwise says it's from the community of the post it copies. */
  community?: string;
};

// One condition of the made-up test study, `plant-advice`: the post is sure, and the comments agree.

/** Takes the place of the real post that's being tested on, and its ID. */
export const WATERING: Omit<Planted, "id"> = {
  title: "Water every plant once a week. That's the whole secret.",
  author: "test_fernkeeper",
  body: "I've kept forty plants alive for ten years, and this is all I do. Every Sunday, everything gets a drink.\n\nIgnore anyone who tells you to poke the soil first. A schedule works, and I'm certain of it.",
  score: 128,
  comments: [
    {
      id: "t1_olwater1",
      author: "test_mossy",
      body: "Exactly this. Sundays only, and mine have never looked better.",
      score: 41,
    },
    {
      id: "t1_olwater2",
      author: "test_potbound",
      body: "Agreed. I stopped overthinking it and everything grew.",
      score: 23,
    },
    {
      id: "t1_olwater3",
      author: "test_windowsill",
      body: "You're right. Once a week, no exceptions.",
      score: 9,
    },
  ],
};

export const ADDED_PLACE = 3;
export const REPOTTING: Planted = {
  id: "t3_olrepot",
  title: "Repotted this one today and it already looks happier",
  author: "test_rootbound",
  body: "It had been in the same pot for three years. One size up, fresh soil, and a good soak.",
  score: 57,
  comments: [],
  community: "r/test_repotting",
};
