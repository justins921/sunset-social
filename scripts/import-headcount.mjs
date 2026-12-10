#!/usr/bin/env node
// Import a verified head-count sweep into the checklist.
//
//   POSTGRES_URL=... node scripts/import-headcount.mjs 2027 path/to/replies.json
//
// Idempotent: men match by name, unknown names are added as new rows, and
// re-running the same file changes nothing. It DOES overwrite the statuses
// in the file, so import before marking guys off by hand in the admin.
// The admin page (Admin -> Head count -> Import replies) does the same thing
// from a paste, which is usually easier than handling a production DB URL.
// Never commit the replies file: this repo is public and it holds members'
// emails and their words.
import { readFileSync } from "node:fs";
import postgres from "postgres";

const [seasonArg, file] = process.argv.slice(2);
const season = Number(seasonArg);
const url = process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!season || !file || !url) {
  console.error("Usage: POSTGRES_URL=... node scripts/import-headcount.mjs <season> <replies.json>");
  process.exit(1);
}
const data = JSON.parse(readFileSync(file, "utf8"));
const people = Array.isArray(data) ? data : data.people ?? data.replies ?? [];
if (!people.length) { console.error("No people in that file."); process.exit(1); }

const STATUSES = {
  in: "in", yes: "in", sender: "in", in_conditional: "in_conditional",
  conditional: "in_conditional", sub_only: "sub_only", sub: "sub_only",
  out: "out", unsure: "unsure", maybe: "unsure", no_reply: "no_reply",
  bounced: "bounced", not_emailed: "not_emailed",
};
const sql = postgres(url, { ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require", prepare: false });

const existing = await sql`select person_key, name from headcount where season = ${season}`;
if (!existing.length) {
  console.error(`No ${season} checklist yet — open Admin -> Head count once so the roster seeds, then re-run.`);
  await sql.end(); process.exit(1);
}
const byName = new Map(existing.map((p) => [p.name.toLowerCase().trim(), p.person_key]));
let matched = 0, added = 0; const skipped = [];

for (const raw of people) {
  const name = String(raw.name ?? "").trim();
  const status = STATUSES[String(raw.status ?? "").toLowerCase().replace(/[\s-]+/g, "_")];
  if (!name || !status) { skipped.push(`${name || "(no name)"}: ${raw.status}`); continue; }
  const note = [raw.notes || raw.note, raw.evidence ? `“${raw.evidence}”` : null]
    .filter((x) => x && String(x).trim()).join("\n") || null;
  const replyDate = raw.reply_date ?? raw.replyDate ?? null;
  const source = raw.source ?? (replyDate || raw.evidence ? "email" : null);
  const key = byName.get(name.toLowerCase());
  if (key) {
    await sql`update headcount set status=${status}, reply_date=${replyDate}, source=${source},
              note=${note}, email=coalesce(${raw.email ?? null}, email),
              phone=coalesce(${raw.phone ?? null}, phone), updated_at=now()
              where season=${season} and person_key=${key}`;
    matched++;
  } else {
    await sql`insert into headcount (season, person_key, name, kind, status, reply_date, source, note, phone, email)
              values (${season}, ${"new-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}, ${name}, 'new',
                      ${status}, ${replyDate}, ${source}, ${note}, ${raw.phone ?? null}, ${raw.email ?? null})
              on conflict (season, person_key) do update set status=excluded.status,
                reply_date=excluded.reply_date, source=excluded.source, note=excluded.note, updated_at=now()`;
    added++;
  }
}
console.log(`${season}: ${matched} matched, ${added} added${skipped.length ? `, skipped ${skipped.join("; ")}` : ""}`);
await sql.end();
