import { PersonId } from "@school-os/contract";
import { expect, it } from "vitest";
import { readdressed } from "./draft.ts";

const [stays, leaves] = [PersonId.parse("staff-1"), PersonId.parse("staff-2")];
const draft = {
  body: "Lunch duty?",
  files: [],
  mentions: [stays, leaves],
  everyone: true,
  silent: true,
  poll: null,
  scheduledAt: "2026-12-11T12:00:00.000Z",
  quote: { messageId: "m1", sourceEditedAt: null, passage: "Earlier words" },
  title: "Duty",
  clientId: "first",
  audience: "old readers",
};

it("takes what was typed to new readers, without a quote or alerts they can't have", () => {
  const next = readdressed(draft, "new readers", { ids: [stays], canPublish: false });
  expect(next).toEqual({
    ...draft,
    audience: "new readers",
    quote: null,
    mentions: [stays],
    everyone: false,
    clientId: next.clientId,
  });
  // A new address is a new message, so the school doesn't take it for a retry of the first.
  expect(next.clientId).not.toBe("first");
});

it("keeps an alert to everyone where the writer may send one", () => {
  expect(readdressed(draft, "", { ids: [stays], canPublish: true }).everyone).toBe(true);
});
