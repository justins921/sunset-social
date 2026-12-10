import "server-only";
import { unstable_noStore as noStore } from "next/cache";
import { getSql, ensureSchema } from "@/lib/db";
import { normalizeStatus, type HcPerson, type HcStatus } from "@/lib/headcountTypes";

type Sql = NonNullable<ReturnType<typeof getSql>>;

async function requireSql(): Promise<Sql> {
  const sql = getSql();
  if (!sql) throw new Error("No database configured");
  await ensureSchema();
  return sql;
}

/** Seed a season's checklist from the current roster + subs, once. Existing
 *  rows (and every status Justin has marked) are never touched. */
async function ensureSeason(sql: Sql, season: number) {
  const players = await sql<{ id: number; team_name: string; slot: string; name: string; phone: string | null }[]>`
    select p.id, t.name as team_name, p.slot, p.name, p.phone
    from players p join teams t on t.id = p.team_id`;
  for (const p of players)
    await sql`insert into headcount (season, person_key, name, kind, player_id, team_name, slot, phone)
              values (${season}, ${`player-${p.id}`}, ${p.name}, 'roster', ${p.id}, ${p.team_name}, ${p.slot}, ${p.phone})
              on conflict (season, person_key) do nothing`;
  const subs = await sql<{ id: number; name: string; phone: string | null }[]>`select id, name, phone from subs`;
  for (const s of subs) {
    // A man on both the roster and the sub list gets one row, not two.
    if (players.some((p) => p.name.toLowerCase() === s.name.toLowerCase())) continue;
    await sql`insert into headcount (season, person_key, name, kind, sub_id, phone, status)
              values (${season}, ${`sub-${s.id}`}, ${s.name}, 'sub', ${s.id}, ${s.phone}, 'not_emailed')
              on conflict (season, person_key) do nothing`;
  }
}

function toPerson(r: Record<string, unknown>): HcPerson {
  return {
    season: Number(r.season), personKey: String(r.person_key), name: String(r.name),
    kind: r.kind as HcPerson["kind"],
    playerId: r.player_id == null ? null : Number(r.player_id),
    subId: r.sub_id == null ? null : Number(r.sub_id),
    teamName: (r.team_name as string) ?? null, slot: (r.slot as string) ?? null,
    status: r.status as HcStatus, replyDate: (r.reply_date as string) ?? null,
    source: (r.source as string) ?? null, note: (r.note as string) ?? null,
    phone: (r.phone as string) ?? null, email: (r.email as string) ?? null,
    suggestedBy: (r.suggested_by as string) ?? null,
  };
}

export async function getHeadcount(season: number): Promise<HcPerson[]> {
  noStore();
  const sql = await requireSql();
  await ensureSeason(sql, season);
  const rows = await sql<Record<string, unknown>[]>`
    select *, reply_date::text as reply_date from headcount where season = ${season}
    order by case kind when 'roster' then 0 when 'sub' then 1 else 2 end,
             team_name nulls last, slot nulls last, name`;
  return rows.map(toPerson);
}

export async function updateHeadcountPerson(
  season: number, personKey: string,
  patch: Partial<Pick<HcPerson, "status" | "replyDate" | "source" | "note" | "phone" | "email" | "name">>,
): Promise<HcPerson> {
  const sql = await requireSql();
  const [cur] = await sql<Record<string, unknown>[]>`
    select *, reply_date::text as reply_date from headcount
    where season = ${season} and person_key = ${personKey}`;
  if (!cur) throw new Error("That person is not on this checklist.");
  const p = { ...toPerson(cur), ...patch };
  await sql`update headcount set name = ${p.name}, status = ${p.status},
            reply_date = ${p.replyDate}, source = ${p.source}, note = ${p.note},
            phone = ${p.phone}, email = ${p.email}, updated_at = now()
            where season = ${season} and person_key = ${personKey}`;
  return p;
}

export async function addHeadcountPerson(season: number, input: {
  name: string; phone: string | null; email: string | null;
  suggestedBy: string | null; status: HcStatus; note: string | null;
}): Promise<HcPerson> {
  const sql = await requireSql();
  await ensureSeason(sql, season);
  const key = `new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  await sql`insert into headcount (season, person_key, name, kind, status, phone, email, suggested_by, note)
            values (${season}, ${key}, ${input.name}, 'new', ${input.status},
                    ${input.phone}, ${input.email}, ${input.suggestedBy}, ${input.note})`;
  return {
    season, personKey: key, name: input.name, kind: "new", playerId: null, subId: null,
    teamName: null, slot: null, status: input.status, replyDate: null, source: null,
    note: input.note, phone: input.phone, email: input.email, suggestedBy: input.suggestedBy,
  };
}

export async function removeHeadcountPerson(season: number, personKey: string) {
  const sql = await requireSql();
  await sql`delete from headcount where season = ${season} and person_key = ${personKey} and kind = 'new'`;
}

/**
 * Idempotent import of a head-count sweep (Admin → Head count → Import, or
 * scripts/import-headcount.mjs). Accepts the verified replies.json shape
 * ({ people: [{ name, team, slot, role, email, emailed, status, reply_date,
 * evidence, notes }] }) and looser arrays of the same. People match by name;
 * unknown names land as new rows so nobody is silently dropped. Re-running
 * the same file changes nothing. Evidence and emails go to the DB only.
 */
export async function importHeadcount(season: number, data: unknown): Promise<{
  matched: number; added: number; skipped: string[];
}> {
  const sql = await requireSql();
  await ensureSeason(sql, season);
  const root = data as Record<string, unknown>;
  const people: Record<string, unknown>[] = Array.isArray(data) ? data
    : (root.people as Record<string, unknown>[]) ?? (root.replies as Record<string, unknown>[]) ?? [];
  if (!people.length) throw new Error("No people found in that JSON (expected { people: [...] }).");

  const existing = await getHeadcount(season);
  const byName = new Map(existing.map((p) => [p.name.toLowerCase().trim(), p]));
  let matched = 0, added = 0;
  const skipped: string[] = [];

  for (const raw of people) {
    const name = String(raw.name ?? "").trim();
    if (!name) { skipped.push("(no name)"); continue; }
    const status = normalizeStatus(raw.status);
    if (!status) { skipped.push(`${name}: unknown status "${String(raw.status)}"`); continue; }
    const evidence = typeof raw.evidence === "string" && raw.evidence.trim() ? raw.evidence.trim() : null;
    const notes = [raw.notes, raw.note].find((x) => typeof x === "string" && x.trim()) as string | undefined;
    const note = [notes?.trim(), evidence ? `“${evidence}”` : null].filter(Boolean).join("\n") || null;
    const replyDate = (raw.reply_date ?? raw.replyDate ?? raw.date ?? null) as string | null;
    const source = (raw.source as string) ?? (replyDate || evidence ? "email" : null);
    const email = (raw.email as string) ?? null;
    const phone = (raw.phone as string) ?? null;
    const found = byName.get(name.toLowerCase());
    if (found) {
      await sql`update headcount set status = ${status}, reply_date = ${replyDate},
                source = ${source}, note = ${note},
                email = coalesce(${email}, email), phone = coalesce(${phone}, phone),
                updated_at = now()
                where season = ${season} and person_key = ${found.personKey}`;
      matched++;
    } else {
      const key = `new-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      await sql`insert into headcount (season, person_key, name, kind, status, reply_date, source, note, phone, email, suggested_by)
                values (${season}, ${key}, ${name}, 'new', ${status}, ${replyDate}, ${source}, ${note},
                        ${phone}, ${email}, ${(raw.suggested_by as string) ?? (raw.suggestedBy as string) ?? null})
                on conflict (season, person_key) do update set
                  status = excluded.status, reply_date = excluded.reply_date,
                  source = excluded.source, note = excluded.note,
                  email = coalesce(excluded.email, headcount.email), updated_at = now()`;
      added++;
    }
  }
  return { matched, added, skipped };
}
