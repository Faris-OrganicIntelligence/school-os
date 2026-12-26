import "../arktype.config.ts";
import { type } from "arktype";
import { ClockTime } from "../formats.ts";
import { apiErrors } from "../errors.ts";
import { api } from "../procedure.ts";
import { IsoDateTime, SchoolScoped } from "../record.ts";
import { Person, PersonId } from "../schemas.ts";

/**
 * The kinds every school starts with (issue 485). Screens translate these keys; a kind the school adds is
 * shown as it was typed.
 */
export const STARTER_DRILL_KINDS = ["fire", "lockdown", "weather", "training"] as const;

export const DrillKind = type("string.trim").to("1 <= string <= 60");

/** One safety drill or staff training the school held (issue 485). */
export const Drill = SchoolScoped.merge({
  kind: DrillKind,
  heldOn: "string.date.iso.date",
  /** When it started, school-local "HH:MM". */
  startsAt: ClockTime,
  /** Who ran it: a staff member or an outside trainer, as typed. */
  ledBy: type("string.trim").to("1 <= string <= 120"),
  minutes: "1 <= number.integer <= 600",
  notes: type("string.trim").to("string <= 2000"),
  recordedById: PersonId,
  recordedAt: IsoDateTime,
});
export type Drill = typeof Drill.infer;

export const NewDrill = Drill.pick("kind", "heldOn", "startsAt", "ledBy", "minutes", "notes");
export type NewDrill = typeof NewDrill.infer;

/** A staff member's one follow-up action after a training, as the school asked (issue 541). */
export const FollowUp = type("string.trim").to("string <= 500");

/** A staff member at a drill: present, and their follow-up action, empty until they add one (issue 541). */
export const DrillAttendance = type({ personId: PersonId, followUp: FollowUp });
export type DrillAttendance = typeof DrillAttendance.infer;

/** A staff member's name, for the organiser's register and the report of who missed. */
export const StaffName = Person.pick("id", "givenName", "familyName", "arabicName");
export type StaffName = typeof StaffName.infer;

/** One drill as the organiser reads it: everyone marked present. */
export const DrillWithAttendance = Drill.merge({ attendance: DrillAttendance.array() });
export type DrillWithAttendance = typeof DrillWithAttendance.infer;

/** One drill as a staff member reads it: whether they were marked present, and their follow-up. */
// Only when and what: the notes and who ran it stay with the drill log's own readers (docs/privacy.md).
export const MyDrill = Drill.pick("id", "kind", "heldOn", "startsAt").merge({
  present: "boolean",
  followUp: FollowUp,
});
export type MyDrill = typeof MyDrill.infer;

/** The drills and training log (issue 485). Staff whose role allows `recordDrills`. */
export const drillsProcedures = {
  list: api
    .route({
      method: "GET",
      path: "/drills",
      summary: "The school's drill kinds, and its drills and training, newest first",
    })
    .errors({ FORBIDDEN: {} })
    .output(
      type({
        kinds: DrillKind.array(),
        /** May staff mark themselves present (issue 541)? */
        selfMark: "boolean",
        /** The school's staff, for marking them and the report of who missed. */
        staff: StaffName.array(),
        drills: DrillWithAttendance.array(),
      }),
    ),
  record: api
    .route({
      method: "POST",
      path: "/drills",
      summary: "Record a drill or training; a kind the school doesn't have yet joins its list",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(NewDrill)
    .output(Drill),
  change: api
    .route({
      method: "PATCH",
      path: "/drills/{drillId}",
      summary:
        "Fix a recorded drill or training; a kind the school doesn't have yet joins its list",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(NewDrill.merge({ drillId: "string" }))
    .output(Drill),
  remove: api
    .route({
      method: "DELETE",
      path: "/drills/{drillId}",
      summary: "Remove a drill recorded by mistake; it and its attendance are hidden, not erased",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ drillId: "string" }))
    .output(type("undefined")),
  renameKind: api
    .route({
      method: "PUT",
      path: "/drills/kinds/{kind}",
      summary: "Rename one of the school's drill kinds, and its past drills with it",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ kind: DrillKind, to: DrillKind }))
    .output(type("undefined")),
  removeKind: api
    .route({
      method: "DELETE",
      path: "/drills/kinds/{kind}",
      summary: "Take a kind off the school's list; its past drills keep it",
    })
    .errors({ FORBIDDEN: {} })
    .input(type({ kind: DrillKind }))
    .output(type("undefined")),
  mine: api
    .route({
      method: "GET",
      path: "/drills/mine",
      summary:
        "Any staff member: this school year's drills and training, with their own attendance",
    })
    .errors({ FORBIDDEN: {} })
    .output(type({ selfMark: "boolean", drills: MyDrill.array() })),
  mark: api
    .route({
      method: "POST",
      path: "/drills/{drillId}/attendance",
      summary:
        "Mark a staff member present or not: the organiser anyone, staff themselves when the school allows it",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ drillId: "string", personId: PersonId, present: "boolean" }))
    .output(type("undefined")),
  followUp: api
    .route({
      method: "PUT",
      path: "/drills/{drillId}/follow-up",
      summary: "A staff member's own follow-up action for a drill they were at",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ drillId: "string", followUp: FollowUp }))
    .output(type("undefined")),
  setSelfMark: api
    .route({
      method: "PUT",
      path: "/drills/self-mark",
      summary: "Whether staff may mark themselves present at drills and training",
    })
    .errors({ FORBIDDEN: {} })
    .input(type({ allowed: "boolean" }))
    .output(type("undefined")),
};
