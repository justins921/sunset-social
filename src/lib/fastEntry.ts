import "server-only";
import { unstable_noStore as noStore } from "next/cache";
import { getSql, ensureSchema } from "@/lib/db";
import {
  handicapFromScores, parseMatchup, scoreMatch,
  type HoleScore, type MatchKind, type Nine,
} from "@/lib/scoring";
import {
  matchKey, type FastWeek, type MatchSaveInput, type SavedMatch,
} from "@/lib/fastEntryTypes";

type Sql = NonNullable<ReturnType<typeof getSql>>;

async function requireSql(): Promise<Sql> {
  const sql = getSql();
  if (!sql) throw new Error("No database configured");
  await ensureSchema();
  return sql;
}

/**
 * Rule 10 handicaps GOING INTO a week: played rounds from earlier weeks only
 * (never the week being entered), filled out with last season's scores so
 * week 1 works, falling back to an editable starting handicap.
 */
export async function handicapsGoingInto(sql: Sql, weekSort: number) {
  const rows = await sql<{ player_id: number; strokes: number }[]>`
    select r.player_id, r.strokes from results r join weeks w on w.id = r.week_id
    where r.strokes is not null and r.strokes > 0 and r.status = 'played'
      and w.sort < ${weekSort}
    order by w.sort desc`;
  const players = await sql<
    { id: number; prior_scores: number[] | null; starting_handicap: number | null }[]
  >`select id, prior_scores, starting_handicap from players`;
  const recent = new Map<number, number[]>();
  for (const r of rows) {
    const l = recent.get(r.player_id) ?? [];
    if (l.length < 4) l.push(r.strokes);
    recent.set(r.player_id, l);
  }
  const out = new Map<number, number | null>();
  for (const p of players) {
    const scores = [...(recent.get(p.id) ?? []), ...(p.prior_scores ?? [])];
    out.set(p.id, handicapFromScores(scores) ?? p.starting_handicap ?? null);
  }
  return out;
}

type EntryRow = Record<string, unknown>;
const num = (v: unknown) => (v == null ? null : Number(v));
function toSaved(r: EntryRow): SavedMatch {
  const holes = (v: unknown): HoleScore[] =>
    Array.from({ length: 9 }, (_, i) => ((v as (number | null)[] | null)?.[i] ?? null));
  return {
    matchKey: String(r.match_key), slot: String(r.slot),
    teamA: Number(r.team_a), teamB: Number(r.team_b),
    playerA: Number(r.player_a), playerB: Number(r.player_b),
    nine: r.nine as Nine, kind: r.kind as MatchKind, manual: Boolean(r.manual),
    handicapA: num(r.handicap_a), handicapB: num(r.handicap_b),
    subAId: num(r.sub_a_id), subBId: num(r.sub_b_id),
    subAName: (r.sub_a_name as string) ?? null, subBName: (r.sub_b_name as string) ?? null,
    holesA: holes(r.holes_a), holesB: holes(r.holes_b),
    strokesA: num(r.strokes_a), strokesB: num(r.strokes_b),
    pointsA: Number(r.points_a ?? 0), pointsB: Number(r.points_b ?? 0),
    teamPointsA: Number(r.team_points_a ?? 0), teamPointsB: Number(r.team_points_b ?? 0),
    statusA: String(r.status_a), statusB: String(r.status_b),
  };
}

export async function getFastWeek(id: number): Promise<FastWeek | null> {
  noStore();
  const sql = getSql();
  if (!sql) return null;
  await ensureSchema();
  const [w] = await sql<{
    id: number; label: string; note: string | null; play_date: string | null;
    sort: number; matchups: string[] | null; nine: string | null; fifty_fifty: string | null;
  }[]>`
    select w.id, w.label, w.note, w.play_date::text as play_date, w.sort, w.matchups, w.nine,
           rc.fifty_fifty
    from weeks w left join recaps rc on rc.week_id = w.id where w.id = ${id}`;
  if (!w) return null;

  // Default nine: alternate from the last earlier week that has one chosen.
  let nine = (w.nine as Nine | null) ?? null;
  if (!nine) {
    const [prev] = await sql<{ nine: string }[]>`
      select nine from weeks where sort < ${w.sort} and nine is not null
      order by sort desc limit 1`;
    nine = prev ? (prev.nine === "front" ? "back" : "front") : "front";
  }

  const handicaps = await handicapsGoingInto(sql, w.sort);
  const teams = await sql<{ id: number; name: string }[]>`select id, name from teams order by sort, id`;
  const players = await sql<{ id: number; team_id: number; team_name: string; slot: string; name: string }[]>`
    select p.id, p.team_id, t.name as team_name, p.slot, p.name
    from players p join teams t on t.id = p.team_id order by p.team_id, p.sort`;
  const subs = await sql<{ id: number; name: string; handicap: number | null }[]>`
    select id, name, handicap from subs order by sort, id`;
  const entries = await sql<EntryRow[]>`
    select *, points_a::float8 as points_a, points_b::float8 as points_b,
           team_points_a::float8 as team_points_a, team_points_b::float8 as team_points_b
    from match_entries where week_id = ${id}`;

  return {
    id: w.id, label: w.label, note: w.note, playDate: w.play_date,
    nine, nineChosen: w.nine != null,
    pairings: (w.matchups ?? []).map(parseMatchup).filter((p): p is NonNullable<typeof p> => !!p),
    teams,
    players: players.map((p) => ({
      id: p.id, teamId: p.team_id, teamName: p.team_name, slot: p.slot, name: p.name,
      handicap: handicaps.get(p.id) ?? null,
    })),
    subs, entries: entries.map(toSaved), fiftyFifty: w.fifty_fifty,
  };
}

function statuses(input: MatchSaveInput): { a: string; b: string } {
  const side = (missing: boolean, sub: boolean, incomplete: boolean) =>
    missing ? (input.kind.startsWith("forfeit") ? "forfeit" : "absent")
    : sub ? "sub"
    : input.kind === "rainout" ? "rainout"
    : incomplete ? "forfeit"
    : "played";
  return {
    a: side(input.kind === "absent-a" || input.kind === "forfeit-a", !!input.subAName, input.kind === "incomplete-a"),
    b: side(input.kind === "absent-b" || input.kind === "forfeit-b", !!input.subBName, input.kind === "incomplete-b"),
  };
}

/** Team points for a night, rebuilt from the matches actually entered. */
async function recomputeTeamPoints(tx: Sql, weekId: number) {
  const rows = await tx<{ team_id: number; pts: number }[]>`
    select team_id, sum(pts)::float8 as pts from (
      select team_a as team_id, team_points_a as pts from match_entries where week_id = ${weekId}
      union all
      select team_b, team_points_b from match_entries where week_id = ${weekId}
    ) s group by team_id`;
  const seen = new Set(rows.map((r) => r.team_id));
  for (const r of rows)
    await tx`insert into team_results (week_id, team_id, points) values (${weekId}, ${r.team_id}, ${r.pts})
             on conflict (week_id, team_id) do update set points = excluded.points`;
  // A team whose last match was deleted should not keep stale points.
  const existing = await tx<{ team_id: number }[]>`select team_id from team_results where week_id = ${weekId}`;
  for (const e of existing)
    if (!seen.has(e.team_id))
      await tx`delete from team_results where week_id = ${weekId} and team_id = ${e.team_id}`;
}

export async function saveMatch(input: MatchSaveInput): Promise<SavedMatch> {
  const sql = await requireSql();
  // The server re-figures the card. Client points are display only, except
  // for an explicit manual override.
  const r = scoreMatch({
    nine: input.nine, kind: input.kind, holesA: input.holesA, holesB: input.holesB,
    handicapA: input.handicapA, handicapB: input.handicapB,
  });
  if (!input.manual && !r.complete)
    throw new Error("That card is not complete yet — every hole needs a score, or pick Rainout / Absent / Did not finish.");
  const st = statuses(input);
  const saved: SavedMatch = {
    matchKey: matchKey(input.teamA, input.teamB, input.slot), slot: input.slot,
    teamA: input.teamA, teamB: input.teamB, playerA: input.playerA, playerB: input.playerB,
    nine: input.nine, kind: input.kind, manual: input.manual,
    handicapA: input.handicapA, handicapB: input.handicapB,
    subAId: input.subAId, subBId: input.subBId, subAName: input.subAName, subBName: input.subBName,
    holesA: input.holesA, holesB: input.holesB,
    strokesA: input.manual ? input.manualStrokesA ?? null : r.strokesA,
    strokesB: input.manual ? input.manualStrokesB ?? null : r.strokesB,
    pointsA: input.manual ? input.manualPointsA ?? 0 : r.pointsA,
    pointsB: input.manual ? input.manualPointsB ?? 0 : r.pointsB,
    teamPointsA: input.manual ? input.manualTeamPointsA ?? input.manualPointsA ?? 0 : r.teamPointsA,
    teamPointsB: input.manual ? input.manualTeamPointsB ?? input.manualPointsB ?? 0 : r.teamPointsB,
    statusA: st.a, statusB: st.b,
  };

  await sql.begin(async (tx) => {
    await tx`update weeks set nine = ${input.nine} where id = ${input.weekId}`;
    await tx`
      insert into match_entries (
        week_id, match_key, slot, team_a, team_b, player_a, player_b, nine, kind, manual,
        handicap_a, handicap_b, sub_a_id, sub_b_id, sub_a_name, sub_b_name, holes_a, holes_b,
        strokes_a, strokes_b, points_a, points_b, team_points_a, team_points_b, status_a, status_b, updated_at)
      values (${input.weekId}, ${saved.matchKey}, ${saved.slot}, ${saved.teamA}, ${saved.teamB},
        ${saved.playerA}, ${saved.playerB}, ${saved.nine}, ${saved.kind}, ${saved.manual},
        ${saved.handicapA}, ${saved.handicapB}, ${saved.subAId}, ${saved.subBId},
        ${saved.subAName}, ${saved.subBName}, ${saved.holesA}, ${saved.holesB},
        ${saved.strokesA}, ${saved.strokesB}, ${saved.pointsA}, ${saved.pointsB},
        ${saved.teamPointsA}, ${saved.teamPointsB}, ${saved.statusA}, ${saved.statusB}, now())
      on conflict (week_id, match_key) do update set
        nine = excluded.nine, kind = excluded.kind, manual = excluded.manual,
        handicap_a = excluded.handicap_a, handicap_b = excluded.handicap_b,
        sub_a_id = excluded.sub_a_id, sub_b_id = excluded.sub_b_id,
        sub_a_name = excluded.sub_a_name, sub_b_name = excluded.sub_b_name,
        holes_a = excluded.holes_a, holes_b = excluded.holes_b,
        strokes_a = excluded.strokes_a, strokes_b = excluded.strokes_b,
        points_a = excluded.points_a, points_b = excluded.points_b,
        team_points_a = excluded.team_points_a, team_points_b = excluded.team_points_b,
        status_a = excluded.status_a, status_b = excluded.status_b, updated_at = now()`;

    // Standings source of truth. A sub's round stays under the roster spot he
    // filled (as 2026 does), named in sub_name and status='sub' so it never
    // touches the roster man's handicap.
    for (const side of [
      { pid: saved.playerA, strokes: saved.strokesA, points: saved.pointsA, status: saved.statusA, subId: saved.subAId, subName: saved.subAName },
      { pid: saved.playerB, strokes: saved.strokesB, points: saved.pointsB, status: saved.statusB, subId: saved.subBId, subName: saved.subBName },
    ])
      await tx`
        insert into results (week_id, player_id, strokes, points, status, sub_id, sub_name)
        values (${input.weekId}, ${side.pid}, ${side.strokes}, ${side.points}, ${side.status}, ${side.subId}, ${side.subName})
        on conflict (week_id, player_id) do update set
          strokes = excluded.strokes, points = excluded.points, status = excluded.status,
          sub_id = excluded.sub_id, sub_name = excluded.sub_name`;

    // Remember a sub's handicap for next time.
    if (input.subAId) await tx`update subs set handicap = ${input.handicapA} where id = ${input.subAId}`;
    if (input.subBId) await tx`update subs set handicap = ${input.handicapB} where id = ${input.subBId}`;
    await recomputeTeamPoints(tx as unknown as Sql, input.weekId);
  });
  return saved;
}

export async function deleteMatch(weekId: number, key: string): Promise<void> {
  const sql = await requireSql();
  const [row] = await sql<{ player_a: number; player_b: number }[]>`
    select player_a, player_b from match_entries where week_id = ${weekId} and match_key = ${key}`;
  if (!row) return;
  await sql.begin(async (tx) => {
    await tx`delete from match_entries where week_id = ${weekId} and match_key = ${key}`;
    await tx`delete from results where week_id = ${weekId} and player_id in (${row.player_a}, ${row.player_b})`;
    await recomputeTeamPoints(tx as unknown as Sql, weekId);
  });
}

export async function setWeekNine(weekId: number, nine: Nine): Promise<void> {
  const sql = await requireSql();
  await sql`update weeks set nine = ${nine} where id = ${weekId}`;
}

/** Position-round pairings, chosen that night and persisted as matchups. */
export async function setWeekPairings(weekId: number, pairs: { teamA: number; teamB: number }[]): Promise<void> {
  const sql = await requireSql();
  const flat = pairs.flatMap((p) => [p.teamA, p.teamB]);
  if (new Set(flat).size !== flat.length) throw new Error("A team is paired twice.");
  await sql`update weeks set matchups = ${pairs.map((p) => `${p.teamA} v ${p.teamB}`)} where id = ${weekId}`;
}

export async function saveNightRecap(weekId: number, lowScores: string | null, fiftyFifty: string | null) {
  const sql = await requireSql();
  await sql`insert into recaps (week_id, low_scores, fifty_fifty) values (${weekId}, ${lowScores}, ${fiftyFifty})
            on conflict (week_id) do update set low_scores = excluded.low_scores, fifty_fifty = excluded.fifty_fifty`;
}

export type HandicapRow = {
  id: number; teamName: string; slot: string; name: string;
  priorScores: number[]; startingHandicap: number | null; current: number | null;
};

export async function getHandicapRows(): Promise<HandicapRow[]> {
  noStore();
  const sql = await requireSql();
  const rows = await sql<{
    id: number; team_name: string; slot: string; name: string;
    prior_scores: number[] | null; starting_handicap: number | null;
  }[]>`select p.id, t.name as team_name, p.slot, p.name, p.prior_scores, p.starting_handicap
       from players p join teams t on t.id = p.team_id order by p.team_id, p.sort`;
  const [first] = await sql<{ sort: number }[]>`select coalesce(min(sort),0) as sort from weeks`;
  const goingIn = await handicapsGoingInto(sql, first?.sort ?? 0);
  return rows.map((r) => ({
    id: r.id, teamName: r.team_name, slot: r.slot, name: r.name,
    priorScores: r.prior_scores ?? [], startingHandicap: r.starting_handicap,
    current: goingIn.get(r.id) ?? null,
  }));
}

export async function saveHandicapRow(id: number, priorScores: number[], startingHandicap: number | null) {
  const sql = await requireSql();
  await sql`update players set prior_scores = ${priorScores.length ? priorScores : null},
            starting_handicap = ${startingHandicap} where id = ${id}`;
}
