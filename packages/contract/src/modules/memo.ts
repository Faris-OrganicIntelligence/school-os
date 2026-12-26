import "../arktype.config.ts";
import { type } from "arktype";
import { ClockTime, QueryInteger } from "../formats.ts";
import { api, id } from "../procedure.ts";
import { IsoDate, IsoDateTime, SchoolScoped } from "../record.ts";
import { Person, PersonId } from "../schemas.ts";
import { GroupAudience } from "./announcements.ts";

/**
 * The weekly memo (issue 481): one set of parts a week, each for its own audience, so every reader
 * sees only the parts meant for them. All staff add parts, or only those the school chooses; a
 * reviewer publishes.
 */

/** Who of a school or grade a part reaches. "both" also reaches the staff a school notice reaches. */
export const MEMO_READERS = ["parents", "students", "both"] as const;
export const MemoReaders = type.enumerated(...MEMO_READERS);

/**
 * The whole school's families, one grade's, all staff, one staff group, or the families or staff of a
 * group that isn't a class (issue 609). A memo has no class parts.
 */
export const MemoAudience = type.or(
  { scope: "'school'", to: MemoReaders },
  { scope: "'grade'", gradeLevel: "number.integer", to: MemoReaders },
  { scope: "'staff'" },
  { scope: "'staffGroup'", groupId: "string" },
  GroupAudience,
);

/** The pages a part's one button may open. Never an outside address. */
export const MEMO_PLACES = ["surveys", "lunch", "conferences", "calendar"] as const;
export const MemoPlace = type.enumerated(...MEMO_PLACES);

/** When a part happens, as it is saved: a day of its own, or a shared calendar event's. */
const MemoDay = type({ kind: "'day'", day: "string.date.iso.date" });
const MemoEventLink = type({ kind: "'event'", eventId: "string >= 1" });
export const MemoWhen = type.or(MemoDay, MemoEventLink);

/** Waiting for review, sent back to its author with a note, approved for the memo, or out. */
export const MemoStatus = type("'submitted' | 'returned' | 'approved' | 'published'");

/** A sent part the reader had and no longer has. */
const TakenOut = type({
  id: "string",
  "heading?": "string | undefined",
  "on?": IsoDateTime.or("undefined"),
});

export const MemoItem = SchoolScoped.merge({
  /** The Monday of the memo's week. */
  weekOf: IsoDate,
  authorId: PersonId,
  author: Person.pick("givenName", "familyName", "arabicName"),
  heading: "string",
  body: "string",
  audience: MemoAudience,
  /**
   * A linked event's day and time are read from the calendar each time. A reader who may not see
   * the event, or whose event is gone, gets no `when`; the author and reviewers keep the link.
   */
  "when?": type
    .or(
      MemoDay,
      MemoEventLink.merge({
        "event?": type({ startsAt: "string", endsAt: "string", allDay: "boolean" }).or("undefined"),
      }),
    )
    .or("undefined"),
  /**
   * The button, when the signed-in person can use its page. The author and reviewers also get one
   * they can't use (`usable: false`), so that changing the part keeps it.
   */
  "button?": type({ place: MemoPlace, usable: "boolean" }).or("undefined"),
  /** The staff group's or group's name; left out for someone who may not be told of the group. */
  "groupName?": "string | undefined",
  /** It goes to a private group (or a deleted one): a writer's printed copy leaves it out. */
  "privateGroup?": "true | undefined",
  status: MemoStatus,
  /** Why the reviewer sent it back; only its author and reviewers get it. */
  "note?": "string | undefined",
  /** Set when it changed after it was published, so readers see "Changed" and the day. */
  "editedAt?": IsoDateTime.or("undefined"),
  /** Published and no longer on this day: its date was removed, or its event deleted. */
  "notOn?": IsoDateTime.or("undefined"),
  /** The week it left unsent; only its author and reviewers get it. */
  "movedFrom?": IsoDate.or("undefined"),
  /**
   * Its date or event is over before its memo goes out, or its linked event or group was deleted: it
   * doesn't go until someone changes or removes it. Only its author and reviewers get this.
   */
  "held?": "'past' | 'eventGone' | 'groupGone' | undefined",
  /** Taken out of its memo; only given to whoever can still put it back. */
  "removed?": "true | undefined",
  /** What undoes the last checking action or removal, for whoever may; gone once a memo goes out. */
  "undo?": "string | undefined",
  /** The week that action took it out of, while it can be undone. */
  "undoFrom?": IsoDate.or("undefined"),
  /** It waits for a checker although the school checks nothing: its writer may not add unchecked. */
  "mustCheck?": "true | undefined",
  /** What an editor opens with; only the author and reviewers get it. See `edit`. */
  "version?": "string | undefined",
});

/** A weekday, 1 Monday to 7 Sunday, and a time on the school's clock. */
const Weekday = type("1 <= number.integer <= 7");

/** How the school's memo goes out (issue 858); the school changes these in School settings. */
export const MemoSettings = type({
  /** Goes out by itself; off, someone sends it. */
  auto: "boolean",
  day: Weekday,
  time: ClockTime,
  /** The last time to add a part: that day and time on or before the memo goes out. */
  addByDay: Weekday,
  addByTime: ClockTime,
  /** A part goes out only once someone checked it. */
  check: "boolean",
  /**
   * All staff may add a part; off, only roles with `contributeToMemo` and those who check. While
   * parts aren't checked, it is only those either way.
   */
  allStaff: "boolean",
  /** No memo goes out by itself in a week whose school days are all holidays. */
  skipNoSchool: "boolean",
  /**
   * Minutes without another change before readers hear that a sent part's day or time changed, so
   * several edits make one notice.
   */
  changeWait: "0 <= number.integer <= 1440",
});
export const DEFAULT_MEMO_SETTINGS: typeof MemoSettings.infer = {
  auto: true,
  day: 5,
  time: "16:00",
  addByDay: 4,
  addByTime: "15:00",
  check: true,
  allStaff: true,
  skipNoSchool: true,
  changeWait: 10,
};

/** The settings, and the week whose memo takes this week's items, once this one's time passed unsent. */
const MemoSettingsView = MemoSettings.merge({ "nextWeekOf?": IsoDate.or("undefined") });

/** Where one week's memo stands, for those who write or check it. */
export const MemoSchedule = type({
  checked: "boolean",
  state: "'waiting' | 'sent' | 'nothing' | 'skipped' | 'missed'",
  /** When it went out, or was found not to. */
  "at?": IsoDateTime.or("undefined"),
  /** When it goes out by itself, and the last time to add a part; only while that is on. */
  "sendsAt?": IsoDateTime.or("undefined"),
  "addBy?": IsoDateTime.or("undefined"),
  /** Every school day that week is a holiday, so it won't go out by itself. */
  noSchool: "boolean",
  changeWait: "number.integer",
});

/** Whom a reviewer previews the memo as. */
export const MemoPreviewReader = type("'parent' | 'student' | 'staff'");

export type MemoReaders = typeof MemoReaders.infer;
export type MemoAudience = typeof MemoAudience.infer;
export type MemoPlace = typeof MemoPlace.infer;
export type MemoWhen = typeof MemoWhen.infer;
export type MemoStatus = typeof MemoStatus.infer;
export type MemoItem = typeof MemoItem.infer;
export type MemoSettings = typeof MemoSettings.infer;
export type MemoSchedule = typeof MemoSchedule.infer;
export type MemoPreviewReader = typeof MemoPreviewReader.infer;

const ItemInput = type({
  heading: type("string.trim").to("1 <= string <= 120"),
  body: type("string.trim").to("1 <= string <= 2000"),
  audience: MemoAudience,
  "when?": MemoWhen.or("undefined"),
  "button?": MemoPlace.or("undefined"),
});
export const memoProcedures = {
  /** This week's memo, or another week's: what the signed-in person may see of it. */
  week: api
    .route({
      method: "GET",
      path: "/memo",
      summary:
        "One week's memo: published items meant for the signed-in person, their own items, and for a reviewer every item",
    })
    .input(type({ "weekOf?": "string.date.iso.date | undefined" }))
    .output(
      type({
        weekOf: IsoDate,
        items: MemoItem.array(),
        mayContribute: "boolean",
        mayReview: "boolean",
        /** The Monday of the school's week today: an unsent part from before it has passed. */
        thisWeek: IsoDate,
        today: IsoDate,
        /**
         * Sent parts of this week that the signed-in person had and no longer has. `heading` is
         * left out unless the part was taken out and its remover chose to name it.
         */
        takenOut: TakenOut.array(),
        /** The grades the school teaches, for a contributor's audience choice; empty for others. */
        gradeLevels: "number.integer[]",
        "schedule?": MemoSchedule.or("undefined"),
      }),
    ),
  add: api
    .route({ method: "POST", path: "/memo", summary: "Add an item to a week's memo, for review" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(ItemInput.merge({ weekOf: "string.date.iso.date" }))
    .output(MemoItem),
  /** Its author before it is approved, or a reviewer at any time. */
  edit: api
    .route({ method: "PATCH", path: "/memo/{id}", summary: "Change a memo item" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    // `version`: what the editor opened with. A change since is refused with `recordChanged`.
    .input(ItemInput.merge({ id, "version?": "string <= 20000 | undefined" }))
    .output(MemoItem),
  review: api
    .route({
      method: "POST",
      path: "/memo/{id}/review",
      summary: "Approve a memo item, send it back with a note, or move it to next week",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(
      type({
        id,
        decision: type.or(
          { kind: "'approve'" },
          { kind: "'sendBack'", note: type("string.trim").to("1 <= string <= 500") },
          { kind: "'nextWeek'" },
        ),
      }),
    )
    .output(MemoItem),
  remove: api
    .route({
      method: "POST",
      path: "/memo/{id}/remove",
      summary:
        "Take out an item: your own while it hasn't gone out, or any one, sent or not, if you check the memo",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    // `hideHeading`: readers of a sent one are told an item was taken out, without naming it.
    .input(type({ id, "hideHeading?": "boolean | undefined" }))
    .output(MemoItem),
  undo: api
    .route({
      method: "POST",
      path: "/memo/{id}/undo",
      summary: "Undo the last checking action or removal, until the memo goes out",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, CONFLICT: {} })
    .input(type({ id, token: "string" }))
    .output(MemoItem),
  /** What waits for the signed-in person, for Home. */
  needs: api
    .route({
      method: "GET",
      path: "/memo/needs",
      summary: "Items waiting for you to check, and your own items that were sent back",
    })
    .output(
      type({
        toCheck: "number.integer",
        /** The week whose page shows the first of them. */
        "checkWeekOf?": IsoDate.or("undefined"),
        sentBack: MemoItem.array(),
      }),
    ),
  /** "Send it now": the checked parts go out, the rest move to a later week. Once a week. */
  publish: api
    .route({
      method: "POST",
      path: "/memo/publish",
      summary: "Send a week's memo now and tell the people it reaches. Needs reviewMemo",
    })
    .errors({ FORBIDDEN: {}, CONFLICT: {} })
    .input(type({ weekOf: "string.date.iso.date" }))
    .output(type({ published: "number.integer", moved: "number.integer" })),
  /** What sending a week's memo now would do, to ask before doing it. */
  sendPlan: api
    .route({
      method: "GET",
      path: "/memo/send-plan",
      summary: "Count the parts and people a week's memo would go to. Needs reviewMemo",
    })
    .errors({ FORBIDDEN: {} })
    .input(type({ weekOf: "string.date.iso.date" }))
    .output(
      type({
        parts: "number.integer",
        unchecked: "number.integer",
        parents: "number.integer",
        students: "number.integer",
        staff: "number.integer",
      }),
    ),
  preview: api
    .route({
      method: "GET",
      path: "/memo/preview",
      summary:
        "A week's parts that will go out, as a parent or student of a grade, or a staff member, would get them. Needs reviewMemo",
    })
    .errors({ FORBIDDEN: {} })
    .input(
      type({
        weekOf: "string.date.iso.date",
        reader: MemoPreviewReader,
        "gradeLevel?": QueryInteger.or("undefined"),
      }),
    )
    .output(type({ items: MemoItem.array(), takenOut: TakenOut.array() })),
  settings: api
    .route({
      method: "GET",
      path: "/memo/settings",
      summary: "How the school's memo goes out. Needs changeSchoolSettings",
    })
    .errors({ FORBIDDEN: {} })
    .output(MemoSettingsView),
  setSettings: api
    .route({
      method: "PATCH",
      path: "/memo/settings",
      summary: "Change how the school's memo goes out. Needs changeSchoolSettings",
    })
    .errors({ FORBIDDEN: {} })
    .input(MemoSettings.partial())
    .output(MemoSettingsView),
};
