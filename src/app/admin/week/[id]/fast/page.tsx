import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { adminConfigured, isAuthed } from "@/lib/auth";
import { hasDb } from "@/lib/db";
import { getFastWeek } from "@/lib/fastEntry";
import { FastEntry } from "./FastEntry";

export const dynamic = "force-dynamic";
export const metadata = { title: "Enter cards" };

export default async function FastWeekPage({ params }: { params: { id: string } }) {
  if (!adminConfigured() || !isAuthed()) redirect("/admin/login");
  if (!hasDb()) redirect("/admin");
  const id = Number(params.id);
  if (!Number.isFinite(id)) notFound();
  const week = await getFastWeek(id);
  if (!week) notFound();

  return (
    <div className="mx-auto max-w-2xl px-3 py-6 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/admin" className="text-sm text-ink2 hover:text-accent">← All weeks</Link>
        <Link href={`/admin/week/${week.id}`} className="text-xs text-ink3 hover:text-accent">
          Old team-table form
        </Link>
      </div>
      <h1 className="mt-2 text-2xl font-bold tracking-tight">{week.label} — cards</h1>
      {week.note && <p className="text-sm text-accent">{week.note}</p>}
      <p className="mt-1 text-sm text-ink2">
        Tap a card, tap the hole scores off the paper. Handicaps, dots and every
        point are figured for you, and each card saves on its own.
      </p>
      <FastEntry week={week} />
    </div>
  );
}
