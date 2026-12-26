import { ArkErrors } from "arktype";
import { describe, expect, it } from "vitest";
import { AssignmentDraft, DueDateInput } from "./assignments.ts";
import { discussionsProcedures } from "./modules/discussions.ts";
import { QuizAccommodation } from "./quizzes.ts";
import { IsoDateTime } from "./record.ts";

// Issue 523: the server compares due dates as text, so a date that isn't ISO never falls due.
const graded = discussionsProcedures.create["~orpc"].inputSchema;
/** Whether the date was refused; the fields these leave out are refused too, and don't count. */
const refused = (field: string, checked: unknown) =>
  checked instanceof ArkErrors && checked.issues.some((i) => i.path.join(".") === field);
const dateInputs: [string, (date: string) => boolean][] = [
  ["IsoDateTime", (d) => refused("", IsoDateTime(d))],
  ["AssignmentDraft.dueAt", (d) => refused("dueAt", AssignmentDraft({ dueAt: d }))],
  ["AssignmentDraft.assignedAt", (d) => refused("assignedAt", AssignmentDraft({ assignedAt: d }))],
  ["DueDateInput.dueAt", (d) => refused("dueAt", DueDateInput({ dueAt: d }))],
  ["QuizAccommodation.dueAt", (d) => refused("dueAt", QuizAccommodation({ dueAt: d }))],
  [
    "discussions.create graded.dueAt",
    (d) => refused("graded.dueAt", graded?.({ graded: { dueAt: d } })),
  ],
];

describe("date inputs", () => {
  it.each(dateInputs)("%s rejects a date that isn't ISO", (_, isRefused) => {
    expect(isRefused("zzz")).toBe(true);
    expect(isRefused(`2026-01-01T00:00${"0".repeat(30)}`)).toBe(true);
  });

  it.each(dateInputs)("%s accepts an ISO date and time", (_, isRefused) => {
    expect(isRefused("2026-03-01T23:59:00.000Z")).toBe(false);
    expect(isRefused("2026-03-01T23:59")).toBe(false);
  });
});
