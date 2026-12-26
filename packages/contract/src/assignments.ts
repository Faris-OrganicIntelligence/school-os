// Assignments (issue 128): work a teacher sets, students hand in, and the teacher grades. Each
// assignment is a gradebook line item (ADR 0005); its results are the gradebook's results.
import "./arktype.config.ts";
import { type } from "arktype";
import { HttpUrlInput } from "./formats.ts";
import { type DueDate, LineItem, Result, ResultStatus } from "./modules/gradebook.ts";
import { saysVersion, StandardIds } from "./modules/standards.ts";
import { IsoDateTime } from "./record.ts";
import { Person, PersonId, SectionId, WorkKind } from "./schemas.ts";

const id = type("string >= 1");

/** A file in the school's file storage (POST /files gives the key), or a web link. */
export const WorkAttachment = type.or(
  {
    kind: "'file'",
    key: "1 <= string <= 200",
    name: "1 <= string <= 255",
    type: "string <= 255",
  },
  {
    kind: "'link'",
    url: HttpUrlInput,
  },
);

/**
 * How students hand the work in: online here, on paper in class, not at all, by taking a quiz here,
 * or by replying to a graded discussion (issue 196).
 */
export const SubmissionMode = type("'online' | 'paper' | 'none' | 'quiz' | 'discussion'");

export const Assignment = type({
  /** The line item's description holds the instructions. */
  lineItem: LineItem,
  attachments: WorkAttachment.array(),
  submission: SubmissionMode,
  /** Held scores and comments stay hidden from students and parents until posted. */
  posted: "boolean",
});

export const Submission = type({
  lineItemId: id,
  studentId: PersonId.atLeastLength(1),
  text: "string",
  attachments: WorkAttachment.array(),
  submittedAt: IsoDateTime,
});

/** Create (no id) or edit an assignment. */
export const AssignmentDraft = type({
  "id?": id.or("undefined"),
  sectionId: SectionId.atLeastLength(1),
  categoryId: id,
  title: type("string.trim").to("1 <= string <= 200"),
  kind: WorkKind,
  description: "string <= 10000",
  dueAt: IsoDateTime,
  pointsPossible: "0 < number <= 10000",
  submission: SubmissionMode,
  attachments: WorkAttachment.array().atMostLength(10),
  /**
   * The day students and parents first see the work (issue 198). Null shows it now; an edit keeps
   * a date already past.
   */
  assignedAt: IsoDateTime.or("null").default(null),
  /**
   * The version the editor opened with. If the record changed since, the save is refused with
   * `recordChanged`. Without one, the save replaces whatever is stored.
   */
  "version?": "string <= 64 | undefined",
  /** Curriculum standards (issue 607). */
  "standardIds?": StandardIds,
  /** New work only: the unit of the class it goes into, as its last item. Add its standards yourself. */
  "unitId?": id.or("undefined"),
}).narrow(
  (value, ctx) =>
    saysVersion(value) || ctx.reject({ message: "Send the version with the standards." }),
);

/**
 * Work its teacher scheduled for a later day: hidden from students and parents, and from their
 * to-do list, calendar and grades, until that day.
 */
export const isScheduled = (lineItem: { assignedAt: string }, today: string) =>
  lineItem.assignedAt.slice(0, 10) > today;

/** Give one student a date (null goes back to the class's); the class's teachers. */
export const DueDateInput = type({
  assignmentId: id,
  studentId: PersonId.atLeastLength(1),
  dueAt: IsoDateTime.or("null"),
});

/**
 * Students' own due dates: a quiz accommodation's date (issue 201) first, then the teacher's date
 * for that student (issue 197). Pass the result to `dueAtFor`, `countedScore` and `weightedPercent`.
 */
export const ownDueDates = (
  dueDates: readonly DueDate[],
  quizzes: readonly {
    assignmentId: string;
    accommodations: readonly { studentId: PersonId; dueAt: string | null }[];
  }[],
): DueDate[] => [
  ...quizzes.flatMap((q) =>
    q.accommodations.flatMap((a) =>
      a.dueAt ? [{ lineItemId: q.assignmentId, studentId: a.studentId, dueAt: a.dueAt }] : [],
    ),
  ),
  ...dueDates,
];

/**
 * When work is due for one student: their own date (see `ownDueDates`), or the class's. Every read
 * of a due date that concerns one student (to-do, calendar, late marking, late penalty) goes
 * through here.
 */
export const dueAtFor = (
  lineItem: { id: string; dueAt: string },
  studentId: PersonId,
  dueDates: readonly DueDate[],
): string =>
  dueDates.find((d) => d.lineItemId === lineItem.id && d.studentId === studentId)?.dueAt ??
  lineItem.dueAt;

/**
 * A work event on these students' calendar, on each one's own due date (issues 197, 309): one copy
 * per date, with the students it is for, so siblings in one class each see their own day. With no
 * students (staff), the class's event, for everyone. `classToo` keeps the class's own date as well,
 * for a teacher whose child is in the class. The class-date copy keeps the event's id, or else the
 * earliest copy does. Only copies of a split event list their students; without the list, a copy
 * is for everyone it reaches.
 */
export const onOwnDueDates = <E extends { id: string; startsAt: string; endsAt: string }>(
  event: E,
  lineItem: { id: string; dueAt: string },
  studentIds: readonly PersonId[],
  dueDates: readonly DueDate[],
  classToo = false,
): { event: E; studentIds?: PersonId[] }[] => {
  if (!studentIds.length) return [{ event }];
  const classDay = lineItem.dueAt.slice(0, 10);
  const byDay = new Map<string, PersonId[]>(classToo ? [[classDay, []]] : []);
  for (const s of studentIds) {
    const day = dueAtFor(lineItem, s, dueDates).slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), s]);
  }
  const days = [...byDay].sort(([a], [b]) => a.localeCompare(b));
  const keep = byDay.has(classDay) ? classDay : days[0]?.[0];
  return days.map(([day, ids]) => ({
    event: {
      ...event,
      id: day === keep ? event.id : `${event.id}:${day}`,
      startsAt: day + event.startsAt.slice(10),
      endsAt: day + event.endsAt.slice(10),
    },
    // One copy is for everyone it reaches, so only a split names its students. The class-date
    // copy a teacher keeps (`classToo`) can name none.
    ...(days.length > 1 && { studentIds: ids }),
  }));
};

export const SubmissionDraft = type({
  assignmentId: id,
  text: "string <= 50000",
  attachments: WorkAttachment.array().atMostLength(10),
});

export const GradeInput = type({
  assignmentId: id,
  studentId: PersonId.atLeastLength(1),
  score: "number >= 0 | null",
  /** Late, missing or excused; left out, a score marks the work graded. */
  "status?": ResultStatus.or("undefined"),
  "comment?": "string <= 5000 | undefined",
});

/** One student in the grading queue. */
export const QueueEntry = type({
  student: Person,
  /** When this student's work is due: their own date if the teacher gave one, else the class's. */
  dueAt: IsoDateTime,
  submission: Submission.or("null"),
  result: Result.or("null"),
  /** They left the school since; listed only for work due before they did (issue 947). */
  "left?": "true | undefined",
});

/**
 * A result as its student and their parents get it. While it is held: no score, no comment. Never the
 * score an import brought: a teacher may have changed it before anyone else saw it.
 */
export const familyResult = (r: typeof Result.infer, posted: boolean): typeof Result.infer => {
  const { imported: _imported, ...shown } = r;
  if (posted) return shown;
  const { comment: _comment, ...rest } = shown;
  return { ...rest, score: null, status: r.status === "graded" ? "submitted" : r.status };
};

/** Students hand in work online from grade 6 (issue 128); younger students' work comes in on paper. */
export const HANDS_IN_FROM_GRADE = 6;
export const handsInOnline = (student: { gradeLevel?: number | null | undefined }) =>
  (student.gradeLevel ?? 0) >= HANDS_IN_FROM_GRADE;

/**
 * A result after a teacher's edit, the same in the gradebook grid and the grading queue: a score
 * marks the work graded unless a status is given; clearing the score keeps the status; a new score
 * or status stamps `gradedAt`, and the same ones again don't, nor do they
 * forget a hand-in since; a comment left out stays as it was, and an empty one clears it.
 */
export function gradeChange(
  before: Pick<
    typeof Result.infer,
    "score" | "status" | "gradedAt" | "comment" | "handedInSince"
  > | null,
  edit: {
    score: number | null;
    status?: typeof ResultStatus.infer | undefined;
    comment?: string | undefined;
  },
  now: string,
) {
  const status =
    edit.status ?? (edit.score === null ? (before?.status ?? "notSubmitted") : "graded");
  const same = before?.score === edit.score && before.status === status;
  return {
    score: edit.score,
    status,
    gradedAt: !same && (edit.score !== null || edit.status) ? now : (before?.gradedAt ?? null),
    comment: edit.comment === undefined ? (before?.comment ?? null) : edit.comment || null,
    handedInSince: same && before.handedInSince === true,
  };
}

export type WorkAttachment = typeof WorkAttachment.infer;
export type SubmissionMode = typeof SubmissionMode.infer;
export type Assignment = typeof Assignment.infer;
export type Submission = typeof Submission.infer;
export type AssignmentDraft = typeof AssignmentDraft.infer;
export type SubmissionDraft = typeof SubmissionDraft.infer;
export type GradeInput = typeof GradeInput.infer;
export type QueueEntry = typeof QueueEntry.infer;
