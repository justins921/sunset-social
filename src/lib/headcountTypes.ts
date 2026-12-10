export const HC_STATUSES = [
  { v: "in", label: "In", short: "In" },
  { v: "in_conditional", label: "In, conditional", short: "In*" },
  { v: "sub_only", label: "Sub only", short: "Sub" },
  { v: "out", label: "Out", short: "Out" },
  { v: "unsure", label: "Unsure", short: "?" },
  { v: "no_reply", label: "No reply yet", short: "—" },
  { v: "bounced", label: "Email bounced", short: "Bounce" },
  { v: "not_emailed", label: "Not emailed", short: "No email" },
] as const;
export type HcStatus = (typeof HC_STATUSES)[number]["v"];

export const HC_SOURCES = [
  { v: "email", label: "Email reply" },
  { v: "in_person", label: "Told Justin in person" },
  { v: "text", label: "Text" },
  { v: "phone", label: "Phone" },
  { v: "other", label: "Other" },
] as const;

export type HcPerson = {
  season: number; personKey: string; name: string;
  kind: "roster" | "sub" | "new";
  playerId: number | null; subId: number | null;
  teamName: string | null; slot: string | null;
  status: HcStatus; replyDate: string | null; source: string | null;
  note: string | null; phone: string | null; email: string | null;
  suggestedBy: string | null;
};

/** Map whatever an import file calls a status onto ours. */
export function normalizeStatus(raw: unknown): HcStatus | null {
  const s = String(raw ?? "").toLowerCase().trim().replace(/[\s-]+/g, "_");
  if (["in", "yes", "playing", "returning", "1", "confirmed"].includes(s)) return "in";
  if (["sub_only", "sub", "substitute", "2"].includes(s)) return "sub_only";
  if (["out", "no", "not_returning", "declined", "3"].includes(s)) return "out";
  if (["unsure", "maybe", "undecided", "4"].includes(s)) return "unsure";
  if (["no_reply", "no_reply_yet", "none", "waiting", "unknown", ""].includes(s)) return "no_reply";
  if (["not_emailed", "not_contacted", "no_email"].includes(s)) return "not_emailed";
  if (["in_conditional", "conditional", "in_if"].includes(s)) return "in_conditional";
  if (["bounced", "bounce", "undeliverable"].includes(s)) return "bounced";
  // The secretary who sent the email is in unless he says otherwise; the
  // imported note says plainly that this is not an email reply.
  if (s === "sender") return "in";
  return null;
}
