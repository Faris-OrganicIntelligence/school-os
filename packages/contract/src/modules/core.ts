import "../arktype.config.ts";
import { type } from "arktype";
import { apiErrors } from "../errors.ts";
import { BySection, api, postRead } from "../procedure.ts";
import { AuditEntry } from "../audit-entry.ts";
import { RoleGrant, RoleScope, StaffGroup, StaffRole } from "../staff-roles.ts";
import { Ability } from "../abilities.ts";
import { Id, IsoDate } from "../record.ts";
import {
  CoverGrant,
  Language,
  Notice,
  Person,
  PersonId,
  PrintSettings,
  PushSubscription,
  School,
  Section,
  SectionId,
} from "../schemas.ts";

// A small fixed palette, so every tint has a token that passes contrast in both themes (ADR 0006).
export const ClassColor = type("'blue' | 'teal' | 'green' | 'amber' | 'rose' | 'violet'");

/**
 * A student on a class roster. `custody` tells staff to ask the office before releasing the child
 * or sharing details; the custody notes themselves stay with the office (docs/privacy.md).
 */
export const RosterEntry = Person.merge({
  "custody?": "'askOffice' | undefined",
  "leaves?": type("string")
    .or("undefined")
    .describe("Last day, for a student whose leaving date is ahead.", "self"),
});

/** A palette search result and where it opens (issue 476). Names only: nothing else about a person. */
const SearchResult = type.or(
  Person.pick("id", "givenName", "familyName", "arabicName", "gradeLevel").merge({
    kind: "'student'",
    href: "string",
  }),
  { kind: "'class'", id: SectionId, name: "string", href: "string" },
);

/** Cover running today or still to come (issue 732). Names only: nothing else about either person. */
const CoverEntry = type({
  id: Id,
  sectionId: SectionId,
  courseName: "string",
  room: "string",
  teacher: Person.pick("id", "givenName", "familyName", "arabicName"),
  startsOn: IsoDate,
  endsOn: IsoDate,
  grantedBy: Person.pick("givenName", "familyName", "arabicName"),
});

export type CoverEntry = typeof CoverEntry.infer;
export type ClassColor = typeof ClassColor.infer;
export type RosterEntry = typeof RosterEntry.infer;

export const nameTarget = type.or(
  { kind: "'person'", id: PersonId },
  { kind: "'section'", id: SectionId },
  { kind: "'studentGroup'", id: Id },
  { kind: "'staffGroup'", id: Id },
);
export type NameTarget = typeof nameTarget.infer;
export const nickname = type("string.trim")
  .to(type("2 <= string <= 80").matching(/^[\p{Script=Arabic}\p{Script=Latin}\p{M}0-9 .'’-]+$/u))
  .narrow(
    (text, ctx) =>
      (text.match(/\p{L}/gu)?.length ?? 0) >= 2 || ctx.reject({ message: "Invalid input" }),
  );
const nameChange = type.or(
  { kind: "'add'", target: nameTarget, name: nickname },
  { kind: "'suggest'", target: nameTarget, name: nickname },
  { kind: "'approve'", id: Id },
  { kind: "'revoke'", id: Id },
);

// Remember identifiers only. A new search always decides whether the viewer may see a name.
export const RECENT_KINDS = [
  "student",
  "staff",
  "class",
  "group",
  "staffGroup",
  "message",
  "thread",
  "document",
  "note",
  "announcement",
  "channel",
  "event",
  "project",
  "survey",
  "discussion",
  "meal",
  "decision",
] as const;
export const recentRecord = type({
  kind: type.enumerated(...RECENT_KINDS),
  id: Id.atMostLength(160),
});
export type RecentRecord = typeof recentRecord.infer;

const searchQuery = type({
  query: type("string.trim").to(type("string <= 160").matching(/^[^\p{Cc}]*$/u)),
  "sectionId?": SectionId.or("undefined"),
  "recent?": recentRecord.array().atMostLength(10).or("undefined"),
  "includeMap?": type("boolean")
    .or("undefined")
    .describe("Return a small School map for the records in this answer.", "self"),
});
const source = type({ title: "string", href: "string" });
const meeting = type({
  days: "number.integer[]",
  startsAt: "number.integer",
  endsAt: "number.integer",
  "room?": "string | undefined",
});
const decision = type({
  summary: "string | null",
  resolver: "string | null",
  at: "string",
  reopenedAt: "string | null",
  sources: source.array(),
});
const hit = source.merge({
  id: Id,
  kind: recentRecord.get("kind"),
  "detail?": "string | undefined",
  "nameTarget?": nameTarget

    .or("undefined")
    .describe("Present only if the caller may review nicknames for this result.", "self"),
  "arabicName?": "string | undefined",
  "gradeLevel?": "number.integer | undefined",
  "answer?": type
    .or(
      { kind: "'teachers'", names: "string[]" },
      { kind: "'meeting'", meeting },
      { kind: "'decision'", decisions: decision.array() },
    )
    .or("undefined"),
});
export type SchoolHit = typeof hit.infer;
const map = type({
  kind: "string",
  terms: "string[]",
  meaning: "string",
  fields: "Record<string, string>",
  links: type({ via: "string", to: "string" }).array(),
  guard: "string",
  names: "string[]",
})
  .array()
  .atMostLength(3)
  .or("undefined");
const schoolResults = type.or(
  { kind: "'FOUND'", "map?": map, items: hit.array() },
  { kind: "'AMBIGUOUS'", "map?": map, items: hit.array(), next: "'choose'" },
  { kind: "'NOT_FOUND'", items: [], next: "'refine'" },
  { kind: "'INVALID_FILTER'", items: [], next: "'edit'" },
);
export type SchoolResults = typeof schoolResults.infer;

export const coreProcedures = {
  // POST keeps names and search terms out of URLs and access logs.
  find: postRead
    .route({ method: "POST", path: "/me/find", summary: "Find records I may open" })
    .input(searchQuery)
    .output(schoolResults),
  answer: postRead
    .route({
      method: "POST",
      path: "/me/answer",
      summary: "Answer a question with readable school records",
    })
    .input(searchQuery)
    .output(schoolResults),
  names: postRead
    .route({ method: "POST", path: "/me/names", summary: "Review nicknames for a record" })
    .input(nameTarget)
    .output(type({ id: Id, name: "string", approved: "boolean" }).array()),
  changeName: api
    .route({
      method: "POST",
      path: "/me/names/change",
      summary: "Add, approve or withdraw a nickname",
    })
    .input(nameChange)
    .output(type({ id: Id })),
  me: api
    .route({
      method: "GET",
      path: "/me/context",
      summary: "Who is signed in, their school, and the students they can see",
    })
    .output(
      type({
        /** `runsGroup`: they run a group and their roles alone don't show Groups, for the menu. */
        person: Person.merge({ "runsGroup?": "true | undefined" }),
        school: School,
        /** A parent's children, or the student themself. Empty for staff. */
        /** `left`: the student no longer attends; past records stay, class pages are closed. */
        students: Person.merge({
          "left?": "true | undefined",
          "lastDay?": "string | undefined",
        }).array(),
        /** The day the school is on, YYYY-MM-DD. Screens treat it as today. */
        today: "string",
        /** Whether `?` and the `g` sequences work for this person (WCAG 2.1.4, issue 475). */
        singleKeyShortcuts: "boolean",
        /** Whether Enter alone sends in Messages and Staff Hub, on a physical keyboard (issue 747). */
        enterToSend: "boolean",
      }),
    ),
  viewers: api
    .route({
      method: "GET",
      path: "/dev/viewers",
      summary: "Development only: the people the View as switch offers",
    })
    .output(Person.array()),
  setLanguage: api
    .route({
      method: "PUT",
      path: "/me/language",
      summary:
        "Save the signed-in person's language on their account (#25). Only a language the school offers",
    })
    .input(type({ language: Language }))
    .errors({ BAD_REQUEST: apiErrors.BAD_REQUEST })
    .output(type({ ok: "boolean" })),
  setSingleKeyShortcuts: api
    .route({
      method: "PUT",
      path: "/me/single-key-shortcuts",
      summary:
        "Turn the signed-in person's single-key shortcuts (`?` and the `g` sequences) on or off (issue 475)",
    })
    .input(type({ on: "boolean" }))
    .output(type({ ok: "boolean" })),
  setEnterToSend: api
    .route({
      method: "PUT",
      path: "/me/enter-to-send",
      summary: "Choose whether Enter alone sends the signed-in person's messages (issue 747)",
    })
    .input(type({ on: "boolean" }))
    .output(type({ ok: "boolean" })),
  setPrintSettings: api
    .route({
      method: "PUT",
      path: "/school/print-settings",
      summary:
        "The school's paper size and whether printouts with student details say so (issue 672)",
    })
    .errors({ FORBIDDEN: {} })
    // Only the settings that changed, so two people saving at once don't undo each other.
    .input(PrintSettings.partial())
    .output(type("undefined")),
  setStaffAlerts: api
    .route({
      method: "PUT",
      path: "/school/staff-alerts",
      summary:
        "Whether staff see emergency alerts in the app, from the next alert on (issue 734). Needs changeSchoolSettings",
    })
    .errors({ FORBIDDEN: {} })
    .input(type({ on: "boolean" }))
    .output(type("undefined")),
  permissions: api
    .route({
      method: "GET",
      path: "/admin/permissions",
      summary:
        "Staff roles, who holds each, teachers and staff with no role yet, and the log of permission changes and cover grants newest first. Needs manageRoles",
    })
    .errors({ FORBIDDEN: {} })
    .output(
      type({
        roles: StaffRole.array(),
        grants: RoleGrant.array(),
        /** Staff groups, with who is in each today. */
        /** `version` only on the groups the viewer may change: send it with a save. */
        groups: StaffGroup.merge({
          memberIds: PersonId.array(),
          "version?": "string | undefined",
        }).array(),
        /** Every class, to limit a role to some of them. */
        sections: Section.pick("id", "courseName", "gradeLevel", "room").array(),
        /** Everyone with the admin role: the people who hold staff roles. */
        admins: Person.array(),
        /** Teachers, and staff an import added with no role yet: who can be given or lose the teacher role (issue 284). */
        staff: Person.array(),
        log: AuditEntry.array(),
      }),
    ),
  setTeacher: api
    .route({
      method: "PUT",
      path: "/admin/permissions/{personId}/teacher",
      summary:
        "Give or take the teacher role from a teacher or staff with no role yet. Principal only; logged (issue 284)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ personId: PersonId, teacher: "boolean" }))
    .output(Person),
  saveRole: api
    .route({
      method: "POST",
      path: "/admin/roles",
      summary:
        "Make a staff role, or change one by its id. Abilities past the privacy table need `confirmed`. Needs manageRoles; logged (issue 380)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        "id?": "string | undefined",
        name: StaffRole.get("name"),
        abilities: Ability.array(),
        confirmed: type("boolean").default(false),
      }),
    )
    .output(StaffRole),
  deleteRole: api
    .route({
      method: "DELETE",
      path: "/admin/roles/{roleId}",
      summary: "Delete a staff role nobody holds. Needs manageRoles; logged (issue 380)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ roleId: "string" }))
    .output(type({ ok: "boolean" })),
  saveGroup: api
    .route({
      method: "POST",
      path: "/admin/groups",
      summary:
        "Make a staff group, or change one by its id: who is in it and the roles they get. Needs manageRoles; logged (issue 382)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(StaffGroup.partial("id").merge({ "version?": "string | undefined" }))
    .output(StaffGroup),
  deleteGroup: api
    .route({
      method: "DELETE",
      path: "/admin/groups/{groupId}",
      summary:
        "Delete a staff group; its people lose the roles they had through it. Needs manageRoles; logged (issue 382)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ groupId: "string" }))
    .output(type({ ok: "boolean" })),
  giveRole: api
    .route({
      method: "PUT",
      path: "/admin/roles/{roleId}/people/{personId}",
      summary:
        "Give someone a staff role for the school, some grades or some classes, or change those limits. Needs manageRoles; logged (issue 380)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ roleId: "string", personId: PersonId, scope: RoleScope }))
    .output(RoleGrant),
  takeRole: api
    .route({
      method: "DELETE",
      path: "/admin/roles/{roleId}/people/{personId}",
      summary:
        "Take a staff role from someone. The last person with full access keeps it. Needs manageRoles; logged (issue 380)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ roleId: "string", personId: PersonId }))
    .output(type({ ok: "boolean" })),
  sections: api
    .route({
      method: "GET",
      path: "/me/sections",
      summary: "Classes the signed-in person may see: their own, or one child's",
    })
    .errors({ FORBIDDEN: {} })
    .input(type({ "studentId?": PersonId.or("undefined") }))
    .output(Section.array()),
  roster: api
    .route({
      method: "GET",
      path: "/sections/{sectionId}/roster",
      summary: "Students in a class, for its teachers, the principal and the office",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(BySection)
    .output(RosterEntry.array()),
  departed: api
    .route({
      method: "GET",
      path: "/sections/{sectionId}/departed",
      summary:
        "Students who were in a class until they left the school, for who may see its roster",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(BySection)
    .output(Person.merge({ "lastDay?": "string | undefined" }).array()),
  grantCover: api
    .route({
      method: "POST",
      path: "/sections/{sectionId}/cover",
      summary:
        "Let a substitute see the roster and take the register in a class on these dates. Principal and office; logged",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        sectionId: SectionId,
        teacherId: PersonId,
        startsOn: "string.date.iso.date",
        endsOn: "string.date.iso.date",
      }).narrow(
        (r, ctx) =>
          r.startsOn <= r.endsOn || ctx.reject({ message: "startsOn must not be after endsOn" }),
      ),
    )
    .output(CoverGrant),
  covers: api
    .route({
      method: "GET",
      path: "/cover",
      summary: "Cover running today or still to come, soonest first. Principal and office",
    })
    .errors({ FORBIDDEN: {} })
    .output(CoverEntry.array()),
  takeCoverBack: api
    .route({
      method: "DELETE",
      path: "/cover/{id}",
      summary:
        "Take cover back: the substitute loses the class from the next request. Principal and office; logged (issue 732)",
    })
    .errors({ FORBIDDEN: {} })
    .input(type({ id: Id }))
    .output(
      type({
        takenBack: type("boolean").describe(
          "False when it had already ended or been taken back: nothing changed.",
        ),
      }),
    ),
  teachers: api
    .route({
      method: "GET",
      path: "/teachers",
      summary: "Every teacher, to choose a substitute for cover. Principal and office",
    })
    .errors({ FORBIDDEN: {} })
    .output(Person.array()),
  inbox: api
    .route({
      method: "GET",
      path: "/me/inbox",
      summary: "The signed-in person's notices, newest first (issue 124)",
    })
    .output(Notice.array()),
  savePushSubscription: api
    .route({
      method: "PUT",
      path: "/me/push-subscription",
      summary: "Save this device's Web Push subscription for the signed-in person (issue 124)",
    })
    .input(PushSubscription)
    .output(type({ ok: "boolean" })),
  search: postRead
    .route({
      // POST, so the search text stays out of URLs and the logs that keep them (docs/privacy.md).
      method: "POST",
      path: "/me/search",
      summary:
        "Students and classes the signed-in person may already open, whose name matches, at most 10 (issue 476)",
    })
    .input(type({ query: type("string.trim").to("2 <= string <= 100") }))
    .output(SearchResult.array()),
};
