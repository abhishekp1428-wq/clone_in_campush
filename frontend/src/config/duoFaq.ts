// The three Duo answers, shared by the landing FAQ and the Help page so they never disagree.
// Plain data: no React, nothing app-only (the landing imports this).
export const DUO_FAQ: readonly { q: string; a: string }[] = [
  {
    q: "Can anyone else see what we do in a Duo?",
    a: "No. Everything in a Duo, from the conversation to every game and answer, stays between the two of you. None of it shows anywhere else on Campus Crush.",
  },
  {
    q: "Do the games keep score?",
    a: "Only for one game at a time. A game remembers how often you've played it and how the last one went. There's no win record, no streak and no ranking.",
  },
  {
    q: "What's After dark?",
    a: "A shelf of flirtier games, off by default. It only appears once both of you switch it on in Duo settings, and either of you can switch it off. While it's off for either of you, its games and answers are hidden from both.",
  },
];
