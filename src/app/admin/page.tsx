import { redirect } from "next/navigation";
import Link from "next/link";
import { adminConfigured, isAuthed } from "@/lib/auth";
import { hasDb } from "@/lib/db";
import { getAdminWeeks } from "@/lib/queries";
import { logoutAction } from "@/app/admin/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

export default async function AdminDashboard() {
  if (!adminConfigured() || !isAuthed()) redirect("/admin/login");

  const dbReady = hasDb();
  const weeks = dbReady ? await getAdminWeeks() : [];

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">
            Secretary tools
          </p>
          <h1 className="text-2xl font-bold tracking-tight">Secretary tools</h1>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/" className="text-sm text-ink2 hover:text-accent">
            View site
          </Link>
          <form action={logoutAction}>
            <button className="rounded-lg border border-line px-3 py-1.5 text-sm text-ink2 hover:bg-surface2">
              Sign out
            </button>
          </form>
        </div>
      </div>

      {dbReady && (
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {[
            { href: "/admin/roster", title: "Teams & roster", sub: "Players, subs, new season" },
            { href: "/admin/draft", title: "Draft board", sub: "Rank golfers, seed teams" },
            { href: "/admin/schedule", title: "Schedule", sub: "Weeks, matchups, generator" },
            { href: "/admin/treasury", title: "Treasury", sub: "Dues, ledger, balance" },
            { href: "/admin/banquet", title: "Banquet", sub: "Year-end script & awards" },
            { href: "/admin/minutes", title: "Minutes", sub: "Meetings & attendance" },
            { href: "/admin/seasons", title: "Season archive", sub: "Past seasons, saved in full" },
            { href: "/admin/headcount", title: "Head count", sub: "Who is in, out, or still to chase" },
            { href: "/admin/handicaps", title: "Handicaps", sub: "Rule 10 starting handicaps" },
          ].map((c) => (
            <Link
              key={c.href}
              href={c.href}
              className="rounded-2xl border border-line bg-surface/40 p-4 hover:border-sunset-500/40"
            >
              <p className="font-semibold">{c.title}</p>
              <p className="mt-1 text-sm text-ink2">{c.sub}</p>
            </Link>
          ))}
        </div>
      )}

      {dbReady && (
        <h2 className="mt-8 text-lg font-semibold">Weekly score entry</h2>
      )}

      {!dbReady ? (
        <div className="mt-8 rounded-2xl border border-sunset-500/30 bg-sunset-500/10 p-6 text-sm text-ink">
          <p className="font-semibold text-accent">Connect a database</p>
          <p className="mt-2">
            No Postgres connection was found. In Vercel, add a Postgres store to
            this project (Storage → Create → Postgres) and redeploy. The tables
            and current standings seed themselves automatically on first load.
          </p>
        </div>
      ) : (
        <>
          <p className="mt-6 text-sm text-ink2">
            Pick a week and enter the paper cards hole by hole — handicaps and
            every point are figured for you, and each card saves on its own. Points
            add to the season totals and appear on the public{" "}
            <Link href="/results" className="text-accent hover:underline">
              results
            </Link>{" "}
            and{" "}
            <Link href="/standings" className="text-accent hover:underline">
              standings
            </Link>{" "}
            pages.
          </p>

          <div className="mt-6 overflow-hidden rounded-2xl border border-line">
            <table className="w-full text-sm">
              <thead className="bg-surface2 text-left text-xs uppercase tracking-wider text-ink2">
                <tr>
                  <th className="px-4 py-3">Week</th>
                  <th className="px-4 py-3">Note</th>
                  <th className="px-4 py-3 text-center">Scores</th>
                  <th className="px-4 py-3 text-center">Recap</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {weeks.map((w) => (
                  <tr key={w.id} className="hover:bg-surface2">
                    <td className="px-4 py-3 font-semibold">
                      {w.label}
                      {!w.entryOpen && (
                        <span className="ml-2 rounded bg-surface2 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-ink2">
                          Baseline
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink2">{w.note ?? "—"}</td>
                    <td className="px-4 py-3 text-center font-mono">
                      {w.resultCount > 0 ? w.resultCount : "—"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {w.hasRecap ? "✓" : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/week/${w.id}/fast`}
                        className="rounded-lg bg-sunset-500/20 px-3 py-1.5 text-accent hover:bg-sunset-500/30"
                      >
                        Enter
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 rounded-xl border border-line bg-surface/40 p-4 text-xs text-ink2">
            <p>
              Standings are the running sum of every week&apos;s points. The
              public &ldquo;as of&rdquo; date follows the last night you enter
              scores for, so just add each new night going forward.{" "}
              <span className="font-semibold text-ink2">Team points</span>{" "}
              are entered per team (they aren&apos;t the sum of the four players —
              absent players still earn team points), alongside each golfer&apos;s
              strokes and points.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
