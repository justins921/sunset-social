// Sunset Social Golf League — pure match-scoring engine.
//
// No database, no React: given a paper card (hole-by-hole gross scores), the
// nine played and the handicaps going into the night, this figures every
// point so the secretary never does points math in the clubhouse.
//
// League facts this encodes (rules in src/data/rules.ts; practice confirmed
// by Justin Sobojinski, Secretary/Treasurer, Dec 10, 2026):
//  - A plays A, B plays B, C plays C, D plays D.
//  - NET match play: the FULL handicap difference is given as strokes on the
//    hardest holes of the nine played.
//  - The league alternates front / back nines.
//  - A sub plays his OWN handicap.
//  - Rule 8 (10 points): 1 per hole won, 1/2 per tied hole, 1 for winning
//    the most holes, 1/2 for a tied match.
//  - Rule 9 / 9b: on a forfeit the present player gets 6 points and can earn
//    beyond 6 against a bogey course (par+1 every hole, gross). An absent
//    player's team gets 3.5 and the absent player 0 individual — BUT if the
//    present golfer wins more than 6, the absent team gets only the remainder
//    to 10. So a plain 6-point night totals 9.5 team points, not 10; every
//    other completed match totals exactly 10.
//  - Rule 5d (rain): points earned before the rainout stand, uncompleted
//    holes are halved.
//  - Rule 3: a player who does not complete the match forfeits the unplayed
//    holes to his opponent.
//  - Rule 7: every stroke counts, so hole scores of 10-11+ are real.
//
// Westhaven Golf Club (Oshkosh, WI) card provenance: par and stroke index
// below agree across three independent web scorecards checked Dec 10, 2026
// (hitthepin.com, parthecourse.com, 18Birdies). They have NOT yet been
// checked against a physical card from the pro shop — do that once before
// the 2027 season and fix this table if the card disagrees.

export type Nine = "front" | "back";
export type HoleScore = number | null;

export type CourseHole = { hole: number; par: number; strokeIndex: number };

export const COURSE: Record<Nine, CourseHole[]> = {
  front: [
    { hole: 1, par: 4, strokeIndex: 3 },
    { hole: 2, par: 4, strokeIndex: 13 },
    { hole: 3, par: 4, strokeIndex: 9 },
    { hole: 4, par: 4, strokeIndex: 11 },
    { hole: 5, par: 3, strokeIndex: 17 },
    { hole: 6, par: 4, strokeIndex: 7 },
    { hole: 7, par: 5, strokeIndex: 1 },
    { hole: 8, par: 3, strokeIndex: 15 },
    { hole: 9, par: 4, strokeIndex: 5 },
  ],
  back: [
    { hole: 10, par: 5, strokeIndex: 2 },
    { hole: 11, par: 3, strokeIndex: 16 },
    { hole: 12, par: 4, strokeIndex: 10 },
    { hole: 13, par: 4, strokeIndex: 12 },
    { hole: 14, par: 3, strokeIndex: 18 },
    { hole: 15, par: 4, strokeIndex: 14 },
    { hole: 16, par: 4, strokeIndex: 8 },
    { hole: 17, par: 4, strokeIndex: 6 },
    { hole: 18, par: 4, strokeIndex: 4 },
  ],
};

/** Holes of a nine, hardest first (by stroke index within that nine). */
export function hardestFirst(nine: Nine): CourseHole[] {
  return [...COURSE[nine]].sort((a, b) => a.strokeIndex - b.strokeIndex);
}

/**
 * Handicap strokes received on each hole of the nine, in hole order.
 * Strokes land hardest-first and wrap: a difference over 9 puts a second
 * stroke on the hardest holes, over 18 a third, and so on.
 */
export function strokesPerHole(nine: Nine, strokes: number): number[] {
  const holes = COURSE[nine];
  const out = holes.map(() => 0);
  const order = hardestFirst(nine);
  const n = Math.max(0, Math.floor(strokes));
  for (let i = 0; i < n; i++) {
    const hole = order[i % 9];
    out[holes.findIndex((h) => h.hole === hole.hole)]++;
  }
  return out;
}

/** Rule 10 handicap from recent 9-hole gross scores (most recent first). */
export function handicapFromScores(scores: number[]): number | null {
  const recent = scores.filter((s) => s > 0).slice(0, 4).map((s) => Math.min(s, 70));
  if (!recent.length) return null;
  const avg = recent.reduce((s, x) => s + x, 0) / recent.length;
  return Math.max(0, Math.round(avg - 35));
}

export type MatchKind =
  | "normal"
  | "rainout"
  | "incomplete-a" // A did not finish: unplayed holes to B (Rule 3)
  | "incomplete-b"
  | "absent-a"
  | "absent-b"
  | "forfeit-a"
  | "forfeit-b";

export type MatchInput = {
  nine: Nine;
  kind: MatchKind;
  holesA: HoleScore[]; // 9 gross scores, null = not played / not entered
  holesB: HoleScore[];
  handicapA: number;
  handicapB: number;
};

export type HoleResult = {
  hole: number;
  par: number;
  strokesA: number; // handicap strokes A receives here
  strokesB: number;
  grossA: HoleScore;
  grossB: HoleScore;
  netA: HoleScore;
  netB: HoleScore;
  /** 'a' | 'b' | 'halved' | null (not yet figureable) */
  winner: "a" | "b" | "halved" | null;
  note?: "rain-halved" | "forfeited" | "bogey-course";
};

export type MatchResult = {
  holes: HoleResult[];
  holesWonA: number;
  holesWonB: number;
  /** Individual points (what standings' player series gets). */
  pointsA: number;
  pointsB: number;
  /** Team points. Differ from individual only under Rule 9b. */
  teamPointsA: number;
  teamPointsB: number;
  /** 9-hole gross total, or null when fewer than 9 holes were played.
   *  Partial totals are deliberately NOT reported as strokes: a 5-hole
   *  rainout total stored as a 9-hole score would wreck Rule 10 handicaps. */
  strokesA: number | null;
  strokesB: number | null;
  holesPlayedA: number;
  holesPlayedB: number;
  strokesGiven: number; // signed: +n = B receives n, -n = A receives n
  complete: boolean;
  warnings: string[];
};

const pad9 = (h: HoleScore[]): HoleScore[] =>
  Array.from({ length: 9 }, (_, i) => (h[i] == null ? null : h[i]));

function total9(h: HoleScore[]): number | null {
  return h.every((x) => x != null) ? h.reduce((s: number, x) => s + (x ?? 0), 0) : null;
}

function scoreWarnings(label: string, holes: HoleScore[], nine: Nine): string[] {
  const w: string[] = [];
  holes.forEach((s, i) => {
    if (s == null) return;
    const hole = COURSE[nine][i].hole;
    if (s <= 1) w.push(`${label}: ${s} on hole ${hole} — ace, or a typo?`);
    else if (s >= 12) w.push(`${label}: ${s} on hole ${hole} — Rule 7 counts them all, but check the card.`);
  });
  return w;
}

/** Rule 8 points from hole winners. Unfigureable holes score nothing yet. */
function pointsFromHoles(holes: HoleResult[]): {
  pointsA: number; pointsB: number; wonA: number; wonB: number;
} {
  let pointsA = 0, pointsB = 0, wonA = 0, wonB = 0;
  for (const h of holes) {
    if (h.winner === "a") { pointsA += 1; wonA++; }
    else if (h.winner === "b") { pointsB += 1; wonB++; }
    else if (h.winner === "halved") { pointsA += 0.5; pointsB += 0.5; }
  }
  // The match point only lands once every hole has a result.
  if (holes.every((h) => h.winner != null)) {
    if (wonA > wonB) pointsA += 1;
    else if (wonB > wonA) pointsB += 1;
    else { pointsA += 0.5; pointsB += 0.5; }
  }
  return { pointsA, pointsB, wonA, wonB };
}

/**
 * Rule 9 bogey course: the present player, gross, against par+1 each hole.
 * Returns his Rule 8 points for the night, floored at the 6 a forfeit awards.
 * With no card at all he simply gets the 6.
 */
function bogeyCoursePoints(nine: Nine, holes: HoleScore[]): { points: number; holes: HoleResult[] } {
  const results: HoleResult[] = COURSE[nine].map((c, i) => {
    const gross = holes[i];
    const bogey = c.par + 1;
    return {
      hole: c.hole, par: c.par, strokesA: 0, strokesB: 0,
      grossA: gross, grossB: null, netA: gross, netB: bogey,
      winner: gross == null ? null : gross < bogey ? "a" : gross > bogey ? "b" : "halved",
      note: "bogey-course" as const,
    };
  });
  if (!holes.every((h) => h != null)) return { points: 6, holes: results };
  return { points: Math.max(6, pointsFromHoles(results).pointsA), holes: results };
}

export function scoreMatch(input: MatchInput): MatchResult {
  const { nine, kind } = input;
  const holesA = pad9(input.holesA);
  const holesB = pad9(input.holesB);
  const diff = input.handicapB - input.handicapA; // + = B receives
  const recvA = strokesPerHole(nine, Math.max(0, -diff));
  const recvB = strokesPerHole(nine, Math.max(0, diff));
  const warnings = [
    ...scoreWarnings("First player", holesA, nine),
    ...scoreWarnings("Second player", holesB, nine),
  ];
  const base = {
    strokesA: total9(holesA), strokesB: total9(holesB),
    holesPlayedA: holesA.filter((h) => h != null).length,
    holesPlayedB: holesB.filter((h) => h != null).length,
    strokesGiven: diff, warnings,
  };

  // --- Rule 9: one side absent / forfeited --------------------------------
  if (kind === "absent-a" || kind === "absent-b" || kind === "forfeit-a" || kind === "forfeit-b") {
    const missingA = kind.endsWith("-a");
    const present = bogeyCoursePoints(nine, missingA ? holesB : holesA);
    // 9b: absent team 3.5, unless the present golfer beat 6 — then only the
    // remainder to 10. (The old team-table form always added 3.5; that was
    // the bug this replaces.)
    const missingTeam = present.points > 6 ? 10 - present.points : 3.5;
    const holes = present.holes.map((h, i) => missingA
      ? { ...h, grossA: null, grossB: holesB[i], netA: h.netB, netB: holesB[i],
          winner: h.winner === "a" ? ("b" as const) : h.winner === "b" ? ("a" as const) : h.winner }
      : h);
    return {
      ...base, holes,
      holesWonA: holes.filter((h) => h.winner === "a").length,
      holesWonB: holes.filter((h) => h.winner === "b").length,
      pointsA: missingA ? 0 : present.points,
      pointsB: missingA ? present.points : 0,
      teamPointsA: missingA ? missingTeam : present.points,
      teamPointsB: missingA ? present.points : missingTeam,
      strokesA: missingA ? null : base.strokesA,
      strokesB: missingA ? base.strokesB : null,
      complete: true,
    };
  }

  // --- Played matches: normal, rainout, incomplete ------------------------
  const holes: HoleResult[] = COURSE[nine].map((c, i) => {
    const grossA = holesA[i], grossB = holesB[i];
    const netA = grossA == null ? null : grossA - recvA[i];
    const netB = grossB == null ? null : grossB - recvB[i];
    let winner: HoleResult["winner"] = null;
    let note: HoleResult["note"];
    if (netA != null && netB != null) {
      winner = netA < netB ? "a" : netB < netA ? "b" : "halved";
    } else if (kind === "rainout") {
      winner = "halved"; note = "rain-halved"; // Rule 5d
    } else if (kind === "incomplete-a" && grossA == null) {
      winner = "b"; note = "forfeited"; // Rule 3
    } else if (kind === "incomplete-b" && grossB == null) {
      winner = "a"; note = "forfeited";
    }
    return { hole: c.hole, par: c.par, strokesA: recvA[i], strokesB: recvB[i],
             grossA, grossB, netA, netB, winner, note };
  });
  const p = pointsFromHoles(holes);
  return {
    ...base, holes, holesWonA: p.wonA, holesWonB: p.wonB,
    pointsA: p.pointsA, pointsB: p.pointsB,
    teamPointsA: p.pointsA, teamPointsB: p.pointsB,
    complete: holes.every((h) => h.winner != null),
  };
}

/** Parse a schedule matchup string like "10 v 1" or "4 v 7 (Rain Makeup)". */
export function parseMatchup(s: string): { teamA: number; teamB: number; note: string | null } | null {
  const m = s.match(/^\s*(\d+)\s*v(?:s\.?)?\s*(\d+)\s*(?:\(([^)]*)\))?\s*$/i);
  if (!m) return null;
  return { teamA: Number(m[1]), teamB: Number(m[2]), note: m[3]?.trim() || null };
}

export const SLOTS = ["A", "B", "C", "D"] as const;
