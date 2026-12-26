import "../arktype.config.ts";
import { type } from "arktype";
import { apiErrors } from "../errors.ts";
import { api, id } from "../procedure.ts";
import { Rubric, RubricDraft, RubricPicks } from "../rubrics.ts";
import { PersonId } from "../schemas.ts";

export const rubricsProcedures = {
  get: api
    .route({
      method: "GET",
      path: "/assignments/{assignmentId}/rubric",
      summary:
        "An assignment's rubric, for its class. With a student: their picked levels too (held from the student and parents until posted)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ assignmentId: id, "studentId?": PersonId.or("undefined") }))
    .output(type({ rubric: Rubric.or("null"), picks: RubricPicks.or("null") })),
  save: api
    .route({
      method: "PUT",
      path: "/assignments/{assignmentId}/rubric",
      summary:
        "Set an assignment's rubric; no criteria removes it. The assignment's points become the rubric's total. With `version`, a save over newer changes is refused (recordChanged)",
    })
    .errors({ FORBIDDEN: apiErrors.FORBIDDEN, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(RubricDraft)
    .output(Rubric.or("null")),
  assess: api
    .route({
      method: "PUT",
      path: "/assignments/{assignmentId}/rubric/{studentId}",
      summary: "Pick a student's level on each criterion. The score is set apart, by grading",
    })
    .errors({ FORBIDDEN: apiErrors.FORBIDDEN, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ assignmentId: id, studentId: PersonId, picks: RubricPicks }))
    .output(RubricPicks),
};
