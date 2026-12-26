import "../arktype.config.ts";
import { type } from "arktype";
import { ClockTime } from "../formats.ts";
import { apiErrors } from "../errors.ts";
import { api } from "../procedure.ts";
import { Id, SchoolScoped } from "../record.ts";
import { PersonId } from "../schemas.ts";

/** One parent–teacher conference time a teacher offers (issue 205, Canvas Scheduler). */
export const ConferenceSlot = SchoolScoped.merge({
  teacherId: PersonId,
  teacherName: "string",
  /** School-local wall time, "2026-12-11T13:00:00". */
  startsAt: "string",
  endsAt: "string",
  /** Set once booked. A parent sees only their own children's bookings (docs/privacy.md). */
  "booking?": type({ studentId: PersonId, studentName: "string" }).or("undefined"),
  /** For a parent: which of their children this teacher teaches. Empty on the teacher's own slots. */
  studentIds: PersonId.array(),
});

export const NewConferenceSlots = type({
  date: "string.date.iso.date",
  /** The first slot's start; the rest follow back to back. */
  time: ClockTime,
  minutes: "5 <= number.integer <= 60",
  count: "1 <= number.integer <= 20",
});

/** Why a booking was refused: the family's own booking it overlaps (issue 281). */
export const ConferenceClash = type({ clashWith: Id });

export type ConferenceSlot = typeof ConferenceSlot.infer;
export type NewConferenceSlots = typeof NewConferenceSlots.infer;

export const conferencesProcedures = {
  list: api
    .route({
      method: "GET",
      path: "/me/conferences",
      summary:
        "Conference slots from today on, soonest first: a teacher's own, and for a parent their children's teachers' open slots and their own bookings",
    })
    .output(ConferenceSlot.array()),
  offer: api
    .route({
      method: "POST",
      path: "/me/conferences",
      summary:
        "Offer back-to-back conference slots. Teachers only; CONFLICT when one overlaps a slot already offered",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST, CONFLICT: {} })
    .input(NewConferenceSlots)
    .output(ConferenceSlot.array()),
  book: api
    .route({
      method: "POST",
      path: "/me/conferences/book",
      summary:
        "Book an open slot for one of the parent's children with their teacher; one booking per child and teacher. CONFLICT names the family's booking it overlaps",
    })
    .errors({ NOT_FOUND: {}, FORBIDDEN: {}, CONFLICT: { data: ConferenceClash.or("undefined") } })
    .input(type({ slotId: Id, studentId: PersonId }))
    .output(ConferenceSlot),
  cancel: api
    .route({
      method: "POST",
      path: "/me/conferences/cancel",
      summary:
        "The teacher removes their slot (and any booking on it, messaging the family); a parent cancels their child's booking",
    })
    .errors({ NOT_FOUND: {} })
    .input(type({ slotId: Id }))
    .output(type({ ok: "boolean" })),
};
