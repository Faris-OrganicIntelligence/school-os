import "../arktype.config.ts";
import { type } from "arktype";
import {
  Assignment,
  AssignmentDraft,
  DueDateInput,
  GradeInput,
  QueueEntry,
  Submission,
  SubmissionDraft,
} from "../assignments.ts";
import { apiErrors } from "../errors.ts";
import { IsoDateTime } from "../record.ts";
import { BySection, ByStudent, api, id } from "../procedure.ts";
import { Category, LineItem, Result, ScoreAsCounted } from "./gradebook.ts";
import { TaggedStandard } from "./standards.ts";
import { PersonId, Section, SectionId } from "../schemas.ts";

/** One piece of a student's work, with where it stands. */
export const TodoItem = type({
  lineItem: LineItem,
  section: Section,
  result: Result.or("null"),
  /** "overdue" is past due and not turned in. */
  state: "'overdue' | 'dueToday' | 'upcoming' | 'done'",
});

export type TodoItem = typeof TodoItem.infer;

export const assignmentsProcedures = {
  todo: api
    .route({
      method: "GET",
      path: "/students/{studentId}/todo",
      summary: "A student's due and overdue work, soonest first",
    })
    .errors({ FORBIDDEN: {} })
    .input(ByStudent)
    .output(TodoItem.array()),
  toGrade: api
    .route({
      method: "GET",
      path: "/me/to-grade",
      summary: "Work in the signed-in teacher's classes waiting to be graded",
    })
    .output(type({ lineItem: LineItem, section: Section, waiting: "number.integer" }).array()),
  list: api
    .route({
      method: "GET",
      path: "/sections/{sectionId}/assignments",
      summary: "A class's assignments, newest due first, with how many students turned each in",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(BySection)
    .output(
      type({
        categories: Category.array(),
        students: "number.integer",
        assignments: type({ assignment: Assignment, turnedIn: "number.integer" }).array(),
      }),
    ),
  get: api
    .route({
      method: "GET",
      path: "/assignments/{assignmentId}",
      summary:
        "One assignment, with a student's submission and result (the signed-in student by default)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ assignmentId: id, "studentId?": PersonId.atLeastLength(1).or("undefined") }))
    .output(
      type({
        assignment: Assignment,
        section: Section,
        submission: Submission.or("null"),
        result: Result.or("null"),
        /** The result's score as the average counts it; null without a score to show. */
        counted: ScoreAsCounted.or("null"),
        standards: TaggedStandard.array(),
      }),
    ),
  save: api
    .route({
      method: "POST",
      path: "/assignments",
      summary: "Create or edit an assignment and its gradebook line item; the class's teachers",
    })
    .errors({ FORBIDDEN: apiErrors.FORBIDDEN, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(AssignmentDraft)
    /** With the version it made, for a form that stays open. */
    .output(Assignment.merge({ version: "string" })),
  submit: api
    .route({
      method: "PUT",
      path: "/assignments/{assignmentId}/submission",
      summary: "Hand in work: the signed-in student, for work handed in online",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(SubmissionDraft)
    .output(type({ submission: Submission, result: Result })),
  queue: api
    .route({
      method: "GET",
      path: "/assignments/{assignmentId}/queue",
      summary: "Every student's submission and result, for grading on one screen",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ assignmentId: id }))
    .output(
      type({
        assignment: Assignment,
        /** Changes with anything the assignment form saves; for the class's staff only. */
        version: "string",
        section: Section,
        entries: QueueEntry.array(),
        standards: TaggedStandard.array(),
      }),
    ),
  grade: api
    .route({
      method: "PUT",
      path: "/assignments/{assignmentId}/results/{studentId}",
      summary: "Score, comment and status for one student; writes the gradebook result",
    })
    .errors({ FORBIDDEN: apiErrors.FORBIDDEN, NOT_FOUND: {} })
    .input(GradeInput)
    .output(Result),
  setDueDate: api
    .route({
      method: "PUT",
      path: "/assignments/{assignmentId}/due-dates/{studentId}",
      summary:
        "Give one student a different due date, or null for the class's; the class's teachers",
    })
    .errors({ FORBIDDEN: apiErrors.FORBIDDEN, NOT_FOUND: {} })
    .input(DueDateInput)
    .output(type({ dueAt: IsoDateTime })),
  setPosted: api
    .route({
      method: "PUT",
      path: "/assignments/{assignmentId}/posted",
      summary: "Post scores and comments to students and parents, or hold them",
    })
    .errors({ FORBIDDEN: apiErrors.FORBIDDEN, NOT_FOUND: {} })
    .input(type({ assignmentId: id, posted: "boolean" }))
    .output(Assignment),
  copy: api
    .route({
      method: "POST",
      path: "/assignments/{assignmentId}/copy",
      summary:
        "Copy an assignment into another class the signed-in teacher teaches, held, without students' own due dates",
    })
    .errors({ FORBIDDEN: apiErrors.FORBIDDEN, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ assignmentId: id, sectionId: SectionId.atLeastLength(1) }))
    .output(Assignment),
};
