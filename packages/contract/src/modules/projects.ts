import "../arktype.config.ts";
import { type } from "arktype";
import { apiErrors } from "../errors.ts";
import { api } from "../procedure.ts";
import { IsoDate, IsoDateTime, SchoolScoped } from "../record.ts";
import { AuditEntry } from "../audit-entry.ts";
import { ProjectVisibility } from "../projects.ts";
import { Person, PersonId, ProjectStage } from "../schemas.ts";

// shortcut: a fixed label set, so each has a tint that passes contrast; make labels per school if schools ask.
export const PROJECT_LABELS = ["urgent", "event", "admin", "facilities", "fundraising"] as const;
export const ProjectLabel = type.enumerated(...PROJECT_LABELS);

/** Staff work such as an event, a trip or accreditation (#31). Never student details. */
export const Project = SchoolScoped.merge({
  title: "string",
  "description?": "string | undefined",
  stage: ProjectStage,
  /** Who or what, when the stage is "waiting". */
  "waitingOn?": "string | undefined",
  /** One line. Required when moving to "doing". */
  "nextStep?": "string | undefined",
  ownerId: PersonId,
  helperIds: PersonId.array(),
  "dueOn?": IsoDate.or("undefined"),
  links: type({ label: "string", url: "string" }).array(),
  comments: type({ authorId: PersonId, at: IsoDateTime, body: "string" }).array(),
  /** Any edit, comment or move. Stale after 14 days without one. */
  changedAt: IsoDateTime,
  labels: ProjectLabel.array(),
  visibility: ProjectVisibility,
  /** 0-based order in its stage's column, counting only the projects the reader sees. */
  position: "number.integer >= 0",
});

export type ProjectLabel = typeof ProjectLabel.infer;
export type Project = typeof Project.infer;

export const projectsProcedures = {
  list: api
    .route({
      method: "GET",
      path: "/projects",
      summary:
        "The projects this staff member may open, with the staff who can own or help (issues 31 and 843)",
    })
    .errors({ FORBIDDEN: {} })
    .output(
      type({
        projects: Project.array(),
        staff: Person.array(),
        /** Stage changes, changes to who can see a project and deletions, newest first. */
        log: AuditEntry.array(),
      }),
    ),
  /** Deletes a project; the deletion stays in the log. Owner or principal. */
  delete: api
    .route({ method: "DELETE", path: "/projects/{id}", summary: "Delete a project" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id: "string" }))
    .output(type({ ok: "boolean" })),
  create: api
    .route({ method: "POST", path: "/projects", summary: "A new project, last in its stage" })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        title: type("string.trim").to("1 <= string <= 120"),
        "description?": type("string.trim").to("string <= 1000").or("undefined"),
        ownerId: PersonId,
        "nextStep?": type("string.trim").to("string <= 200").or("undefined"),
        "dueOn?": "string | undefined",
        "labels?": ProjectLabel.array().or("undefined"),
        /** All staff when left out. */
        "visibility?": ProjectVisibility.or("undefined"),
      }),
    )
    .output(Project),
  /** Edits the details. A null due date clears it. Owner, helpers or principal. */
  update: api
    .route({ method: "PATCH", path: "/projects/{id}", summary: "Edit a project" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        id: "string",
        "title?": type("string.trim").to("1 <= string <= 120").or("undefined"),
        "description?": type("string.trim").to("string <= 1000").or("undefined"),
        "ownerId?": PersonId.or("undefined"),
        "dueOn?": "string | null | undefined",
        "labels?": ProjectLabel.array().or("undefined"),
        "visibility?": ProjectVisibility.or("undefined"),
      }),
    )
    .output(Project),
  /**
   * Moves a project to a stage, at a position in its column (last when left out).
   * "doing" needs a next step and "waiting" needs who or what. Owner, helpers or principal.
   */
  move: api
    .route({ method: "POST", path: "/projects/{id}/move", summary: "Move a project" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        id: "string",
        stage: ProjectStage,
        "position?": "number.integer >= 0 | undefined",
        "nextStep?": type("string.trim").to("string <= 200").or("undefined"),
        "waitingOn?": type("string.trim").to("string <= 200").or("undefined"),
      }),
    )
    .output(Project),
  comment: api
    .route({ method: "POST", path: "/projects/{id}/comments", summary: "Comment on a project" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id: "string", body: type("string.trim").to("1 <= string <= 2000") }))
    .output(Project),
};
