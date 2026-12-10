"use server";

import { revalidatePath } from "next/cache";
import { isAuthed } from "@/lib/auth";
import {
  deleteMatch, saveMatch, saveNightRecap, setWeekNine, setWeekPairings,
} from "@/lib/fastEntry";
import type { MatchSaveInput } from "@/lib/fastEntryTypes";
import type { Nine } from "@/lib/scoring";

function guard() {
  if (!isAuthed()) throw new Error("Signed out — sign in again, your entered cards are saved.");
}
function refresh() {
  for (const p of ["/", "/standings", "/results", "/teams", "/admin"]) revalidatePath(p);
}

export async function saveMatchAction(input: MatchSaveInput) {
  guard();
  const saved = await saveMatch(input);
  refresh();
  return saved;
}
export async function deleteMatchAction(weekId: number, key: string) {
  guard();
  await deleteMatch(weekId, key);
  refresh();
}
export async function setNineAction(weekId: number, nine: Nine) {
  guard();
  await setWeekNine(weekId, nine);
}
export async function setPairingsAction(weekId: number, pairs: { teamA: number; teamB: number }[]) {
  guard();
  await setWeekPairings(weekId, pairs);
  refresh();
}
export async function saveRecapAction(weekId: number, low: string | null, fifty: string | null) {
  guard();
  await saveNightRecap(weekId, low, fifty);
  refresh();
}
