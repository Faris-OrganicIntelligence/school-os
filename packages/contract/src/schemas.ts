import "./arktype.config.ts";
import { type } from "arktype";
import { OffsetDateTime, HttpsUrl } from "./formats.ts";
import { Ability } from "./abilities.ts";
import { Id, IsoDate, NoNul, SchoolScoped } from "./record.ts";
import { isPushServiceEndpoint } from "./endpoints.ts";

/** IDs that are easy to mix up are branded, so a section ID can't go where a person ID belongs. */
export const PersonId = NoNul.brand("PersonId");
export type PersonId = typeof PersonId.infer;
export const SectionId = NoNul.brand("SectionId");
export type SectionId = typeof SectionId.infer;

export const LANGUAGES = ["en", "ar"] as const;
export const Language = type.enumerated(...LANGUAGES);

export const PAPER_SIZES = ["letter", "a4"] as const;

/** How the school's printouts look (issue 672). The school changes these on its School settings page. */
export const PrintSettings = type({
  paperSize: type.enumerated(...PAPER_SIZES),
  /** Printouts that show student or family details say so in their footer. */
  confidentialLine: "boolean",
});
export type PrintSettings = typeof PrintSettings.infer;
export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  paperSize: "letter",
  confidentialLine: true,
};

export const School = type({
  id: Id,
  name: "string",
  shortName: "string",
  /** OKLCH hue (0–360) of the school's one accent colour (ADR 0006). */
  accentHue: "0 <= number <= 360",
  timeZone: "string",
  /** The tool the school uses for tuition and payments until billing moves in (version 1.0). */
  "billingTool?": type({ name: "string", url: "string.url" }).or("undefined"),
  /** Letter grades, highest first: a percent at or above `min` gets `label`. */
  scoreScale: type({ label: "string", min: "number" }).array(),
  gradingPeriods: type({ id: Id, name: "string", startsOn: IsoDate, endsOn: IsoDate }).array(),
  /** The interface languages this school offers. With one, the language switch is hidden. */
  languages: Language.array().atLeastLength(1),
  /** The language for people who haven't chosen one. Must be one of `languages`. */
  defaultLanguage: Language,
  print: PrintSettings.default(() => DEFAULT_PRINT_SETTINGS),
  staffAlerts: "boolean",
}).narrow(
  (s, ctx) =>
    s.languages.includes(s.defaultLanguage) ||
    ctx.reject({
      message: "defaultLanguage must be one of languages",
      relativePath: ["defaultLanguage"],
    }),
);

export const ROLES = ["parent", "student", "teacher", "admin"] as const;
export const Role = type.enumerated(...ROLES);
/** The admin permission sets of #26, now the roles a school starts with (STARTER_ROLES, issue 380). */
export const ADMIN_PERMISSIONS = ["principal", "office", "billing"] as const;
export const AdminPermission = type.enumerated(...ADMIN_PERMISSIONS);

/** One effective staff role (issue 380). */
export const Access = type({
  roleId: type("string").describe("Staff role identifier."),
  roleName: type("string").describe("School name for this role."),
  full: type("boolean").describe("Whether the role grants every ability."),
  abilities: Ability.array().describe("Abilities granted in this scope.", "self"),
  sectionIds: SectionId.array()
    .or("null")
    .describe("Covered classes, or null for the whole school.", "self"),
  gradeLevels: type("number.integer[]").describe("Grades covered in full.", "self"),
});

export const Person = SchoolScoped.merge({
  id: PersonId.describe("Person identifier.", "self"),
  givenName: type("string").describe("Given name on record."),
  familyName: type("string").describe("Family name on record."),
  "arabicName?": type("string | undefined").describe("Full name in Arabic."),
  "arabicGivenName?": type("string | undefined").describe(
    "Arabic given name, keeping compound names whole.",
  ),
  "email?": type("string | undefined").describe("Contact email when shared."),
  "phone?": type("string | undefined").describe("Contact phone number when shared."),
  roles: Role.array().describe("Roles on one account, empty until assigned.", "self"),
  "gradeLevel?": type("0 <= number.integer <= 12")
    .or("undefined")
    .describe("Student grade, with zero for kindergarten.", "self"),
  access: Access.array()
    .describe("Effective staff roles when supplied. Empty grants nothing.", "self")
    .default(() => []),
  "title?": type("string | undefined").describe("Staff job title."),
  "language?": Language.or("undefined").describe("Preferred interface language.", "self"),
});

/** Does this person hold this role? Someone can hold several (issue 119). */
export const hasRole = (
  person: { roles: readonly (typeof Role.infer)[] } | undefined,
  role: typeof Role.infer,
) => person?.roles.includes(role) ?? false;

export const Family = SchoolScoped.merge({
  name: "string",
  guardianIds: PersonId.array(),
  studentIds: PersonId.array(),
});

/**
 * One guardian's link to one student, with what they may do (docs/privacy.md). A child with two
 * homes has one family record per household and a guardianship per parent.
 */
export const Guardianship = SchoolScoped.merge({
  guardianId: PersonId,
  studentId: PersonId,
  /** May read the child's grades and work. */
  seesGrades: "boolean",
  /** Gets school notices and alerts about the child. */
  receivesNotices: "boolean",
  /** May collect the child from school. */
  canPickUp: "boolean",
  /** Lives apart from the child's other guardians: never shares their threads or contact details. */
  separateHousehold: "boolean",
  /** Office only: court orders and pickup limits. Never sent to teachers or other guardians. */
  "custodyNote?": "string | undefined",
});

/** Staff see only "ask the office" for a student with a custody note or a pickup limit (docs/privacy.md). */
export const limitsCustody = (g: { custodyNote?: string | null | undefined; canPickUp: boolean }) =>
  Boolean(g.custodyNote) || !g.canPickUp;

/** A section of a course: what people call "a class". */
export const Section = SchoolScoped.merge({
  id: SectionId.describe("Class identifier.", "self"),
  courseName: type("string").describe("Class name."),
  subject: type("string").describe("Class subject."),
  gradeLevel: type("0 <= number.integer <= 12").describe(
    "Class grade, with zero for kindergarten.",
    "self",
  ),
  teacherIds: PersonId.array().describe("Assigned teachers.", "self"),
  studentIds: PersonId.array().describe("Current and former students.", "self"),
  room: type("string").describe("Classroom."),
  startsAt: type("number.integer").describe(
    "Start in minutes after midnight in school time.",
    "self",
  ),
  endsAt: type("number.integer").describe("End in minutes after midnight in school time.", "self"),
  days: type("(1 <= number.integer <= 7)[]").describe(
    "Meeting days, Monday (1) to Sunday (7).",
    "self",
  ),
  "covering?": type("true")
    .or("undefined")
    .describe("Viewer substitutes today (core.sections only).", "self"),
});

/**
 * A student's place in a section, with dates. `Section.studentIds` keeps everyone ever enrolled, so
 * past results and attendance stay readable; the register lists only enrolments open on the day.
 */
export const Enrolment = SchoolScoped.merge({
  sectionId: SectionId,
  studentId: PersonId,
  startsOn: IsoDate,
  /** Last day in the class; null while still enrolled. */
  endsOn: IsoDate.or("null"),
});

/** One notice in a person's in-app inbox (issue 124). Email, push and SMS are copies of it. */
export const Notice = type({
  id: Id,
  title: "string",
  body: "string",
  emergency: "boolean",
  createdAt: OffsetDateTime,
  "readAt?": OffsetDateTime.or("undefined"),
});
export type Notice = typeof Notice.infer;

/** A browser's Web Push subscription, as `PushManager.subscribe()` returns it (issue 124). */
export const PushSubscription = type({
  // The server POSTs here, so it must be a known browser push service, never an arbitrary host.
  endpoint: HttpsUrl.narrow(
    (value, ctx) =>
      isPushServiceEndpoint(value) ||
      ctx.reject({ message: "A push endpoint must be on a browser push service." }),
  ),
  keys: { p256dh: "string >= 1", auth: "string >= 1" },
});
export type PushSubscription = typeof PushSubscription.infer;

/** A substitute's temporary access to one section: the roster and the register, never the gradebook. */
export const CoverGrant = SchoolScoped.merge({
  sectionId: SectionId,
  teacherId: PersonId,
  /** Both inclusive. */
  startsOn: IsoDate,
  endsOn: IsoDate,
  grantedBy: PersonId,
});

// Module-owned records live in modules/<group>.ts (issue 314), and the audit log in audit-entry.ts.
// What stays below is shared by more than one module. ProjectStage stays too: modules/projects.ts
// carries the audit log, so the log can't import it from there without the two importing each other.

/** What kind of work a line item is, so screens can mark tests apart from homework. */
export const WorkKind = type("'test' | 'quiz' | 'homework' | 'classwork'");

/** Who a notice or an event is for: announcements and the calendar share it. */
export const Audience = type.or(
  { scope: "'school'" },
  { scope: "'grade'", gradeLevel: "number.integer" },
  { scope: "'section'", sectionId: SectionId },
);

export const ProjectStage = type("'idea' | 'doing' | 'waiting' | 'done'");

/**
 * Formatted text from the editor: a Tiptap (ProseMirror) JSON document, never HTML.
 * Screens render it through the editor's schema, so unknown nodes and marks are dropped.
 * shortcut: images ride inside as data URLs and nothing caps the size; move them to file storage with the real server.
 */
export const RichText = type({ "+": "ignore", type: "'doc'", "content?": "unknown[] | undefined" });

export type RichText = typeof RichText.infer;
export type School = typeof School.infer;
export type ProjectStage = typeof ProjectStage.infer;
export type Role = typeof Role.infer;
export type AdminPermission = typeof AdminPermission.infer;
export type Language = typeof Language.infer;
export type Access = typeof Access.infer;
export type Person = typeof Person.infer;
export type Family = typeof Family.infer;
export type Guardianship = typeof Guardianship.infer;
export type Section = typeof Section.infer;
export type Enrolment = typeof Enrolment.infer;
export type CoverGrant = typeof CoverGrant.infer;
export type WorkKind = typeof WorkKind.infer;
export type Audience = typeof Audience.infer;
