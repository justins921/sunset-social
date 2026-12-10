import type { HoleScore, MatchKind, Nine } from "@/lib/scoring";

export type FastPlayer = {
  id: number; teamId: number; teamName: string; slot: string; name: string;
  /** Handicap going into this week (earlier weeks + last season). */
  handicap: number | null;
};
export type FastSub = { id: number; name: string; handicap: number | null };
export type Pairing = { teamA: number; teamB: number; note: string | null };

export type SavedMatch = {
  matchKey: string; slot: string; teamA: number; teamB: number;
  playerA: number; playerB: number; nine: Nine; kind: MatchKind; manual: boolean;
  handicapA: number | null; handicapB: number | null;
  subAId: number | null; subBId: number | null;
  subAName: string | null; subBName: string | null;
  holesA: HoleScore[]; holesB: HoleScore[];
  strokesA: number | null; strokesB: number | null;
  pointsA: number; pointsB: number; teamPointsA: number; teamPointsB: number;
  statusA: string; statusB: string;
};

export type FastWeek = {
  id: number; label: string; note: string | null; playDate: string | null;
  nine: Nine; nineChosen: boolean;
  pairings: Pairing[];
  teams: { id: number; name: string }[];
  players: FastPlayer[]; subs: FastSub[]; entries: SavedMatch[];
  fiftyFifty: string | null;
};

export type MatchSaveInput = {
  weekId: number; slot: string; teamA: number; teamB: number;
  playerA: number; playerB: number; nine: Nine; kind: MatchKind; manual: boolean;
  handicapA: number; handicapB: number;
  subAId: number | null; subBId: number | null;
  subAName: string | null; subBName: string | null;
  holesA: HoleScore[]; holesB: HoleScore[];
  /** Manual override only — ignored (re-figured) for card entry. */
  manualStrokesA?: number | null; manualStrokesB?: number | null;
  manualPointsA?: number; manualPointsB?: number;
  manualTeamPointsA?: number; manualTeamPointsB?: number;
};

export const matchKey = (teamA: number, teamB: number, slot: string) =>
  `${teamA}-${teamB}-${slot}`;
