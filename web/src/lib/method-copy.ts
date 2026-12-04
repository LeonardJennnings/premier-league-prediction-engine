/** Method page sections. The public page and the desk preview use the same words. */

export const METHOD_SECTIONS: { id: string; title: string; paragraphs: string[] }[] = [
  {
    id: "s1",
    title: "What you are looking at",
    paragraphs: [
      "Weekend probabilities for Premier League matches: home, draw, and away. The book sits beside the model when a line exists. The numbers were stored before kickoff.",
    ],
  },
  {
    id: "s2",
    title: "Data",
    paragraphs: [
      "Historical results and closing odds come from football-data.co.uk. Upcoming fixtures come from football-data.org. When that file has no Premier League rows, the book column stays empty.",
    ],
  },
  {
    id: "s3",
    title: "Goals model",
    paragraphs: [
      "A goals model produces a scoreline grid. Home, draw, and away are the sums of that table.",
      "The stored score is the cell with the largest probability. The result is the largest of home, draw, and away. They can name different outcomes. The line under the result is the best score of that result.",
      "Both teams to score, and over and under 2.5, are other sums of the same table.",
      "Matchday 11, published on 17 Nov 2026, keeps the probabilities from that day. It has no predicted score, because none was stored then.",
    ],
  },
  {
    id: "s4",
    title: "Walk-forward",
    paragraphs: [
      "Training uses only what was knowable before each week. The next week is scored cold. A row is written once. The ledger is in git. The browser does not fit the model.",
    ],
  },
  {
    id: "s5",
    title: "Calibration",
    paragraphs: [
      "When the page says about 40%, that outcome should happen about that often over many matches.",
      "Rows taken from the score table use home, draw, and away from that table. A separate calibration is not applied to those rows.",
    ],
  },
  {
    id: "s6",
    title: "Model and the book",
    paragraphs: [
      "De-vig means the bookmaker margin is removed, so home, draw, and away sum to 100% and sit on the same scale as the model.",
      "An opening price is labelled Opening, including the over and under line. It stays out of every closing average.",
    ],
  },
  {
    id: "s7",
    title: "What we do not claim",
    paragraphs: [
      "The pages record probabilities. They do not ask anyone to act.",
      "Publishing does not wait for the model to finish ahead of the closing book.",
    ],
  },
];
