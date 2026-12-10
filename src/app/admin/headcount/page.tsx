import { redirect } from "next/navigation";
import Link from "next/link";
import { adminConfigured, isAuthed } from "@/lib/auth";
import { hasDb } from "@/lib/db";
import { getHeadcount } from "@/lib/headcount";
import { getRoster } from "@/lib/queries";
import { Headcount } from "./Headcount";

export const dynamic = "force-dynamic";
export const metadata = { title: "Head count" };

export default async function HeadcountPage({
  searchParams,
}: { searchParams: { season?: string } }) {
  if (!adminConfigured() || !isAuthed()) redirect("/admin/login");
  if (!hasDb()) redirect("/admin");
  const now = new Date();
  // From September on, the head count is for next season.
  const fallback = now.getMonth() >= 8 ? now.getFullYear() + 1 : now.getFullYear();
  const season = Number(searchParams.season) || fallback;
  const [people, roster] = await Promise.all([getHeadcount(season), getRoster()]);
  const spots = roster.teams.reduce((s, t) => s + t.players.length, 0) || 40;

  return (
    <div className="mx-auto max-w-2xl px-3 py-6 sm:px-6">
      <div className="flex items-center justify-between">
        <Link href="/admin" className="text-sm text-ink2 hover:text-accent">← Secretary tools</Link>
        <span className="flex gap-2 text-sm">
          {[season - 1, season, season + 1].map((y) => (
            <Link key={y} href={`/admin/headcount?season=${y}`}
              className={y === season ? "font-bold text-accent" : "text-ink3 hover:text-accent"}>{y}</Link>
          ))}
        </span>
      </div>
      <h1 className="mt-2 text-2xl font-bold tracking-tight">{season} head count</h1>
      <p className="mt-1 text-sm text-ink2">
        One tap marks a man off and saves it. {spots} roster spots
        ({roster.teams.length} teams × {roster.teams[0]?.players.length ?? 4}).
      </p>
      <Headcount season={season} initial={people} spots={spots} />
    </div>
  );
}
