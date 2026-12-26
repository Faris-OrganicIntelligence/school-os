import "../arktype.config.ts";
import { type } from "arktype";
import { apiErrors } from "../errors.ts";
import { BySection, ByStudent, api } from "../procedure.ts";
import { IsoDate, IsoDateTime, SchoolScoped } from "../record.ts";
import { Person, PersonId, SectionId } from "../schemas.ts";

export const ATTENDANCE_STATUSES = ["present", "absent", "tardy", "excused"] as const;
export const AttendanceStatus = type.enumerated(...ATTENDANCE_STATUSES);

export type AttendanceStatus = typeof AttendanceStatus.infer;

export const AttendanceRecord = SchoolScoped.merge({
  studentId: PersonId,
  date: IsoDate,
  /** Null for the daily register the office keeps. */
  sectionId: SectionId.or("null"),
  status: AttendanceStatus,
  /** The office's own reason, sent only to staff who keep the register. A family's is a GivenReason. */
  "reason?": "string | undefined",
});
export type AttendanceRecord = typeof AttendanceRecord.infer;

/** What a guardian may write about one day's absence: a line, not a letter (issue 769). */
export const ABSENCE_REASON_MAX = 200;
/** The ready-made reasons a school starts with; an unchanged one shows in the reader's language. */
export const DEFAULT_ABSENCE_REASONS = ["Sick", "Appointment", "Family travel"] as const;
/** The school's ready-made reasons, in the order parents see them. None leaves only the box. */
export const AbsenceReasonChoices = type("string.trim")
  .to("1 <= string <= 40")
  .array()
  .atMostLength(8)
  .narrow(
    (all, ctx) =>
      new Set(all.map((c) => c.toLowerCase())).size === all.length ||
      ctx.reject({ message: "duplicate" }),
  );

/** A reason one guardian gave the office for one day, in their words. */
const GivenReason = type({
  by: Person.pick("id", "givenName", "familyName", "arabicName"),
  reason: "string",
  /** The school's wall-clock time they last changed it. */
  at: IsoDateTime,
});
export type GivenReason = typeof GivenReason.infer;

/** What a guardian sees about their child's absence today. */
const MyAbsence = type({
  date: IsoDate,
  /** Null when there is nothing to explain: here, excused, or not marked. */
  status: "'absent' | 'tardy' | null",
  /** The school's ready-made reasons. */
  choices: "string[]",
  /** What this guardian gave. */
  mine: "string | null",
  /** What guardians in the same home gave. One who lives apart is never mentioned (docs/privacy.md). */
  household: GivenReason.array(),
  /** The office wrote down a reason itself, so nobody needs to be asked. */
  officeKnows: "boolean",
});
export type MyAbsence = typeof MyAbsence.infer;

/**
 * How far back a teacher's register may land (today and this many days before): a change queued
 * offline over a long weekend still saves. Older days go to the office's correction.
 */
export const TAKE_WINDOW_DAYS = 7;
export const TAKE_WINDOW_MESSAGE =
  "Attendance can be saved for today and the week before only. Ask the office.";

/** A register as the screen shows it: one day's students and marks, for a class or a group. */
const RegisterEntry = type({
  student: Person,
  status: AttendanceStatus.or("null"),
  /** The viewer's own child, whom they may not mark (issue 119): someone else does. */
  "ownChild?": "true | undefined",
  /** The office set this mark for the whole day itself, so a class's mark doesn't change the day. */
  "officeSet?": AttendanceStatus.or("undefined"),
});
const Register = type({
  date: "string",
  taken: "boolean",
  /** A class's: today is a no-school day, so nobody is asked to take it. */
  "noSchool?": "boolean | undefined",
  /** False on a no-school day with no register started: there is nothing to take. */
  "meets?": "boolean | undefined",
  /** The marks this school uses, in the order to offer them. */
  codes: AttendanceStatus.array().atLeastLength(1),
  entries: RegisterEntry.array(),
});
const Marks = type({
  studentId: PersonId,
  status: AttendanceStatus,
  /**
   * Nobody chose this mark: the screen's "present" for a student without one. Saved only if the
   * student still has no mark in this register; without the flag a mark always replaces.
   */
  "byDefault?": "true | undefined",
  /**
   * Every mark for this student the person has seen on their screen: the one it showed, and any of
   * their own still waiting there. The office's register sends it: any other mark is someone's newer
   * one, so it stays and the answer's `changed` names the student (issue 1002). Without it a chosen
   * mark always replaces, as a class's own does.
   */
  "seen?": AttendanceStatus.array().atMostLength(ATTENDANCE_STATUSES.length).or("undefined"),
})
  .array()
  .atMostLength(200);
/** `changed`: the students whose newer mark stayed (see `seen`), if any; every other mark is saved. */
const Taken = type({ saved: "number.integer", "changed?": PersonId.array().or("undefined") });

export const attendanceProcedures = {
  forStudent: api
    .route({
      method: "GET",
      path: "/students/{studentId}/attendance",
      summary: "A student's daily register this grading period, newest first, with totals",
    })
    .errors({ FORBIDDEN: {} })
    .input(ByStudent)
    .output(
      type({
        records: AttendanceRecord.array(),
        /** Days this grading period by status. */
        summary: {
          "+": "reject",
          present: "number.integer",
          absent: "number.integer",
          tardy: "number.integer",
          excused: "number.integer",
        },
      }),
    ),
  sectionToday: api
    .route({
      method: "GET",
      path: "/sections/{sectionId}/attendance/today",
      summary: "Today's attendance in one class, and whether it has been taken",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(BySection)
    .output(Register),
  take: api
    .route({
      method: "PUT",
      path: "/sections/{sectionId}/attendance/today",
      summary: "Save today's attendance for students in one class",
      description:
        "date is the day the screen showed, so a change sent later from the offline queue lands on that day. Accepted for today and the TAKE_WINDOW_DAYS before; older days are the office's to correct.",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      BySection.merge({
        entries: Marks,
        /** The school day the screen showed (see TAKE_WINDOW_DAYS). */
        date: "string.date.iso.date",
      }),
    )
    .output(Taken),
  groupToday: api
    .route({
      method: "GET",
      path: "/groups/{groupId}/attendance/today",
      summary:
        "Today's register in a group that takes attendance (issue 511), for the staff who run it; the office gets only the students nobody who runs it may mark (issue 815)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ groupId: "string" }))
    .output(
      Register.merge({
        name: "string",
        /** False when today isn't one of the group's meeting days; it can't be taken then. */
        meets: "boolean",
        entries: RegisterEntry.merge({
          /** Everyone who runs the group is this student's parent, so the office marks them (issue 815). */
          "officeMarks?": "true | undefined",
        }).array(),
      }),
    ),
  takeGroup: api
    .route({
      method: "PUT",
      path: "/groups/{groupId}/attendance/today",
      summary: "Save a group's marks for one of its meeting days (issue 511)",
      description:
        "Like take: date is the day the screen showed, within TAKE_WINDOW_DAYS. Kept apart from the daily register, and no notice goes to families. The office may mark only the students groupToday gives it; those marks are audited.",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ groupId: "string", entries: Marks, date: "string.date.iso.date" }))
    .output(Taken),
  absencesToday: api
    .route({
      method: "GET",
      path: "/attendance/absences/today",
      summary:
        "Today's unexcused absences, unexplained first, and whether the class registers are all in",
    })
    .errors({ FORBIDDEN: {} })
    .output(
      type({
        absences: type({
          record: AttendanceRecord,
          student: Person,
          guardians: Person.array(),
          /** What guardians said, each in their own words, the latest first (issue 769). */
          given: GivenReason.array(),
        }).array(),
        /** Reasons for the rest: students late today, or absent from one class only. */
        alsoGiven: type({
          record: AttendanceRecord,
          student: Person,
          given: GivenReason.array(),
        }).array(),
        /** Class registers expected today, and how many of them aren't in. None on a day off. */
        registers: { expected: "number.integer", missing: "number.integer" },
        /**
         * Students with no mark in a class register that is otherwise in, because its teacher or
         * substitute is their parent (issue 804), or in a group that meets today, because everyone who
         * runs it is their parent (issue 815). The office marks them.
         */
        needsMark: type
          .or(
            { kind: "'class'", student: Person, sectionId: SectionId },
            {
              kind: "'group'",
              student: Person,
              groupId: "string",
              name: "string",
            },
          )
          .array(),
        /** Students marked absent or excused today, in any register, who aren't in `absences`. */
        otherAway: "number.integer",
      }),
    ),
  correct: api
    .route({
      method: "POST",
      path: "/attendance/corrections",
      summary: "Change a mark or record its reason, on any day so far; audited",
      description:
        "Without status only the reason is saved: the mark stays as it is, and its class can still correct it. To change a mark, send status with was, the mark you read; the day's mark is then the office's, and classes no longer change it. A status that would replace another mark without was is refused as recordChanged.",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        studentId: PersonId.atLeastLength(1),
        date: "string.date.iso.date",
        /** Null for the daily register. */
        sectionId: SectionId.atLeastLength(1).or("null"),
        "status?": AttendanceStatus.or("undefined"),
        /** The mark you read, null for none. If someone changed it since, the save is refused. */
        "was?": AttendanceStatus.or("null").or("undefined"),
        reason: type("string.trim").to("1 <= string <= 500"),
      }),
    )
    .output(AttendanceRecord),
  register: api
    .route({
      method: "GET",
      path: "/attendance/register",
      summary: "The legal daily register between two dates, for export",
      description: "At most 366 days, from on or before to.",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: {} })
    .input(type({ from: "string.date.iso.date", to: "string.date.iso.date" }))
    .output(
      type({
        record: AttendanceRecord,
        student: Person,
        /** What guardians said that day, without who said it. */
        familyReasons: "string[]",
      }).array(),
    ),
  myAbsence: api
    .route({
      method: "GET",
      path: "/students/{studentId}/absence-reason",
      summary: "For a guardian: is their child absent or late today, and what the home has said",
    })
    .errors({ FORBIDDEN: {} })
    .input(ByStudent)
    .output(MyAbsence),
  giveReason: api
    .route({
      method: "PUT",
      path: "/students/{studentId}/absence-reason",
      summary: "For a guardian: say why their child is absent or late today",
      description:
        "Replaces only this guardian's own reason for the day, never the mark, whether it is excused, or what someone else said. date is the day the screen showed; any day but the school's today is refused.",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      ByStudent.merge({
        date: "string.date.iso.date",
        reason: type("string.trim").to(type("string >= 1").atMostLength(ABSENCE_REASON_MAX)),
      }),
    )
    // Not the reason: answers are kept for a repeated request.
    .output(type({ ok: "true" })),
  reasonChoices: api
    .route({
      method: "GET",
      path: "/school/absence-reasons",
      summary: "The school's ready-made reasons, for its settings page",
    })
    .errors({ FORBIDDEN: {} })
    .output(AbsenceReasonChoices),
  setReasonChoices: api
    .route({
      method: "PUT",
      path: "/school/absence-reasons",
      summary: "Change the ready-made reasons; reasons already given keep their words",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ choices: AbsenceReasonChoices }))
    .output(AbsenceReasonChoices),
};
