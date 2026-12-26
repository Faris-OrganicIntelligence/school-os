import "../arktype.config.ts";
import { type } from "arktype";
import { SafePath } from "../endpoints.ts";
import { apiErrors } from "../errors.ts";
import { ClassroomDecisions } from "../classroom.ts";
import { DECISIONS, IMPORT_PROBLEMS, IMPORT_REASONS } from "../import.ts";
import { api, postRead } from "../procedure.ts";
import { SectionId } from "../schemas.ts";

/** The largest import file (owner, 2026-12-10), in UTF-8 bytes. */
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;
/** Why the preview points a change out: edited in school-os since the last import, a closed period's grade, or a parent who gets access to a child already here. */
const Flag = type("'editedSinceImport' | 'closedPeriod' | 'newLink' | undefined");
const Decisions = type({ "[string]": type.enumerated(...DECISIONS) });
const ImportInput = type({
  csv: type("string")
    .atMostLength(MAX_IMPORT_BYTES)
    .narrow(
      (s, ctx) =>
        new TextEncoder().encode(s).length <= MAX_IMPORT_BYTES ||
        ctx.reject({ message: "Over 20 MB." }),
    ),
  /** For the audit log. The server never keeps the file itself. */
  "fileName?": "string <= 255 | undefined",
  /** Template field → the file's column, for files with other column names. */
  "mapping?": type({ "+": "reject", "[string <= 100]": "string <= 255" }).or("undefined"),
});
const Change = type({
  line: "number",
  record: "'student' | 'guardian' | 'family' | 'link'",
  action: "'create' | 'update' | 'skip'",
  name: "string",
  /** For a link: the child. `name` is the parent. */
  "child?": "string | undefined",
  /** For a student whose details change: the grade that will be saved. */
  "gradeLevel?": "number | undefined",
  "reason?": type.enumerated(...IMPORT_REASONS).or("undefined"),
  "flag?": Flag,
});
const SkippedRow = type({
  line: "number",
  code: type.enumerated(...IMPORT_PROBLEMS),
  "detail?": "string | undefined",
});
const Contact = type("string | undefined");
export const ImportPreview = type({
  rows: type({
    line: "number",
    student: { givenName: "string", familyName: "string", gradeLevel: "number" },
    guardian: {
      givenName: "string",
      familyName: "string",
      "email?": Contact,
      "phone?": Contact,
    },
  }).array(),
  problems: type({
    line: "number",
    level: "'error' | 'warning'",
    code: type.enumerated(...IMPORT_PROBLEMS),
    "detail?": "string | undefined",
  }).array(),
  families: type({ key: "string", rowLines: "number[]", matchedBy: "string[]" }).array(),
  uncertain: type({
    id: "string",
    kind: type.enumerated(
      "sameSurnameNoContact",
      "sharedPhoneDifferentSurnames",
      "possibleDuplicate",
      "sameIdDifferentDetails",
      "sameNameNoId",
      "guardianOtherChildren",
    ),
    lines: "number[]",
    familyKeys: "string[]",
    detail: "string",
  }).array(),
  /** What the import will do, once every uncertain case has a decision; empty before. */
  changes: Change.array(),
  rowsSkipped: SkippedRow.array(),
});
export const ImportReport = type({
  studentsAdded: "number",
  studentsUpdated: "number",
  guardiansAdded: "number",
  familiesAdded: "number",
  /** New links between a parent and a child who was already here. */
  linksAdded: "number",
  rowsSkipped: SkippedRow.array(),
});
const RecordsInput = ImportInput.merge({
  kind: "'staff' | 'sections' | 'enrolment' | 'grades'",
});
export const RecordsPreview = type({
  /** A problem with the whole file, such as missing columns: nothing imports. */
  "fileProblem?": SkippedRow.or("undefined"),
  changes: type({
    line: "number",
    record: "'staff' | 'section' | 'enrolment' | 'lineItem' | 'result' | 'student'",
    action: "'create' | 'update' | 'skip'",
    name: "string",
    "reason?": type.enumerated(...IMPORT_REASONS).or("undefined"),
    "flag?": Flag,
  }).array(),
  rowsSkipped: SkippedRow.array(),
});
export const RecordsReport = type({
  created: "number",
  updated: "number",
  rowsSkipped: SkippedRow.array(),
});
/** Why Classroom can't be read (#22); the screen says which permission is missing and offers to reconnect. */
const ClassroomProblem = type.or(
  { kind: "'unavailable'" },
  { kind: "'notConnected'" },
  { kind: "'missingScopes'", missing: "string[]" },
  { kind: "'expired'" },
  { kind: "'refused'" },
  { kind: "'readFailed'" },
);
const ClassroomFailed = type({ kind: "'problem'", problem: ClassroomProblem });
const ClassroomInput = type({
  courseId: "1 <= string <= 200",
  sectionId: SectionId,
  "decisions?": ClassroomDecisions.or("undefined"),
});
export const ClassroomPreview = RecordsPreview.merge({
  /** False in a teacher's run: unmatched students are listed for the office, not created (issue 284). */
  createsPeople: "boolean",
  unmatchedStudents: type({
    userId: "string",
    name: "string",
    "email?": "string | undefined",
  }).array(),
  unmatchedCategories: type({ id: "string", name: "string" }).array(),
  sectionCategories: type({ id: "string", name: "string" }).array(),
  undecided: "number",
});
export type ClassroomPreview = typeof ClassroomPreview.infer;
export type RecordsPreview = typeof RecordsPreview.infer;
export type RecordsReport = typeof RecordsReport.infer;
export type ImportPreview = typeof ImportPreview.infer;
export type ImportReport = typeof ImportReport.infer;

export const importsProcedures = {
  preview: postRead
    .route({
      method: "POST",
      path: "/imports/preview",
      summary:
        "Read a students-and-families CSV, propose families and, with every decision made, list what the import will create, update and skip. Changes nothing",
    })
    .errors({ FORBIDDEN: {} })
    .input(ImportInput.merge({ "decisions?": Decisions.or("undefined") }))
    .output(ImportPreview),
  commit: api
    .route({
      method: "POST",
      path: "/imports",
      summary:
        "Add the students and families, or update those a re-run finds by student_id, all or nothing. Refuses while any uncertain case has no decision. Sends no messages",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(ImportInput.merge({ decisions: Decisions }))
    .output(ImportReport),
  previewRecords: postRead
    .route({
      method: "POST",
      path: "/imports/records/preview",
      summary:
        "Read a staff, sections, enrolment or grades CSV and list what the import will create, update and skip. Changes nothing. Grades: principal only",
    })
    .errors({ FORBIDDEN: {} })
    .input(RecordsInput)
    .output(RecordsPreview),
  commitRecords: api
    .route({
      method: "POST",
      path: "/imports/records",
      summary:
        "Import a staff, sections, enrolment or grades CSV, all or nothing. A re-run updates records it finds by source ID. Sends no messages. Grades: principal only",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(RecordsInput)
    .output(RecordsReport),
  classroomCourses: api
    .route({
      method: "GET",
      path: "/imports/classroom/courses",
      summary:
        "The Google Classroom classes the signed-in person teaches, or why Classroom can't be read. The principal or a teacher with a class",
    })
    .errors({ FORBIDDEN: {} })
    .output(
      type.or(
        {
          kind: "'ok'",
          courses: type({ id: "string", name: "string", "section?": "string | undefined" }).array(),
        },
        ClassroomFailed,
      ),
    ),
  classroomConnect: postRead
    .route({
      method: "POST",
      path: "/imports/classroom/connect",
      summary:
        "Where to send the browser so the signed-in person gives school-os read-only access to their Classroom classes",
    })
    .errors({ BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        returnTo: SafePath,
      }),
    )
    .output(type({ url: "string" })),
  previewClassroom: postRead
    .route({
      method: "POST",
      path: "/imports/classroom/preview",
      summary:
        "Read a Classroom class whole and list what importing it into the section will create, update and skip. Changes nothing. The section's teacher or the principal",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(ClassroomInput)
    .output(type.or({ kind: "'ok'", preview: ClassroomPreview }, ClassroomFailed)),
  commitClassroom: api
    .route({
      method: "POST",
      path: "/imports/classroom",
      summary:
        "Import a Classroom class's work and grades into the section, all or nothing. Refuses while a student or category has no decision. Sends no messages",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(ClassroomInput)
    .output(type.or({ kind: "'ok'", report: RecordsReport }, ClassroomFailed)),
};
