import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COURSE, hardestFirst, strokesPerHole, handicapFromScores, scoreMatch, parseMatchup,
} from "../src/lib/scoring.ts";

const par = (nine) => COURSE[nine].map((h) => h.par);
const plus = (arr, n) => arr.map((x) => x + n);

test("course: both nines par 35, indexes are a permutation of 1-18", () => {
  for (const nine of ["front", "back"])
    assert.equal(COURSE[nine].reduce((s, h) => s + h.par, 0), 35);
  const idx = [...COURSE.front, ...COURSE.back].map((h) => h.strokeIndex).sort((a, b) => a - b);
  assert.deepEqual(idx, Array.from({ length: 18 }, (_, i) => i + 1));
});

test("hardest holes: front 7,1,9,6,3,4,2,8,5 / back 10,18,17,16,12,13,15,11,14", () => {
  assert.deepEqual(hardestFirst("front").map((h) => h.hole), [7, 1, 9, 6, 3, 4, 2, 8, 5]);
  assert.deepEqual(hardestFirst("back").map((h) => h.hole), [10, 18, 17, 16, 12, 13, 15, 11, 14]);
});

test("stroke allocation lands hardest-first within the nine", () => {
  // 3 strokes on the front: holes 7, 1, 9
  assert.deepEqual(strokesPerHole("front", 3), [1, 0, 0, 0, 0, 0, 1, 0, 1]);
  // 2 on the back: holes 10 and 18
  assert.deepEqual(strokesPerHole("back", 2), [1, 0, 0, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(strokesPerHole("front", 0), Array(9).fill(0));
});

test("stroke allocation wraps past 9 (second stroke on hardest)", () => {
  const s = strokesPerHole("front", 11);
  assert.equal(s.reduce((a, b) => a + b, 0), 11);
  assert.equal(s[6], 2); // hole 7, hardest
  assert.equal(s[0], 2); // hole 1, second hardest
  assert.equal(s[4], 1); // hole 5, easiest
  assert.equal(strokesPerHole("back", 20).reduce((a, b) => a + b, 0), 20);
});

test("Rule 10 handicap: last 4, cap 70, floor 0, whole strokes", () => {
  assert.equal(handicapFromScores([44, 42, 45, 43, 60]), 9); // 5th score ignored
  assert.equal(handicapFromScores([80]), 35); // capped at double par
  assert.equal(handicapFromScores([34, 35]), 0);
  assert.equal(handicapFromScores([]), null);
  assert.equal(handicapFromScores([0, 44]), 9); // missed weeks are not scores
});

test("level match, identical cards: 5 - 5", () => {
  const r = scoreMatch({ nine: "front", kind: "normal", holesA: par("front"), holesB: par("front"), handicapA: 8, handicapB: 8 });
  assert.equal(r.pointsA, 5); assert.equal(r.pointsB, 5);
  assert.equal(r.teamPointsA + r.teamPointsB, 10);
  assert.equal(r.strokesA, 35); assert.equal(r.complete, true);
});

test("sweep: 10 - 0 including the match point", () => {
  const r = scoreMatch({ nine: "back", kind: "normal", holesA: par("back"), holesB: plus(par("back"), 2), handicapA: 5, handicapB: 5 });
  assert.equal(r.pointsA, 10); assert.equal(r.pointsB, 0); assert.equal(r.holesWonA, 9);
});

test("net: full difference flips holes on stroke holes only", () => {
  // Same gross card, B gets 3 strokes (front holes 7,1,9): B wins those 3,
  // 6 halved, B takes the match point. B 3+3+1=7, A 3.
  const r = scoreMatch({ nine: "front", kind: "normal", holesA: plus(par("front"), 1), holesB: plus(par("front"), 1), handicapA: 5, handicapB: 8 });
  assert.equal(r.strokesGiven, 3);
  assert.equal(r.pointsB, 7); assert.equal(r.pointsA, 3);
  assert.deepEqual(r.holes.filter((h) => h.winner === "b").map((h) => h.hole), [1, 7, 9]);
});

test("match point: most holes won, halves do not count as wins", () => {
  // A wins 2, B wins 1, 6 halved -> A 2+3+1=6, B 1+3=4
  const a = par("front"), b = par("front");
  b[0]++; b[1]++; a[2]++;
  const r = scoreMatch({ nine: "front", kind: "normal", holesA: a, holesB: b, handicapA: 0, handicapB: 0 });
  assert.equal(r.pointsA, 6); assert.equal(r.pointsB, 4);
});

test("sub plays his own handicap (engine only sees the number given)", () => {
  // Roster man is a 6, his sub is a 14, opponent 6: sub receives 8.
  const r = scoreMatch({ nine: "front", kind: "normal", holesA: plus(par("front"), 1), holesB: plus(par("front"), 1), handicapA: 14, handicapB: 6 });
  assert.equal(r.strokesGiven, -8);
  assert.equal(r.holesWonA, 8); // every hole but the easiest (5)
  assert.equal(r.teamPointsA + r.teamPointsB, 10);
});

test("absent, no card: present 6, absent team 3.5, absent man 0 (totals 9.5)", () => {
  const r = scoreMatch({ nine: "front", kind: "absent-b", holesA: Array(9).fill(null), holesB: Array(9).fill(null), handicapA: 8, handicapB: 8 });
  assert.equal(r.pointsA, 6); assert.equal(r.pointsB, 0);
  assert.equal(r.teamPointsB, 3.5);
  assert.equal(r.teamPointsA + r.teamPointsB, 9.5);
});

test("absent, present man beats 6 vs bogey course: absent team gets remainder to 10", () => {
  // Gross par every hole beats par+1 every hole: 9 holes + match = 10.
  const r = scoreMatch({ nine: "back", kind: "absent-b", holesA: par("back"), holesB: Array(9).fill(null), handicapA: 12, handicapB: 4 });
  assert.equal(r.pointsA, 10); assert.equal(r.teamPointsB, 0);
  assert.equal(r.teamPointsA + r.teamPointsB, 10);
  // Bogey golf exactly: 9 halves + tied match = 5, floored to the forfeit 6.
  const r2 = scoreMatch({ nine: "back", kind: "forfeit-b", holesA: plus(par("back"), 1), holesB: Array(9).fill(null), handicapA: 12, handicapB: 4 });
  assert.equal(r2.pointsA, 6); assert.equal(r2.teamPointsB, 3.5);
  // Seven holes beaten, two lost: 7 + match point = 8, absent team 2.
  const card = par("front"); card[0] += 3; card[1] += 3;
  const r3 = scoreMatch({ nine: "front", kind: "absent-a", holesA: Array(9).fill(null), holesB: card, handicapA: 8, handicapB: 8 });
  assert.equal(r3.pointsB, 8); assert.equal(r3.teamPointsA, 2); assert.equal(r3.pointsA, 0);
  assert.equal(r3.strokesB, 41); assert.equal(r3.strokesA, null);
});

test("rainout Rule 5d: played holes stand, rest halved, totals 10, no fake 9-hole strokes", () => {
  const a = [4, 4, 5, 4, 3, null, null, null, null];
  const b = [5, 4, 4, 5, 3, null, null, null, null];
  const r = scoreMatch({ nine: "front", kind: "rainout", holesA: a, holesB: b, handicapA: 8, handicapB: 8 });
  // A wins 1,4 ; B wins 3 ; 2,5 halved ; 4 rain halves. A 2+1+2+1(match)=6, B 1+1+2=4
  assert.equal(r.pointsA, 6); assert.equal(r.pointsB, 4);
  assert.equal(r.strokesA, null); assert.equal(r.holesPlayedA, 5);
  assert.equal(r.complete, true);
});

test("incomplete Rule 3: unplayed holes forfeited to the opponent", () => {
  const a = [...par("front").slice(0, 6), null, null, null];
  const r = scoreMatch({ nine: "front", kind: "incomplete-a", holesA: a, holesB: par("front"), handicapA: 8, handicapB: 8 });
  // 6 halved, 3 to B, B match point: A 3, B 3+3+1=7
  assert.equal(r.pointsA, 3); assert.equal(r.pointsB, 7);
  assert.equal(r.strokesA, null); assert.equal(r.strokesB, 35);
});

test("half-entered normal card is not complete and awards no match point yet", () => {
  const r = scoreMatch({ nine: "front", kind: "normal", holesA: [4, 4, null, null, null, null, null, null, null], holesB: [5, 5, null, null, null, null, null, null, null], handicapA: 8, handicapB: 8 });
  assert.equal(r.complete, false); assert.equal(r.pointsA, 2);
});

test("big numbers are legal (Rule 7) but flagged; aces flagged", () => {
  const a = par("front"); a[6] = 11; a[4] = 1;
  const r = scoreMatch({ nine: "front", kind: "normal", holesA: a, holesB: par("front"), handicapA: 8, handicapB: 8 });
  assert.equal(r.strokesA, 39);
  assert.ok(r.warnings.some((w) => w.includes("ace")));
  const b = par("front"); b[6] = 13;
  assert.ok(scoreMatch({ nine: "front", kind: "normal", holesA: par("front"), holesB: b, handicapA: 8, handicapB: 8 })
    .warnings.some((w) => w.includes("13 on hole 7")));
});

test("every played match totals 10 team points (random cards, both nines)", () => {
  let seed = 42;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 500; i++) {
    const nine = i % 2 ? "front" : "back";
    const card = () => COURSE[nine].map((h) => Math.max(2, h.par + Math.floor(rnd() * 5) - 1));
    const r = scoreMatch({ nine, kind: "normal", holesA: card(), holesB: card(),
      handicapA: Math.floor(rnd() * 18), handicapB: Math.floor(rnd() * 18) });
    assert.equal(r.teamPointsA + r.teamPointsB, 10);
    assert.ok(r.pointsA * 2 === Math.round(r.pointsA * 2));
  }
});

test("matchup strings, including rain-makeup suffixes", () => {
  assert.deepEqual(parseMatchup("10 v 1"), { teamA: 10, teamB: 1, note: null });
  assert.deepEqual(parseMatchup("4 v 7 (Rain Makeup)"), { teamA: 4, teamB: 7, note: "Rain Makeup" });
  assert.equal(parseMatchup("Position Round"), null);
});
