"use server";

import { isAuthed } from "@/lib/auth";
import {
  addHeadcountPerson, importHeadcount, removeHeadcountPerson, updateHeadcountPerson,
} from "@/lib/headcount";
import type { HcPerson, HcStatus } from "@/lib/headcountTypes";

function guard() {
  if (!isAuthed()) throw new Error("Signed out — sign in again.");
}

export async function updatePersonAction(
  season: number, personKey: string,
  patch: Partial<Pick<HcPerson, "status" | "replyDate" | "source" | "note" | "phone" | "email" | "name">>,
) {
  guard();
  return updateHeadcountPerson(season, personKey, patch);
}
export async function addPersonAction(season: number, input: {
  name: string; phone: string | null; email: string | null;
  suggestedBy: string | null; status: HcStatus; note: string | null;
}) {
  guard();
  if (!input.name.trim()) throw new Error("He needs a name.");
  return addHeadcountPerson(season, { ...input, name: input.name.trim() });
}
export async function removePersonAction(season: number, personKey: string) {
  guard();
  await removeHeadcountPerson(season, personKey);
}
export async function importHeadcountAction(season: number, json: string) {
  guard();
  let data: unknown;
  try { data = JSON.parse(json); } catch { throw new Error("That is not valid JSON."); }
  return importHeadcount(season, data);
}
