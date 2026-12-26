import "../arktype.config.ts";
import { type } from "arktype";
import { ClockTime } from "../formats.ts";
import { api, id } from "../procedure.ts";
import { SchoolScoped } from "../record.ts";
import { Audience, PersonId, Role, Section, SectionId, WorkKind } from "../schemas.ts";

/** School-wide feed switches (#36): private feeds on or off, off for some roles, and the public feed. */
export const FeedSettings = type({
  enabled: "boolean",
  offForRoles: Role.array(),
  publicFeed: "boolean",
});
export type FeedSettings = typeof FeedSettings.infer;

export const CalendarEvent = SchoolScoped.merge({
  title: "string",
  /** School-local wall time, "2026-12-11T13:00:00". */
  startsAt: "string",
  endsAt: "string",
  allDay: "boolean",
  audience: Audience,
  kind: "'event' | 'holiday' | 'exam' | 'due' | 'trip' | 'meeting' | 'project' | 'personal'",
  /** Exam and due events only: the kind of work, for its icon. */
  "workKind?": WorkKind.or("undefined"),
  /** Personal events only: the one person who sees it. */
  "ownerId?": PersonId.or("undefined"),
  /**
   * Work on some of a parent's children's own due date: only these children (issue 309). Empty: the
   * class's date a teacher-parent keeps, for none of their children. Absent: for everyone it reaches.
   */
  "studentIds?": PersonId.array().or("undefined"),
  /** A group meeting that is called off (issue 964): the group's name, and why if they said. */
  "calledOff?": type({ group: "string", "reason?": "string | undefined" }).or("undefined"),
  /** Where it is: a shared event's, or a group meeting's room. */
  "place?": "string | undefined",
  /** A shared event's short note, as plain text with line breaks. */
  "note?": "string | undefined",
});
export type CalendarEvent = typeof CalendarEvent.infer;

/** One event as the signed-in person sees it, for the pop-up over Calendar (issue 819). */
export const CalendarEventDetail = type({
  event: CalendarEvent,
  /** They may change and delete it here. */
  mayChange: "boolean",
  /** With mayChange: send it back with a save, so it can't silently replace a newer change. */
  "version?": "string | undefined",
  /** A class's event: the class, and whether this person may open its page. */
  "section?": type({ courseName: "string", gradeLevel: "number", open: "boolean" }).or("undefined"),
  /** Teachers, on a test or homework: the grade's other tests that day. No students, no scores. */
  "sameDay?": type({
    gradeLevel: "number",
    tests: CalendarEvent.pick("id", "title", "startsAt", "allDay")
      .merge({
        "courseName?": "string | undefined",
      })
      .array(),
  }).or("undefined"),
});
export type CalendarEventDetail = typeof CalendarEventDetail.infer;

/** An event's address: its ID, and the day it is on, which a booked conference needs. */
const EventAt = type({ id: "string", "date?": "string.date.iso.date | undefined" });

const MAX_RANGE_DAYS = 100;
/** School dates, YYYY-MM-DD, both inclusive. */
const CalendarRange = type({
  from: "string.date.iso.date",
  to: "string.date.iso.date",
  "studentId?": PersonId.or("undefined"),
  "includeOtherSections?": "boolean | undefined",
  "otherSectionIds?": SectionId.array().atMostLength(500).or("undefined"),
})
  .narrow((r, ctx) => r.from <= r.to || ctx.reject({ message: "from must not be after to" }))
  .narrow(
    (r, ctx) =>
      Date.parse(r.to) - Date.parse(r.from) <= MAX_RANGE_DAYS * 86_400_000 ||
      ctx.reject({ message: `A range covers at most ${MAX_RANGE_DAYS} days` }),
  );

/** The longest place and note a shared event takes. */
export const EVENT_PLACE_MAX = 200;
export const EVENT_NOTE_MAX = 500;

/**
 * An ID the browser makes for a new event, so a save sent again changes that event instead of
 * adding a second one.
 */
const NewEventId = type(/^[0-9a-f]{24}$/);

const PersonalFields = type({
  title: type("string.trim").to("1 <= string <= 200"),
  date: "string.date.iso.date",
  "time?": ClockTime.or("undefined"),
  /** The last day of an event over several days; without it, `date`. */
  "endDate?": "string.date.iso.date | undefined",
  /** Without it, a timed event ends when it starts. Ignored without `time`. */
  "endTime?": ClockTime.or("undefined"),
});

const inOrder = (e: typeof PersonalFields.infer) =>
  `${e.endDate ?? e.date}T${e.time ? (e.endTime ?? e.time) : ""}` >= `${e.date}T${e.time ?? ""}`;
const ENDS_FIRST = "The event must not end before it starts";
const hasStart = (e: typeof PersonalFields.infer) => !!e.time || !e.endTime;
const NEEDS_START = "An end time needs a start time";

/** A personal event: no time means all day. */
export const NewPersonalEvent = PersonalFields.merge({ "newId?": NewEventId.or("undefined") })
  .narrow((value, ctx) => hasStart(value) || ctx.reject({ message: NEEDS_START }))
  .narrow((value, ctx) => inOrder(value) || ctx.reject({ message: ENDS_FIRST }));

/**
 * A change to the person's own event; `version` as `CalendarEventDetail` gave it. An `endDate` or
 * `endTime` left out keeps the event's own.
 */
export const PersonalEventChange = PersonalFields.merge({
  id: "string",
  "version?": "string | undefined",
})
  .narrow((value, ctx) => hasStart(value) || ctx.reject({ message: NEEDS_START }))
  .narrow((value, ctx) => inOrder(value) || ctx.reject({ message: ENDS_FIRST }));

/** A private iCal feed link (#36). A secret: anyone with the link can read the feed. */
export const CalendarFeedLink = type({ schoolId: id, url: "string.url" });
/** Which feed link: the person's own (no class) or one class they are in (#36). */
const FeedOf = type({ "sectionId?": SectionId.or("undefined") }).or("undefined");

/** The kinds staff add by hand (issue 360); due dates, projects and personal events come from elsewhere. */
export const SchoolEventKind = type("'event' | 'holiday' | 'exam' | 'trip' | 'meeting'");

/** School-local wall time with seconds and no zone, as events store it: "2026-12-11T13:00:00". */
const WallTime = type("string.date.iso").matching(
  /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/,
);

/** A shared event staff add or change; no `id` adds one. All day keeps only the dates. */
export const SchoolEventInput = type({
  "id?": "string | undefined",
  title: type("string.trim").to("1 <= string <= 200"),
  kind: SchoolEventKind,
  startsAt: WallTime,
  endsAt: WallTime,
  allDay: "boolean",
  audience: Audience,
  /** Left out, a change keeps what the event has; empty clears it. */
  "place?": type("string.trim").to(type("string").atMostLength(EVENT_PLACE_MAX)).or("undefined"),
  "note?": type("string.trim").to(type("string").atMostLength(EVENT_NOTE_MAX)).or("undefined"),
  /** Without `id`: see NewEventId. */
  "newId?": NewEventId.or("undefined"),
  /** With `id`: refused with recordChanged if the event changed since `version`. */
  "version?": "string | undefined",
}).narrow(
  (e, ctx) =>
    e.startsAt <= e.endsAt || ctx.reject({ message: "The event must not end before it starts" }),
);

/** The id prefix of a booked conference on the calendar; it is a slot, not a stored event. */
export const CONFERENCE_EVENT = "conference-";

/** The id prefix of a group's meeting on the calendar (issue 510); it comes from the group's schedule. */
export const GROUP_EVENT = "group-meeting-";

/** The group behind a meeting's event ID ("group-meeting-<group>-2026-12-09"), if it is one. */
export const groupOfEvent = (eventId: string) =>
  eventId.startsWith(GROUP_EVENT)
    ? eventId.slice(GROUP_EVENT.length, -"-2026-12-09".length)
    : undefined;

/**
 * A shared event staff added by hand, which they may change: not a due date, project, personal
 * event, booked conference or group meeting.
 */
export const isSchoolEvent = (e: {
  id: string;
  kind: string;
  ownerId?: string | null | undefined;
  workKind?: string | null | undefined;
}) =>
  !e.ownerId &&
  !e.workKind &&
  !e.id.startsWith(CONFERENCE_EVENT) &&
  !e.id.startsWith(GROUP_EVENT) &&
  !(SchoolEventKind(e.kind) instanceof type.errors);

export type NewPersonalEvent = typeof NewPersonalEvent.infer;
export type SchoolEventInput = typeof SchoolEventInput.infer;
export type CalendarFeedLink = typeof CalendarFeedLink.infer;

export const calendarProcedures = {
  events: api
    .route({
      method: "GET",
      path: "/me/calendar/events",
      summary:
        "Events the signed-in person sees on school dates from to to (both inclusive), soonest first. A parent may narrow to one child; teachers may opt into events from other sections.",
    })
    .errors({ FORBIDDEN: {} })
    .input(CalendarRange)
    .output(CalendarEvent.array()),
  sections: api
    .route({
      method: "GET",
      path: "/me/calendar/sections",
      summary:
        "Classes whose events the signed-in person sees: taught, taken, or a child's. For a parent, studentIds names which of their children take it.",
    })
    .output(
      Section.pick("id", "courseName", "gradeLevel")
        .merge({
          studentIds: PersonId.array(),
        })
        .array(),
    ),
  otherSections: api
    .route({
      method: "GET",
      path: "/me/calendar/other-sections",
      summary: "Other teachers' classes, grouped by grade, for a teacher to choose",
    })
    .errors({ FORBIDDEN: {} })
    .output(Section.pick("id", "courseName", "gradeLevel").array()),
  event: api
    .route({
      method: "GET",
      path: "/me/calendar/events/{id}",
      summary:
        "One event the signed-in person sees; NOT_FOUND for any other, the same as for one that doesn't exist",
    })
    .errors({ NOT_FOUND: {} })
    .input(EventAt)
    .output(CalendarEventDetail),
  updatePersonal: api
    .route({
      method: "PUT",
      path: "/me/calendar/events/{id}",
      summary: "Change the signed-in person's own event",
    })
    .errors({ NOT_FOUND: {} })
    .input(PersonalEventChange)
    .output(CalendarEvent),
  audience: api
    .route({
      method: "POST",
      path: "/calendar/audience",
      summary:
        "Who a shared event for this audience would reach today, before it is saved. Needs manageCalendar",
    })
    .meta({ reads: true })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(Audience)
    .output(
      type({
        /** Students still at the school; left out for someone who may not see that class list. */
        "students?": "number.integer | undefined",
        /** It also goes on the school's public calendar link. */
        public: "boolean",
      }),
    ),
  createPersonal: api
    .route({
      method: "POST",
      path: "/me/calendar/events",
      summary: "Add a personal event only the signed-in person sees",
    })
    .input(NewPersonalEvent)
    .output(CalendarEvent),
  saveSchoolEvent: api
    .route({
      method: "PUT",
      path: "/calendar/events",
      summary:
        "Add or change a shared event for the school, a grade or a class. Needs manageCalendar (Principal and Office by default)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(SchoolEventInput)
    .output(CalendarEvent),
  deleteEvent: api
    .route({
      method: "DELETE",
      path: "/calendar/events/{id}",
      summary:
        "Delete the person's own event, or a shared one with manageCalendar. Undo it with restoreEvent",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id: "string" }))
    .output(type({ id: "string" })),
  restoreEvent: api
    .route({
      method: "POST",
      path: "/calendar/events/{id}/restore",
      summary: "Bring back a deleted event as it was, for whoever may delete it",
    })
    .errors({ NOT_FOUND: {} })
    .input(type({ id: "string" }))
    .output(type({ id: "string" })),
  /**
   * An iCal (RFC 5545) feed: "me" is everything the viewer sees plus due dates,
   * "section" is one class, "public" is school-wide events with no student names,
   * "event" is the one event `eventId` on `date`, with the same UID as in the person's feed.
   */
  feed: api
    .route({ method: "GET", path: "/me/calendar/feed.ics", summary: "A calendar file to import" })
    .errors({ NOT_FOUND: {}, FORBIDDEN: {} })
    .input(
      type({
        scope: "'me' | 'section' | 'public' | 'event'",
        "sectionId?": SectionId.or("undefined"),
        "eventId?": "string | undefined",
        "date?": "string.date.iso.date | undefined",
      }),
    )
    .output(type({ name: "string", filename: "string", ics: "string" })),
  feedLink: api
    .route({
      method: "GET",
      path: "/me/calendar/feed",
      summary:
        "The person's private feed link, or one class's; FORBIDDEN when feeds are off for them",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(FeedOf)
    .output(CalendarFeedLink),
  resetFeed: api
    .route({
      method: "POST",
      path: "/me/calendar/feed/reset",
      summary: "Replace the feed link; the old link stops working",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(FeedOf)
    .output(CalendarFeedLink),
  feedSettings: api
    .route({
      method: "GET",
      path: "/admin/calendar-feeds",
      summary: "Feed switches. Principal only",
    })
    .errors({ FORBIDDEN: {} })
    .output(FeedSettings),
  setFeedSettings: api
    .route({
      method: "PUT",
      path: "/admin/calendar-feeds",
      summary:
        "Turn feeds off school-wide or by role, and the public feed on or off. Principal only",
    })
    .errors({ FORBIDDEN: {} })
    .input(FeedSettings)
    .output(FeedSettings),
};
