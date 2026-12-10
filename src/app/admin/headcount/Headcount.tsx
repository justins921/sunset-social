"use client";

// Winter head count: mark guys off as Justin hears from them. A bounced email
// and a man who was never emailed are NOT "no reply" — chasing either by
// email again fails, so they are called out separately everywhere.

import { useMemo, useState } from "react";
import {
  HC_SOURCES, HC_STATUSES, type HcPerson, type HcStatus,
} from "@/lib/headcountTypes";
import {
  addPersonAction, importHeadcountAction, removePersonAction, updatePersonAction,
} from "./actions";

const FILTERS = [
  { v: "all", label: "All" }, { v: "chase", label: "Chase list" },
  { v: "no_reply", label: "No reply" }, { v: "unsure", label: "Unsure" },
  { v: "out", label: "Out" }, { v: "subs", label: "Subs" }, { v: "new", label: "New" },
] as const;

const tone: Record<HcStatus, string> = {
  in: "bg-fairway-600 text-white border-fairway-600",
  in_conditional: "bg-fairway-500/25 text-fairway-400 border-fairway-500",
  sub_only: "bg-sunset-500/20 text-accent border-sunset-500",
  out: "bg-red-500/20 text-red-400 border-red-500",
  unsure: "bg-yellow-500/20 text-yellow-500 border-yellow-500",
  no_reply: "bg-surface2 text-ink2 border-line",
  bounced: "bg-red-500 text-white border-red-500",
  not_emailed: "bg-surface2 text-accent border-sunset-500/60",
};
const tel = (p: string) => `tel:${p.replace(/[^0-9+]/g, "")}`;

export function Headcount({ season, initial, spots }: {
  season: number; initial: HcPerson[]; spots: number;
}) {
  const [people, setPeople] = useState(initial);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["v"]>("all");
  const [query, setQuery] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);

  const c = useMemo(() => {
    const n = (f: (p: HcPerson) => boolean) => people.filter(f).length;
    const cleanIn = n((p) => p.status === "in");
    const conditional = n((p) => p.status === "in_conditional");
    return {
      cleanIn, conditional, committed: cleanIn + conditional,
      open: Math.max(0, spots - cleanIn - conditional),
      subPool: n((p) => p.status === "sub_only") + n((p) => p.kind === "sub" && p.status !== "out" && p.status !== "sub_only"),
      out: n((p) => p.status === "out"), unsure: n((p) => p.status === "unsure"),
      noReply: n((p) => p.status === "no_reply" && p.kind === "roster"),
      bounced: people.filter((p) => p.status === "bounced"),
      notEmailed: people.filter((p) => p.status === "not_emailed" && p.kind === "roster"),
      newGuys: n((p) => p.kind === "new"),
    };
  }, [people, spots]);

  const visible = people.filter((p) => {
    if (query && !`${p.name} ${p.teamName ?? ""}`.toLowerCase().includes(query.toLowerCase())) return false;
    switch (filter) {
      case "chase": return ["no_reply", "unsure", "bounced", "not_emailed"].includes(p.status) && p.kind !== "sub";
      case "subs": return p.kind === "sub" || p.status === "sub_only";
      case "new": return p.kind === "new";
      case "all": return true;
      default: return p.status === filter;
    }
  });

  async function patch(p: HcPerson, changes: Partial<HcPerson>) {
    setPeople((x) => x.map((y) => (y.personKey === p.personKey ? { ...y, ...changes } : y)));
    try {
      const saved = await updatePersonAction(season, p.personKey, changes);
      setPeople((x) => x.map((y) => (y.personKey === p.personKey ? saved : y)));
    } catch (e) {
      setError(String((e as Error).message));
      setPeople((x) => x.map((y) => (y.personKey === p.personKey ? p : y)));
    }
  }

  return (
    <div className="pb-20">
      <section className="mt-4 rounded-2xl border border-line bg-surface/40 p-4">
        <p className="text-lg font-bold leading-snug">
          {c.cleanIn} in{c.conditional ? ` + ${c.conditional} conditional` : ""} ·{" "}
          <span className="text-accent">{c.open} of {spots} spots still open</span> ·{" "}
          {c.noReply} no reply
        </p>
        <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-surface2" aria-hidden>
          <div className="bg-fairway-600" style={{ width: `${(c.cleanIn / spots) * 100}%` }} />
          <div className="bg-fairway-400/60" style={{ width: `${(c.conditional / spots) * 100}%` }} />
        </div>
        <p className="mt-3 text-sm text-ink2">
          Sub pool {c.subPool} · Out {c.out} · Unsure {c.unsure} · New names {c.newGuys}
        </p>
        {(c.bounced.length > 0 || c.notEmailed.length > 0) && (
          <div className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm">
            <p className="font-bold">Email will not reach these men:</p>
            {c.bounced.map((p) => (
              <p key={p.personKey} className="mt-1">✉ {p.name} — <b>bounced</b>, he never got it.
                {p.phone && <> <a className="font-bold text-accent underline" href={tel(p.phone)}>Call {p.phone}</a></>}</p>
            ))}
            {c.notEmailed.map((p) => (
              <p key={p.personKey} className="mt-1">✉ {p.name} — <b>never emailed</b>.
                {p.phone && <> <a className="font-bold text-accent underline" href={tel(p.phone)}>Call {p.phone}</a></>}</p>
            ))}
          </div>
        )}
        {people.filter((p) => p.status === "in_conditional").map((p) => (
          <p key={p.personKey} className="mt-2 text-sm text-ink2">
            <b className="text-fairway-400">{p.name} is in, conditional</b>
            {p.note ? ` — ${p.note.split("\n")[0]}` : ""}
          </p>
        ))}
      </section>

      <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button key={f.v} onClick={() => setFilter(f.v)}
            className={`min-h-[44px] shrink-0 rounded-full border px-4 text-sm font-semibold ${filter === f.v ? "border-sunset-500 bg-sunset-500 text-white" : "border-line bg-surface text-ink2"}`}>
            {f.label}
          </button>
        ))}
      </div>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a guy…"
        className="mt-2 min-h-[48px] w-full rounded-xl border border-line bg-surface px-4 text-base outline-none focus:border-sunset-400" />
      {filter === "chase" && (
        <p className="mt-2 text-sm text-ink2">
          {visible.length} to chase. Bounced and never-emailed men are in here too — call or text them, don&apos;t re-email.
        </p>
      )}
      {error && <p className="mt-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm">{error}</p>}

      <div className="mt-3 space-y-2">
        {visible.map((p) => (
          <div key={p.personKey} className="rounded-2xl border border-line bg-surface/40 p-3">
            <div className="flex items-start gap-2">
              <button onClick={() => setOpenKey(openKey === p.personKey ? null : p.personKey)}
                className="min-h-[44px] min-w-0 flex-1 text-left">
                <span className="block truncate font-bold">{p.name}</span>
                <span className="block text-xs text-ink2">
                  {p.kind === "roster" ? `${p.teamName} · ${p.slot}`
                    : p.kind === "sub" ? `${season - 1} sub`
                    : `New${p.suggestedBy ? ` · via ${p.suggestedBy}` : ""}`}
                  {p.replyDate ? ` · ${p.replyDate}` : ""}
                  {p.source ? ` · ${HC_SOURCES.find((s) => s.v === p.source)?.label ?? p.source}` : ""}
                </span>
              </button>
              {p.phone && (
                <a href={tel(p.phone)} aria-label={`Call ${p.name}`}
                  className="flex min-h-[44px] shrink-0 items-center rounded-xl bg-surface2 px-3 text-sm font-bold">
                  📞 {filter === "chase" ? p.phone : ""}
                </a>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {HC_STATUSES.map((s) => (
                <button key={s.v} title={s.label} aria-label={`${p.name}: ${s.label}`}
                  onClick={() => patch(p, {
                    status: s.v,
                    replyDate: ["in", "in_conditional", "sub_only", "out", "unsure"].includes(s.v)
                      ? p.replyDate ?? new Date().toISOString().slice(0, 10) : p.replyDate,
                  })}
                  className={`min-h-[40px] rounded-full border px-3 text-xs font-bold ${p.status === s.v ? tone[s.v] : "border-line bg-page text-ink3"}`}>
                  {s.short}
                </button>
              ))}
            </div>
            {p.note && openKey !== p.personKey && (
              <p className="mt-2 line-clamp-2 text-xs text-ink2">{p.note}</p>
            )}
            {openKey === p.personKey && (
              <PersonDetails person={p} onSave={(changes) => patch(p, changes)}
                onRemove={p.kind === "new" ? async () => {
                  if (!confirm(`Remove ${p.name} from the checklist?`)) return;
                  await removePersonAction(season, p.personKey);
                  setPeople((x) => x.filter((y) => y.personKey !== p.personKey));
                } : undefined} />
            )}
          </div>
        ))}
        {visible.length === 0 && <p className="py-8 text-center text-sm text-ink2">Nobody in this list.</p>}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2">
        <button onClick={() => setShowAdd((s) => !s)}
          className="min-h-[52px] rounded-xl bg-fairway-600 font-bold text-white">+ New guy</button>
        <button onClick={() => setShowImport((s) => !s)}
          className="min-h-[52px] rounded-xl border border-line bg-surface font-bold text-ink2">Import replies</button>
      </div>
      {showAdd && <AddPerson season={season} onAdded={(p) => { setPeople((x) => [...x, p]); setShowAdd(false); }} />}
      {showImport && <ImportBox season={season} />}

      <section className="mt-6 rounded-2xl border border-line bg-surface/40 p-4 text-sm text-ink2">
        <p className="font-bold text-ink">April handoff</p>
        <p className="mt-1">
          The draft board still ranks the roster off last season&apos;s scores, so read it
          before archiving the season. Men marked Out here are the ones to drop in
          Teams &amp; roster, new guys above are the ones to add, and a new man needs a
          starting handicap in Admin → Handicaps before week 1. Dues then run off the
          new roster as usual. Nothing on this page is public.
        </p>
        <button onClick={() => {
            const list = people.filter((p) => ["in", "in_conditional"].includes(p.status))
              .map((p) => `${p.name}${p.status === "in_conditional" ? " (conditional)" : ""}`).join("\n");
            navigator.clipboard?.writeText(list);
            setError(null); alert(`${c.committed} names copied.`);
          }}
          className="mt-3 min-h-[44px] rounded-xl bg-surface2 px-4 font-semibold text-ink">
          Copy the In list ({c.committed})
        </button>
      </section>
    </div>
  );
}

function PersonDetails({ person, onSave, onRemove }: {
  person: HcPerson; onSave: (c: Partial<HcPerson>) => void; onRemove?: () => void;
}) {
  const [note, setNote] = useState(person.note ?? "");
  const [source, setSource] = useState(person.source ?? "");
  const [date, setDate] = useState(person.replyDate ?? "");
  const [phone, setPhone] = useState(person.phone ?? "");
  const [email, setEmail] = useState(person.email ?? "");
  const field = "mt-0.5 min-h-[48px] w-full rounded-lg border border-line bg-page px-3 text-sm";
  return (
    <div className="mt-3 border-t border-line pt-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-ink2">Heard how
          <select value={source} onChange={(e) => setSource(e.target.value)} className={field}>
            <option value="">—</option>
            {HC_SOURCES.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
          </select>
        </label>
        <label className="text-[11px] text-ink2">Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
        </label>
        <label className="text-[11px] text-ink2">Phone
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" className={field} />
        </label>
        <label className="text-[11px] text-ink2">Email
          <input value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" className={field} />
        </label>
      </div>
      <label className="mt-2 block text-[11px] text-ink2">Note / what he said
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3}
          className="mt-0.5 w-full rounded-lg border border-line bg-page px-3 py-2 text-sm" />
      </label>
      <div className="mt-2 flex gap-2">
        <button onClick={() => onSave({
            note: note.trim() || null, source: source || null, replyDate: date || null,
            phone: phone.trim() || null, email: email.trim() || null,
          })}
          className="min-h-[48px] flex-1 rounded-xl bg-sunset-500 font-bold text-white">Save details</button>
        {onRemove && (
          <button onClick={onRemove} className="min-h-[48px] rounded-xl border border-red-500/40 px-4 text-sm font-semibold text-red-400">
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

function AddPerson({ season, onAdded }: { season: number; onAdded: (p: HcPerson) => void }) {
  const [f, setF] = useState({ name: "", phone: "", email: "", suggestedBy: "", note: "" });
  const [status, setStatus] = useState<HcStatus>("unsure");
  const [error, setError] = useState<string | null>(null);
  const field = "mt-0.5 min-h-[52px] w-full rounded-lg border border-line bg-page px-3";
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="mt-3 rounded-2xl border border-line bg-surface/40 p-4">
      <h2 className="font-bold">Someone new who wants in</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="col-span-2 text-[11px] text-ink2">Name<input value={f.name} onChange={set("name")} className={field} /></label>
        <label className="text-[11px] text-ink2">Phone<input value={f.phone} onChange={set("phone")} inputMode="tel" className={field} /></label>
        <label className="text-[11px] text-ink2">Email<input value={f.email} onChange={set("email")} inputMode="email" className={field} /></label>
        <label className="text-[11px] text-ink2">Who suggested him<input value={f.suggestedBy} onChange={set("suggestedBy")} className={field} /></label>
        <label className="text-[11px] text-ink2">Status
          <select value={status} onChange={(e) => setStatus(e.target.value as HcStatus)} className={field}>
            {HC_STATUSES.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
          </select>
        </label>
        <label className="col-span-2 text-[11px] text-ink2">Note (handicap, tee time, anything)<input value={f.note} onChange={set("note")} className={field} /></label>
      </div>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      <button onClick={async () => {
          try {
            onAdded(await addPersonAction(season, {
              name: f.name, phone: f.phone.trim() || null, email: f.email.trim() || null,
              suggestedBy: f.suggestedBy.trim() || null, status, note: f.note.trim() || null,
            }));
          } catch (e) { setError(String((e as Error).message)); }
        }}
        className="mt-3 min-h-[56px] w-full rounded-xl bg-fairway-600 font-bold text-white">Add him</button>
    </div>
  );
}

function ImportBox({ season }: { season: number }) {
  const [json, setJson] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="mt-3 rounded-2xl border border-line bg-surface/40 p-4">
      <h2 className="font-bold">Import a reply sweep</h2>
      <p className="mt-1 text-sm text-ink2">
        Paste replies.json. Men match by name, unknown names are added, and re-running
        the same file changes nothing. It does overwrite statuses in the file, so import
        before you start marking guys off by hand.
      </p>
      <textarea value={json} onChange={(e) => setJson(e.target.value)} rows={6} spellCheck={false}
        placeholder='{"people": [{"name": "…", "status": "in", "reply_date": "2026-09-11"}]}'
        className="mt-3 w-full rounded-lg border border-line bg-page px-3 py-2 font-mono text-xs" />
      {msg && <p className="mt-2 text-sm">{msg}</p>}
      <button onClick={async () => {
          try {
            const r = await importHeadcountAction(season, json);
            setMsg(`Imported: ${r.matched} matched, ${r.added} added${r.skipped.length ? `, skipped ${r.skipped.join("; ")}` : ""}. Reloading…`);
            setTimeout(() => location.reload(), 900);
          } catch (e) { setMsg(String((e as Error).message)); }
        }}
        className="mt-3 min-h-[56px] w-full rounded-xl bg-sunset-500 font-bold text-white">Import</button>
    </div>
  );
}
