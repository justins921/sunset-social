"use client";

// Card-by-card score entry for a secretary who tees off late and gets handed
// a stack of paper cards. One match at a time, hole scores on a big keypad,
// every point figured by src/lib/scoring.ts, saved the moment a card is done.

import { useMemo, useState } from "react";
import {
  COURSE, SLOTS, scoreMatch,
  type HoleScore, type MatchKind, type Nine,
} from "@/lib/scoring";
import {
  matchKey, type FastPlayer, type FastWeek, type Pairing, type SavedMatch,
} from "@/lib/fastEntryTypes";
import {
  deleteMatchAction, saveMatchAction, saveRecapAction, setNineAction, setPairingsAction,
} from "./actions";

type Match = {
  key: string; slot: string; pairing: Pairing; a: FastPlayer; b: FastPlayer;
};

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const empty9 = (): HoleScore[] => Array(9).fill(null);

export function FastEntry({ week }: { week: FastWeek }) {
  const [nine, setNine] = useState<Nine>(week.nine);
  const [pairings, setPairings] = useState<Pairing[]>(week.pairings);
  const [entries, setEntries] = useState<Record<string, SavedMatch>>(
    () => Object.fromEntries(week.entries.map((e) => [e.matchKey, e])),
  );
  const [query, setQuery] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [view, setView] = useState<"cards" | "check">("cards");
  const [error, setError] = useState<string | null>(null);

  const matches: Match[] = useMemo(() => {
    const out: Match[] = [];
    for (const pairing of pairings)
      for (const slot of SLOTS) {
        const a = week.players.find((p) => p.teamId === pairing.teamA && p.slot === slot);
        const b = week.players.find((p) => p.teamId === pairing.teamB && p.slot === slot);
        if (a && b) out.push({ key: matchKey(pairing.teamA, pairing.teamB, slot), slot, pairing, a, b });
      }
    return out;
  }, [pairings, week.players]);

  const done = matches.filter((m) => entries[m.key]).length;
  const q = query.trim().toLowerCase();
  const visible = q
    ? matches.filter((m) =>
        [m.a.name, m.b.name, m.a.teamName, m.b.teamName, `team ${m.a.teamId}`, `team ${m.b.teamId}`,
         entries[m.key]?.subAName ?? "", entries[m.key]?.subBName ?? ""]
          .join(" ").toLowerCase().includes(q))
    : matches;

  async function changeNine(n: Nine) {
    if (n === nine) return;
    if (done > 0 && !confirm(
      `${done} card(s) are already entered on the ${nine} nine. Switching the week to the ${n} nine does not re-figure them — each saved card keeps the nine it was entered on. Switch anyway?`,
    )) return;
    setNine(n);
    try { await setNineAction(week.id, n); } catch (e) { setError(String((e as Error).message)); }
  }

  return (
    <div className="pb-24">
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-xl border border-line" role="group" aria-label="Nine played">
          {(["front", "back"] as Nine[]).map((n) => (
            <button key={n} onClick={() => changeNine(n)}
              className={`min-h-[44px] px-4 text-sm font-semibold capitalize ${nine === n ? "bg-sunset-500 text-white" : "bg-surface text-ink2"}`}>
              {n} nine
            </button>
          ))}
        </div>
        <span className="text-sm text-ink2">
          {nine === "front" ? "Holes 1–9" : "Holes 10–18"} · par 35
          {!week.nineChosen && done === 0 ? " · alternated from last week" : ""}
        </span>
        <span className="ml-auto rounded-full bg-surface2 px-3 py-1.5 text-sm font-bold">
          {done}/{matches.length} in
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface2">
        <div className="h-full bg-fairway-500 transition-all"
             style={{ width: matches.length ? `${(done / matches.length) * 100}%` : "0%" }} />
      </div>
      {error && <p className="mt-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm">{error}</p>}

      {pairings.length === 0 ? (
        <PairingPicker week={week} onSaved={(p) => setPairings(p)} />
      ) : (
        <>
          <div className="mt-4 flex gap-2">
            {(["cards", "check"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)}
                className={`min-h-[44px] flex-1 rounded-xl border text-sm font-semibold ${view === v ? "border-sunset-500 bg-sunset-500/15 text-accent" : "border-line bg-surface text-ink2"}`}>
                {v === "cards" ? "Cards" : `Finish & check${done < matches.length ? ` (${matches.length - done} missing)` : " ✓"}`}
              </button>
            ))}
          </div>

          {view === "check" ? (
            <CheckScreen week={week} matches={matches} entries={entries}
              onOpen={(k) => { setView("cards"); setOpenKey(k); setQuery(""); }} />
          ) : (
            <>
              <input value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to a name or team…"
                className="mt-3 min-h-[48px] w-full rounded-xl border border-line bg-surface px-4 text-base outline-none focus:border-sunset-400" />
              <div className="mt-3 space-y-2">
                {visible.map((m) => {
                  const e = entries[m.key];
                  const open = openKey === m.key;
                  return (
                    <div key={m.key} className={`overflow-hidden rounded-2xl border ${e ? "border-fairway-500/40" : "border-line"} bg-surface/40`}>
                      <button onClick={() => setOpenKey(open ? null : m.key)}
                        className="flex min-h-[56px] w-full items-center gap-3 px-3 py-2 text-left">
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${e ? "bg-fairway-500 text-white" : "bg-surface2 text-ink2"}`}>
                          {e ? "✓" : m.slot}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">
                            {e?.subAName ?? m.a.name} <span className="font-normal text-ink3">vs</span> {e?.subBName ?? m.b.name}
                          </span>
                          <span className="block text-xs text-ink2">
                            {m.slot} match · {m.a.teamName} v {m.b.teamName}
                            {m.pairing.note ? ` · ${m.pairing.note}` : ""}
                            {e?.manual ? " · manual" : e && e.kind !== "normal" ? ` · ${e.kind.replace(/-[ab]$/, "")}` : ""}
                          </span>
                        </span>
                        {e && (
                          <span className="shrink-0 text-right">
                            <span className="block font-mono text-sm font-bold">{fmt(e.teamPointsA)} – {fmt(e.teamPointsB)}</span>
                            <span className="block text-[11px] text-ink2">{e.strokesA ?? "—"} / {e.strokesB ?? "—"} strokes</span>
                          </span>
                        )}
                      </button>
                      {open && (
                        <MatchEditor key={`${m.key}-${e ? "saved" : "new"}`} week={week} match={m}
                          nine={e?.nine ?? nine} saved={e}
                          onSaved={(s) => { setEntries((x) => ({ ...x, [s.matchKey]: s })); setOpenKey(null); }}
                          onDeleted={() => {
                            setEntries((x) => { const y = { ...x }; delete y[m.key]; return y; });
                            setOpenKey(null);
                          }} />
                      )}
                    </div>
                  );
                })}
                {visible.length === 0 && <p className="py-8 text-center text-sm text-ink2">No card matches “{query}”.</p>}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function PairingPicker({ week, onSaved }: { week: FastWeek; onSaved: (p: Pairing[]) => void }) {
  const [pairs, setPairs] = useState<{ teamA: number; teamB: number }[]>(
    () => Array.from({ length: Math.floor(week.teams.length / 2) }, (_, i) => ({
      teamA: week.teams[i * 2]?.id ?? 0, teamB: week.teams[i * 2 + 1]?.id ?? 0,
    })),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-5 rounded-2xl border border-line bg-surface/40 p-4">
      <h2 className="font-semibold">Who plays who tonight?</h2>
      <p className="mt-1 text-sm text-ink2">
        This week has no scheduled matchups (position round / fun night). Pair the teams
        as they went off — it is saved with the week.
      </p>
      <div className="mt-4 space-y-2">
        {pairs.map((p, i) => (
          <div key={i} className="flex items-center gap-2">
            {(["teamA", "teamB"] as const).map((side, j) => (
              <span key={side} className="flex flex-1 items-center gap-2">
                {j === 1 && <span className="text-xs text-ink3">v</span>}
                <select value={p[side]} aria-label={`Pairing ${i + 1} ${side}`}
                  onChange={(e) => setPairs((x) => x.map((y, k) => k === i ? { ...y, [side]: Number(e.target.value) } : y))}
                  className="min-h-[48px] w-full rounded-xl border border-line bg-page px-3">
                  {week.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </span>
            ))}
          </div>
        ))}
      </div>
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      <button disabled={busy} onClick={async () => {
          setBusy(true); setError(null);
          try {
            await setPairingsAction(week.id, pairs);
            onSaved(pairs.map((p) => ({ ...p, note: null })));
          } catch (e) { setError(String((e as Error).message)); }
          setBusy(false);
        }}
        className="mt-4 min-h-[52px] w-full rounded-xl bg-sunset-500 font-bold text-white disabled:opacity-50">
        Save pairings & start entering
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function MatchEditor({ week, match, nine, saved, onSaved, onDeleted }: {
  week: FastWeek; match: Match; nine: Nine; saved?: SavedMatch;
  onSaved: (s: SavedMatch) => void; onDeleted: () => void;
}) {
  const [kind, setKind] = useState<MatchKind>(saved?.kind ?? "normal");
  const [holesA, setHolesA] = useState<HoleScore[]>(saved?.holesA ?? empty9());
  const [holesB, setHolesB] = useState<HoleScore[]>(saved?.holesB ?? empty9());
  const [hcpA, setHcpA] = useState(String(saved?.handicapA ?? match.a.handicap ?? ""));
  const [hcpB, setHcpB] = useState(String(saved?.handicapB ?? match.b.handicap ?? ""));
  const [subA, setSubA] = useState<number | null>(saved?.subAId ?? null);
  const [subB, setSubB] = useState<number | null>(saved?.subBId ?? null);
  const [manual, setManual] = useState(Boolean(saved?.manual));
  const [man, setMan] = useState({
    strokesA: String(saved?.strokesA ?? ""), strokesB: String(saved?.strokesB ?? ""),
    pointsA: String(saved?.pointsA ?? ""), pointsB: String(saved?.pointsB ?? ""),
    teamA: String(saved?.teamPointsA ?? ""), teamB: String(saved?.teamPointsB ?? ""),
  });
  const [active, setActive] = useState<{ side: "a" | "b"; i: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameA = week.subs.find((s) => s.id === subA)?.name ?? saved?.subAName ?? match.a.name;
  const nameB = week.subs.find((s) => s.id === subB)?.name ?? saved?.subBName ?? match.b.name;
  const hA = Number(hcpA), hB = Number(hcpB);
  const hcpOk = hcpA.trim() !== "" && hcpB.trim() !== "" && Number.isFinite(hA) && Number.isFinite(hB);
  const result = hcpOk
    ? scoreMatch({ nine, kind, holesA, holesB, handicapA: hA, handicapB: hB })
    : null;
  const missingA = kind === "absent-a" || kind === "forfeit-a";
  const missingB = kind === "absent-b" || kind === "forfeit-b";

  function setHole(side: "a" | "b", i: number, v: HoleScore) {
    (side === "a" ? setHolesA : setHolesB)((h) => h.map((x, k) => (k === i ? v : x)));
  }
  function advance(side: "a" | "b", i: number) {
    if (i < 8) setActive({ side, i: i + 1 });
    else if (side === "a" && !missingB) setActive({ side: "b", i: 0 });
    else setActive(null);
  }
  function pickSub(side: "a" | "b", id: number | null) {
    const sub = week.subs.find((s) => s.id === id);
    if (side === "a") { setSubA(id); setHcpA(String(sub ? sub.handicap ?? "" : match.a.handicap ?? "")); }
    else { setSubB(id); setHcpB(String(sub ? sub.handicap ?? "" : match.b.handicap ?? "")); }
  }

  const kindOptions: { v: MatchKind; label: string }[] = [
    { v: "normal", label: "Played" },
    { v: "rainout", label: "Rainout" },
    { v: "absent-a", label: `${match.a.name.split(" ")[0]} absent` },
    { v: "absent-b", label: `${match.b.name.split(" ")[0]} absent` },
    { v: "forfeit-a", label: `${match.a.name.split(" ")[0]} forfeit` },
    { v: "forfeit-b", label: `${match.b.name.split(" ")[0]} forfeit` },
    { v: "incomplete-a", label: `${match.a.name.split(" ")[0]} didn't finish` },
    { v: "incomplete-b", label: `${match.b.name.split(" ")[0]} didn't finish` },
  ];

  const row = (side: "a" | "b", holes: HoleScore[], missing: boolean) => (
    <div className="grid grid-cols-9 gap-1">
      {holes.map((v, i) => {
        const dots = result ? (side === "a" ? result.holes[i].strokesA : result.holes[i].strokesB) : 0;
        const isActive = active?.side === side && active.i === i;
        return (
          <button key={i} disabled={missing}
            onClick={() => setActive(isActive ? null : { side, i })}
            aria-label={`${side === "a" ? nameA : nameB} hole ${COURSE[nine][i].hole}`}
            className={`relative flex min-h-[52px] flex-col items-center justify-center rounded-lg border text-lg font-bold ${
              isActive ? "border-sunset-500 bg-sunset-500/20" : "border-line bg-page"
            } ${missing ? "opacity-30" : ""} ${v != null && (v <= 1 || v >= 12) ? "text-red-400" : ""}`}>
            {dots > 0 && <span className="absolute top-0.5 text-[10px] leading-none text-accent">{"●".repeat(dots)}</span>}
            {missing ? "—" : v ?? ""}
          </button>
        );
      })}
    </div>
  );

  const playerHead = (side: "a" | "b") => {
    const p = side === "a" ? match.a : match.b;
    const sub = side === "a" ? subA : subB;
    return (
      <div className="mb-1 mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold">{side === "a" ? nameA : nameB}</span>
        <span className="text-xs text-ink2">{p.teamName}{sub ? ` · subbing for ${p.name}` : ""}</span>
        <label className="ml-auto flex items-center gap-1 text-xs text-ink2">
          Hcp
          <input inputMode="numeric" value={side === "a" ? hcpA : hcpB} aria-label={`${p.name} handicap`}
            onChange={(e) => (side === "a" ? setHcpA : setHcpB)(e.target.value)}
            className="min-h-[36px] w-14 rounded-lg border border-line bg-page px-2 text-center text-sm font-bold" />
        </label>
        <select value={sub ?? ""} aria-label={`Sub for ${p.name}`}
          onChange={(e) => pickSub(side, e.target.value ? Number(e.target.value) : null)}
          className="min-h-[36px] max-w-[150px] rounded-lg border border-line bg-page px-2 text-xs">
          <option value="">No sub</option>
          {week.subs.map((s) => <option key={s.id} value={s.id}>Sub: {s.name}</option>)}
        </select>
      </div>
    );
  };

  return (
    <div className="border-t border-line px-3 pb-4 pt-2">
      <div className="flex flex-wrap gap-1.5">
        {kindOptions.map((o) => (
          <button key={o.v} onClick={() => { setKind(o.v); setActive(null); }}
            className={`min-h-[40px] rounded-full border px-3 text-xs font-semibold ${kind === o.v ? "border-sunset-500 bg-sunset-500 text-white" : "border-line bg-surface text-ink2"}`}>
            {o.label}
          </button>
        ))}
        <button onClick={() => setManual((m) => !m)}
          className={`min-h-[40px] rounded-full border px-3 text-xs font-semibold ${manual ? "border-red-500 bg-red-500/15 text-red-400" : "border-line bg-surface text-ink2"}`}>
          Manual override
        </button>
      </div>

      {!hcpOk && !manual && (
        <p className="mt-3 rounded-lg border border-sunset-500/40 bg-sunset-500/10 px-3 py-2 text-sm">
          No handicap on file for {hcpA.trim() === "" ? nameA : nameB} — type one above
          (a sub&apos;s is remembered; roster men are set in Admin → Handicaps).
        </p>
      )}

      {manual ? (
        <div className="mt-3 rounded-xl border border-red-500/30 bg-red-500/5 p-3">
          <p className="text-xs text-ink2">Weird card only. Nothing is figured — exactly what you type is posted, marked manual.</p>
          {([["A", nameA], ["B", nameB]] as const).map(([s, name]) => (
            <div key={s} className="mt-3">
              <p className="text-sm font-bold">{name}</p>
              <div className="mt-1 grid grid-cols-3 gap-2">
                {([["strokes", "Strokes"], ["points", "Points"], ["team", "Team pts"]] as const).map(([f, label]) => {
                  const k = `${f}${s}` as keyof typeof man;
                  return (
                    <label key={f} className="text-[11px] text-ink2">{label}
                      <input inputMode="decimal" value={man[k]}
                        onChange={(e) => setMan((m) => ({ ...m, [k]: e.target.value }))}
                        className="mt-0.5 min-h-[48px] w-full rounded-lg border border-line bg-page px-2 text-base font-bold" />
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-9 gap-1 text-center">
            {COURSE[nine].map((h) => (
              <div key={h.hole}>
                <div className="text-xs font-bold">{h.hole}</div>
                <div className="text-[10px] text-ink3">par {h.par}</div>
              </div>
            ))}
          </div>
          {playerHead("a")}{row("a", holesA, missingA)}
          {playerHead("b")}{row("b", holesB, missingB)}
          {result && (
            <div className="mt-1.5 grid grid-cols-9 gap-1 text-center" aria-label="Net hole results">
              {result.holes.map((h) => (
                <div key={h.hole} className={`rounded py-1 text-[11px] font-bold ${
                  h.winner === "a" ? "bg-fairway-500/20 text-fairway-400"
                  : h.winner === "b" ? "bg-sunset-500/20 text-accent"
                  : h.winner === "halved" ? "bg-surface2 text-ink2" : "text-ink3"}`}>
                  {h.winner === "a" ? "▲" : h.winner === "b" ? "▼" : h.winner === "halved" ? "½" : "·"}
                </div>
              ))}
            </div>
          )}
          <p className="mt-1 text-[11px] text-ink3">● = handicap stroke · ▲ {nameA.split(" ")[0]} · ▼ {nameB.split(" ")[0]} · ½ halved</p>

          {active && (
            <div className="sticky bottom-2 z-10 mt-3 rounded-2xl border border-line bg-page/95 p-2 shadow-xl backdrop-blur">
              <p className="px-1 pb-1.5 text-xs font-semibold text-ink2">
                {active.side === "a" ? nameA : nameB} · hole {COURSE[nine][active.i].hole} (par {COURSE[nine][active.i].par})
              </p>
              <div className="grid grid-cols-6 gap-1.5">
                {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 1, 12].map((n) => (
                  <button key={n} onClick={() => { setHole(active.side, active.i, n); advance(active.side, active.i); }}
                    className={`min-h-[56px] rounded-xl text-xl font-bold ${n === COURSE[nine][active.i].par ? "bg-fairway-500/25" : "bg-surface2"} active:bg-sunset-500 active:text-white`}>
                    {n}
                  </button>
                ))}
                <button onClick={() => { const v = Number(prompt("Strokes on this hole?", "13")); if (Number.isFinite(v) && v > 0) { setHole(active.side, active.i, Math.round(v)); advance(active.side, active.i); } }}
                  className="min-h-[56px] rounded-xl bg-surface2 text-sm font-bold">13+</button>
                <button onClick={() => advance(active.side, active.i)}
                  className="min-h-[56px] rounded-xl bg-surface2 text-sm font-bold">Skip</button>
                <button onClick={() => setHole(active.side, active.i, null)}
                  className="min-h-[56px] rounded-xl bg-surface2 text-sm font-bold">Clear</button>
                <button onClick={() => setActive(null)}
                  className="col-span-3 min-h-[56px] rounded-xl bg-sunset-500 text-sm font-bold text-white">Done</button>
              </div>
            </div>
          )}
        </>
      )}

      {result && !manual && (
        <div className="mt-3 flex items-center justify-between rounded-xl bg-surface2 px-4 py-3">
          <div className="text-sm">
            <span className="font-bold">{nameA.split(" ")[0]} {fmt(result.teamPointsA)}</span>
            <span className="text-ink3"> — </span>
            <span className="font-bold">{fmt(result.teamPointsB)} {nameB.split(" ")[0]}</span>
            <span className="block text-[11px] text-ink2">
              {result.strokesGiven === 0 ? "Level match"
                : result.strokesGiven > 0 ? `${nameB.split(" ")[0]} gets ${result.strokesGiven}`
                : `${nameA.split(" ")[0]} gets ${-result.strokesGiven}`}
              {" · "}{result.strokesA ?? `${result.holesPlayedA} holes`} / {result.strokesB ?? `${result.holesPlayedB} holes`}
              {(missingA || missingB) ? " · Rule 9" : ""}
            </span>
          </div>
          <span className={`text-xs font-bold ${result.complete ? "text-fairway-400" : "text-ink2"}`}>
            {result.complete ? "Card complete" : "Keep going"}
          </span>
        </div>
      )}
      {result?.warnings.map((w) => <p key={w} className="mt-2 text-xs text-red-400">⚠ {w}</p>)}
      {error && <p className="mt-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm">{error}</p>}

      <div className="mt-3 flex gap-2">
        <button disabled={busy || (!manual && !result?.complete)}
          onClick={async () => {
            setBusy(true); setError(null);
            try {
              const s = await saveMatchAction({
                weekId: week.id, slot: match.slot, teamA: match.pairing.teamA, teamB: match.pairing.teamB,
                playerA: match.a.id, playerB: match.b.id, nine, kind, manual,
                handicapA: hcpOk ? hA : 0, handicapB: hcpOk ? hB : 0,
                subAId: subA, subBId: subB,
                subAName: subA ? nameA : null, subBName: subB ? nameB : null,
                holesA, holesB,
                manualStrokesA: man.strokesA ? Number(man.strokesA) : null,
                manualStrokesB: man.strokesB ? Number(man.strokesB) : null,
                manualPointsA: Number(man.pointsA || 0), manualPointsB: Number(man.pointsB || 0),
                manualTeamPointsA: man.teamA ? Number(man.teamA) : Number(man.pointsA || 0),
                manualTeamPointsB: man.teamB ? Number(man.teamB) : Number(man.pointsB || 0),
              });
              onSaved(s);
            } catch (e) { setError(String((e as Error).message)); }
            setBusy(false);
          }}
          className="min-h-[56px] flex-1 rounded-xl bg-fairway-600 text-base font-bold text-white disabled:opacity-40">
          {busy ? "Saving…" : saved ? "Save correction" : "Save card"}
        </button>
        {saved && (
          <button disabled={busy} onClick={async () => {
              if (!confirm("Delete this card? Its points come off the standings.")) return;
              setBusy(true);
              try { await deleteMatchAction(week.id, match.key); onDeleted(); }
              catch (e) { setError(String((e as Error).message)); }
              setBusy(false);
            }}
            className="min-h-[56px] rounded-xl border border-red-500/40 px-4 text-sm font-semibold text-red-400">
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function CheckScreen({ week, matches, entries, onOpen }: {
  week: FastWeek; matches: Match[]; entries: Record<string, SavedMatch>;
  onOpen: (k: string) => void;
}) {
  const [fifty, setFifty] = useState(week.fiftyFifty ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const missing = matches.filter((m) => !entries[m.key]);

  const rounds: { name: string; strokes: number }[] = [];
  const teamPts = new Map<number, number>();
  const warnings: { key: string; text: string }[] = [];
  for (const m of matches) {
    const e = entries[m.key];
    if (!e) continue;
    if (e.strokesA != null) rounds.push({ name: e.subAName ?? m.a.name, strokes: e.strokesA });
    if (e.strokesB != null) rounds.push({ name: e.subBName ?? m.b.name, strokes: e.strokesB });
    teamPts.set(e.teamA, (teamPts.get(e.teamA) ?? 0) + e.teamPointsA);
    teamPts.set(e.teamB, (teamPts.get(e.teamB) ?? 0) + e.teamPointsB);
    if (!e.manual && e.handicapA != null && e.handicapB != null) {
      const r = scoreMatch({ nine: e.nine, kind: e.kind, holesA: e.holesA, holesB: e.holesB,
        handicapA: e.handicapA, handicapB: e.handicapB });
      for (const w of r.warnings)
        warnings.push({ key: m.key, text: `${m.slot} ${m.a.teamName} v ${m.b.teamName}: ${w.replace("First player", e.subAName ?? m.a.name).replace("Second player", e.subBName ?? m.b.name)}` });
    }
    for (const [name, s] of [[e.subAName ?? m.a.name, e.strokesA], [e.subBName ?? m.b.name, e.strokesB]] as const)
      if (s != null && (s < 30 || s > 65))
        warnings.push({ key: m.key, text: `${name} shot ${s} for nine — check the card.` });
    if (e.manual) warnings.push({ key: m.key, text: `${m.slot} ${m.a.teamName} v ${m.b.teamName} was a manual override.` });
  }
  const low = rounds.length ? Math.min(...rounds.map((r) => r.strokes)) : null;
  const lowText = low == null ? null
    : rounds.filter((r) => r.strokes === low).map((r) => `${r.name} — ${low}`).join(" · ");

  return (
    <div className="mt-4 space-y-4">
      <section className="rounded-2xl border border-line bg-surface/40 p-4">
        <h2 className="font-bold">{missing.length ? `${missing.length} card(s) still missing` : "Every card is in ✓"}</h2>
        {missing.map((m) => (
          <button key={m.key} onClick={() => onOpen(m.key)}
            className="mt-2 flex min-h-[48px] w-full items-center justify-between rounded-xl bg-surface2 px-3 text-left text-sm">
            <span>{m.slot} · {m.a.name} vs {m.b.name}</span><span className="font-bold text-accent">Enter →</span>
          </button>
        ))}
      </section>

      {warnings.length > 0 && (
        <section className="rounded-2xl border border-sunset-500/40 bg-sunset-500/5 p-4">
          <h2 className="font-bold">Worth a second look</h2>
          {warnings.map((w, i) => (
            <button key={i} onClick={() => onOpen(w.key)} className="mt-2 block w-full text-left text-sm text-ink2">
              ⚠ {w.text}
            </button>
          ))}
        </section>
      )}

      <section className="rounded-2xl border border-line bg-surface/40 p-4">
        <h2 className="font-bold">Team points tonight</h2>
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          {week.teams.map((t) => (
            <div key={t.id} className="flex justify-between border-b border-line/60 py-1">
              <span>{t.name}</span>
              <span className="font-mono font-bold">{teamPts.has(t.id) ? fmt(teamPts.get(t.id)!) : "—"}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-ink3">A full team night is 40 points in play. Rule 9 absent nights can total 9.5 a match.</p>
      </section>

      <section className="rounded-2xl border border-line bg-surface/40 p-4">
        <h2 className="font-bold">Night recap</h2>
        <p className="mt-2 text-sm"><span className="text-ink2">Low score (figured for you):</span>{" "}
          <span className="font-bold">{lowText ?? "no full rounds yet"}</span></p>
        <label className="mt-3 block text-sm text-ink2">50/50 winner
          <input value={fifty} onChange={(e) => setFifty(e.target.value)} placeholder="e.g. Phil Levine — $125"
            className="mt-1 min-h-[52px] w-full rounded-xl border border-line bg-page px-3 text-base" />
        </label>
        {msg && <p className="mt-2 text-sm text-fairway-400">{msg}</p>}
        <button onClick={async () => {
            try { await saveRecapAction(week.id, lowText, fifty.trim() || null); setMsg("Recap saved. Standings and results are already live."); }
            catch (e) { setMsg(String((e as Error).message)); }
          }}
          className="mt-3 min-h-[56px] w-full rounded-xl bg-sunset-500 font-bold text-white">
          Save recap — night done
        </button>
        <p className="mt-2 text-[11px] text-ink3">Cards post to the public standings as you save them; there is no separate publish step.</p>
      </section>
    </div>
  );
}
