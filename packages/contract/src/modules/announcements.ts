import "../arktype.config.ts";
import { type } from "arktype";
import { apiErrors } from "../errors.ts";
import { api, id, postRead } from "../procedure.ts";
import { IsoDateTime, SchoolScoped } from "../record.ts";
import { Audience, Person, PersonId } from "../schemas.ts";

/**
 * Who an announcement is for: a family audience (shared with the calendar), all staff, or one of the
 * school's own staff groups (issue 492), or a group that isn't a class: its families or the staff who
 * run it (issue 509). Staff audiences never reach families or students.
 */
/** A group that isn't a class: its families or the staff who run it. Memo items use it too. */
export const GroupAudience = type({
  scope: "'group'",
  groupId: "string",
  to: "'families' | 'staff'",
});

export const AnnouncementAudience = type.or(
  Audience,
  { scope: "'staff'" },
  { scope: "'staffGroup'", groupId: "string" },
  GroupAudience,
);

/** Who an emergency alert's notice in the app is for: the school's setting at the moment it was sent. */
export const AlertTo = type("'families' | 'familiesAndStaff'");
export type AlertTo = typeof AlertTo.infer;

export const Announcement = SchoolScoped.merge({
  authorId: PersonId,
  audience: AnnouncementAudience,
  title: "string",
  body: "string",
  publishedAt: IsoDateTime,
  /** Set when the author changed it after posting, so readers know the text moved. */
  "editedAt?": IsoDateTime.or("undefined"),
  urgent: "boolean",
  /** Set only on an emergency alert's notice (issue 734): who it was for when it was sent. */
  "alertTo?": AlertTo.or("undefined"),
});

/** An announcement as readers see it: who sent it, and which class for a class notice. */
export const AnnouncementCard = Announcement.merge({
  author: Person.pick("givenName", "familyName", "arabicName"),
  /** A school or grade notice from the principal or office shows this role instead of a name. */
  "postedAs?": "'principal' | 'office' | undefined",
  "courseName?": "string | undefined",
  /** The staff group's or group's name for a group notice; unset once the group is deleted. */
  "groupName?": "string | undefined",
  /** Only for who may change it: send it with an edit, so newer changes aren't replaced unasked. */
  "version?": "string | undefined",
});

export type AnnouncementAudience = typeof AnnouncementAudience.infer;
export type Announcement = typeof Announcement.infer;
export type AnnouncementCard = typeof AnnouncementCard.infer;

const Reader = Person.pick("id", "givenName", "familyName", "arabicName");

/** What a poster writes; `create` adds the audience and `update` the id. */
export const AnnouncementInput = type({
  title: type("string.trim").to("1 <= string <= 120"),
  body: type("string.trim").to("1 <= string <= 5000"),
  urgent: type("boolean").default(false),
});

export const announcementsProcedures = {
  list: api
    .route({
      method: "GET",
      path: "/announcements",
      summary:
        "Announcements the signed-in person, or one of their students, receives, newest first",
    })
    .errors({ FORBIDDEN: {} })
    .input(type({ "studentId?": PersonId.or("undefined"), "announcementId?": id.or("undefined") }))
    .output(AnnouncementCard.array()),
  /** How many families, or staff for a staff audience, a post would reach, shown beside Post. */
  reach: postRead
    .route({
      method: "POST",
      path: "/announcements/reach",
      summary:
        "How many families, or staff for a staff audience, an announcement reaches. Changes nothing",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ audience: AnnouncementAudience }))
    .output(type({ families: "number.integer", staff: "number.integer" })),
  /**
   * The school's staff groups, for the staff audience choice, each saying whether the viewer is in it
   * today. Those who post to all staff or work on the memo get every group; those who post only to
   * their own groups get those (issue 566).
   */
  staffGroups: api
    .route({
      method: "GET",
      path: "/announcements/staff-groups",
      summary:
        "The staff groups an announcement or memo item can go to. Needs postAllStaff, a memo ability, or postStaffChannel for the viewer's own groups",
    })
    .errors({ FORBIDDEN: {} })
    .output(type({ id: "string", name: "string", member: "boolean" }).array()),
  /** The school's groups that aren't classes, by name only, for the audience choice: their families or their staff. */
  groups: api
    .route({
      method: "GET",
      path: "/announcements/groups",
      summary:
        "The school's groups that aren't classes an announcement can go to, names only. Needs sendAnnouncements or postAllStaff school-wide",
    })
    .errors({ FORBIDDEN: {} })
    .output(type({ id: "string", name: "string" }).array()),
  /** A teacher posts to their own class; who posts to a grade, the school, all staff or a staff group is the school's grant (canAnnounce). */
  create: api
    .route({ method: "POST", path: "/announcements", summary: "Post an announcement" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(AnnouncementInput.merge({ audience: AnnouncementAudience }))
    .output(AnnouncementCard),
  /** The author changes the text; the audience stays. */
  update: api
    .route({ method: "PATCH", path: "/announcements/{id}", summary: "Edit an announcement" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(AnnouncementInput.merge({ id, "version?": "string | undefined" }))
    .output(AnnouncementCard),
  /** A staff member opened a staff notice meant for them (issue 470). Family notices keep no read marks. */
  markRead: api
    .route({
      method: "POST",
      path: "/announcements/{id}/read",
      summary: "Mark a staff notice as read by the signed-in staff member",
    })
    .errors({ NOT_FOUND: {} })
    .input(type({ id }))
    .output(type({ ok: "boolean" })),
  /** Who a staff notice reaches today and who of them has opened it. The author or the principal. */
  readers: api
    .route({
      method: "GET",
      path: "/announcements/{id}/readers",
      summary: "Who has and hasn't read a staff notice. Its author, or who may change any notice",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id }))
    .output(type({ read: Reader.array(), unread: Reader.array() })),
  /** Sends the notice again, by inbox, email and push, to only the staff who haven't read it. */
  remind: api
    .route({
      method: "POST",
      path: "/announcements/{id}/remind",
      summary: "Send a staff notice again to the staff who haven't read it",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id }))
    .output(type({ reminded: "number.integer" })),
  /** The author, or the principal, takes a notice down. */
  delete: api
    .route({ method: "DELETE", path: "/announcements/{id}", summary: "Delete an announcement" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id }))
    .output(type({ ok: "boolean" })),
};
