import { redirect } from "next/navigation";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { adminConfigured, isAuthed } from "@/lib/auth";
import { hasDb } from "@/lib/db";
import { getHandicapRows, saveHandicapRow } from "@/lib/fastEntry";

export const dynamic = "force-dynamic";
export const metadata = { title: "Handicaps" };

async function saveRow(formData: FormData) {
  "use server";
  if (!isAuthed()) redirect("/admin/login");
  const id = Number(formData.get("id"));
  const scores = String(formData.get("prior") ?? "")
    .split(/[^0-9]+/).filter(Boolean).map(Number).filter((n) => n > 0).slice(0, 4);
  const start = String(formData.get("starting") ?? "").trim();
  await saveHandicapRow(id, scores, start === "" ? null : Number(start));
  revalidatePath("/admin/handicaps");
}

export default async function HandicapsPage() {
  if (!adminConfigured() || !isAuthed()) redirect("/admin/login");
  if (!hasDb()) redirect("/admin");
  const rows = await getHandicapRows();
  return (
    <div className="mx-auto max-w-3xl px-3 py-6 sm:px-6">
      <Link href="/admin" className="text-sm text-ink2 hover:text-accent">← Secretary tools</Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight">Starting handicaps</h1>
      <p className="mt-2 text-sm text-ink2">
        Rule 10: week 1 uses last year&apos;s average, dropping off a week at a time.
        Starting a new season fills each man&apos;s last four played rounds in here
        automatically. Check them after the draft — history follows the team/slot
        spot, so a man who changed teams needs his scores moved by hand. A brand-new
        man gets a starting handicap instead.
      </p>
      <div className="mt-5 space-y-2">
        {rows.map((r) => (
          <form key={r.id} action={saveRow}
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface/40 p-3">
            <input type="hidden" name="id" value={r.id} />
            <div className="min-w-[150px] flex-1">
              <p className="text-sm font-bold">{r.name}</p>
              <p className="text-xs text-ink2">{r.teamName} · {r.slot} · going in:{" "}
                <span className="font-bold text-accent">{r.current ?? "none"}</span></p>
            </div>
            <label className="text-[11px] text-ink2">Last season, newest first
              <input name="prior" defaultValue={r.priorScores.join(", ")} placeholder="44, 42, 45, 43"
                className="mt-0.5 min-h-[44px] w-36 rounded-lg border border-line bg-page px-2 text-sm" />
            </label>
            <label className="text-[11px] text-ink2">Or starting hcp
              <input name="starting" inputMode="numeric" defaultValue={r.startingHandicap ?? ""}
                className="mt-0.5 min-h-[44px] w-20 rounded-lg border border-line bg-page px-2 text-sm" />
            </label>
            <button className="min-h-[44px] rounded-lg bg-sunset-500 px-4 text-sm font-bold text-white">Save</button>
          </form>
        ))}
      </div>
    </div>
  );
}
