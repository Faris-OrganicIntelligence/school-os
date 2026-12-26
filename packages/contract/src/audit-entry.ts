import "./arktype.config.ts";
import { type } from "arktype";
import { Id, IsoDate, IsoDateTime, SchoolScoped } from "./record.ts";
import { MemoSettings } from "./modules/memo.ts";
import { Ability } from "./abilities.ts";
import { RoleScope, StaffGroup } from "./staff-roles.ts";
import { AttendanceStatus } from "./modules/attendance.ts";
import { FeedSettings, SchoolEventKind } from "./modules/calendar.ts";
import { SurveyRules } from "./modules/surveys.ts";
import { ClosedGrades, GradingSettings, ResultStatus } from "./modules/gradebook.ts";
import { GroupKind, StudentGroup } from "./modules/groups.ts";
import { ProjectVisibility } from "./projects.ts";
import { AdminPermission, Audience, PersonId, ProjectStage, Role, SectionId } from "./schemas.ts";

// The core audit log (ADR 0007). It carries records several modules own, so it lives outside
// schemas.ts, which every module file imports (issue 314).

const AuditBase = SchoolScoped.merge({
  at: IsoDateTime,
  actorId: PersonId,
  subjectId: Id,
});

/** What decides how a piece of work counts, as the audit log keeps it. */
const ClosedWork = type({
  gradingPeriodId: Id,
  categoryId: Id,
  pointsPossible: "number",
  dueAt: IsoDateTime,
  assignedAt: IsoDateTime,
  posted: "boolean",
});

/** A shared event as the audit log keeps it. */
const SchoolEventRecord = type({
  title: "string",
  "place?": "string | undefined",
  "note?": "string | undefined",
  kind: SchoolEventKind,
  startsAt: "string",
  endsAt: "string",
  allDay: "boolean",
  audience: Audience,
});

const GrantAudit = AuditBase.merge({ roleId: Id, roleName: "string" });

/** Who changed what, for changes that must be traceable (ADR 0007, #26, #31). Append-only. */
export const AuditEntry = type.or(
  AuditBase.merge({
    action: "'nickname.changed'",
    change: "'add' | 'suggest' | 'approve' | 'revoke'",
    targetKind: "'person' | 'section' | 'studentGroup' | 'staffGroup'",
    targetId: Id,
  }),
  AuditBase.merge({
    action: "'permissions.changed'",
    before: AdminPermission.array(),
    after: AdminPermission.array(),
    /** Set when the change granted a role too, as a host's grant-principal does. */
    "rolesBefore?": Role.array().or("undefined"),
    "rolesAfter?": Role.array().or("undefined"),
  }),
  /** A staff role was made or changed; the subject is the role (issue 380). `before` is null for a new one. */
  AuditBase.merge({
    action: "'staffRole.saved'",
    before: type({ name: "string", abilities: Ability.array() }).or("null"),
    after: { name: "string", abilities: Ability.array() },
    /** Abilities the role has past docs/privacy.md's table, which the person confirmed. */
    beyondPrivacy: Ability.array(),
  }),
  AuditBase.merge({ action: "'staffRole.deleted'", roleName: "string" }),
  /** A staff group was made or changed: its people, or the roles they get (issue 382). */
  AuditBase.merge({
    action: "'staffGroup.saved'",
    before: StaffGroup.or("null"),
    after: StaffGroup,
  }),
  AuditBase.merge({ action: "'staffGroup.deleted'", before: StaffGroup }),
  /** Someone got or lost a staff role, or its limits changed; the subject is the person. */
  GrantAudit.merge({
    action: "'staffRole.given'",
    before: RoleScope.or("null"),
    after: RoleScope,
  }),
  GrantAudit.merge({ action: "'staffRole.taken'", before: RoleScope }),
  /** The principal gave or took a role, today only the teacher role (issue 284). */
  AuditBase.merge({ action: "'role.granted'", role: Role }),
  AuditBase.merge({ action: "'role.removed'", role: Role }),
  AuditBase.merge({
    action: "'project.moved'",
    title: "string",
    from: ProjectStage,
    to: ProjectStage,
  }),
  /** Who can see a project changed (issue 843): all staff, or only the people on it. */
  AuditBase.merge({
    action: "'project.visibility'",
    title: "string",
    from: ProjectVisibility,
    to: ProjectVisibility,
  }),
  AuditBase.merge({
    action: "'project.deleted'",
    title: "string",
    /** Set when only the people on it could see it: they, and the Principal, may read its entries. */
    "people?": PersonId.array().or("undefined"),
  }),
  /** A group that isn't a class was made or changed (issue 483); `before` is null for a new one. */
  AuditBase.merge({
    action: "'group.saved'",
    before: StudentGroup.or("null"),
    after: StudentGroup,
  }),
  AuditBase.merge({ action: "'group.deleted'", before: StudentGroup }),
  /** Who was added to and removed from a group (issue 963); the subject is the group. */
  AuditBase.merge({
    action: "'group.students'",
    name: "string",
    added: PersonId.array(),
    removed: PersonId.array(),
  }),
  AuditBase.merge({ action: "'group.restored'", after: StudentGroup }),
  /** One meeting called off, or put back (issue 964); the subject is the group. */
  AuditBase.merge({
    action: "'group.calledOff'",
    name: "string",
    date: "string",
    "reason?": "string | undefined",
  }),
  AuditBase.merge({ action: "'group.putBack'", name: "string", date: "string" }),
  /** The school's switch for whether those who run an open group change its students. */
  AuditBase.merge({ action: "'groupRunners.allowed'", allowed: "boolean" }),
  /** The school's group kinds changed; the subject is the school. */
  AuditBase.merge({
    action: "'groupKinds.saved'",
    before: GroupKind.array(),
    after: GroupKind.array(),
  }),
  /** The school let groups take attendance, or stopped them (issue 511); the subject is the school. */
  AuditBase.merge({ action: "'groupAttendance.allowed'", allowed: "boolean" }),
  /** `subjectId` is the cover teacher. */
  AuditBase.merge({
    action: "'cover.granted'",
    sectionId: SectionId,
    startsOn: IsoDate,
    endsOn: IsoDate,
  }),
  /** Cover ended early or never started (issue 732); the days are the ones it was granted for. */
  AuditBase.merge({
    action: "'cover.takenBack'",
    sectionId: SectionId,
    startsOn: IsoDate,
    endsOn: IsoDate,
  }),
  AuditBase.merge({
    action: "'grade.changed'",
    assignmentId: Id,
    /** The score before and after; the same when only the status or comment changed. */
    before: "number | null",
    after: "number | null",
    /** Present when the status changed (late, missing, excused, graded…). */
    "status?": type({ before: ResultStatus.or("null"), after: ResultStatus }).or("undefined"),
    /** Present when the teacher's comment changed. */
    "comment?": type({ before: "string | null", after: "string | null" }).or("undefined"),
    /** Present when marking a quiz changed which attempt counts, and so the hand-in a late penalty counts from. */
    "submittedAt?": type({ before: IsoDateTime.or("null"), after: IsoDateTime }).or("undefined"),
  }),
  /** A teacher's final grade replaced the calculated one; `subjectId` is the student (issue 203). */
  AuditBase.merge({
    action: "'grade.overridden'",
    sectionId: SectionId,
    gradingPeriodId: Id,
    before: "number | null",
    after: "number | null",
  }),
  /** One student's own due date changed, which moves their late penalty; `subjectId` is the student (issues 197, 152). */
  AuditBase.merge({
    action: "'dueDate.changed'",
    assignmentId: Id,
    /** Null: the class's date. */
    before: IsoDateTime.or("null"),
    after: IsoDateTime.or("null"),
  }),
  /** A class's grading settings changed, which can change every grade in it; the subject is the class (issue 204). */
  AuditBase.merge({
    action: "'gradingRules.changed'",
    before: GradingSettings,
    after: GradingSettings,
  }),
  /** What the school lets change after a grading period closes; the subject is the school (issue 893). */
  AuditBase.merge({
    action: "'closedGrades.changed'",
    before: ClosedGrades,
    after: ClosedGrades,
  }),
  /** Work in a closed grading period was added or changed in a way that can move its averages; the subject is the work (issue 893). */
  AuditBase.merge({
    action: "'closedWork.changed'",
    /** Null: added after the period closed. */
    before: ClosedWork.or("null"),
    after: ClosedWork,
  }),
  AuditBase.merge({
    action: "'attendance.changed'",
    date: "string",
    before: AttendanceStatus.or("null"),
    after: AttendanceStatus.or("null"),
    "sectionId?": SectionId.or("null").or("undefined"),
    /** The group whose register it is, when the office marked a student there (issue 815). */
    "groupId?": Id.or("undefined"),
    "reason?": "string | undefined",
  }),
  /**
   * A guardian said why their child is away, or changed it; the subject is the student (issue 769).
   * Staff never read one about their own child from another guardian (access.ts: knowsAbsenceReason).
   */
  AuditBase.merge({
    action: "'absenceReason.given'",
    date: IsoDate,
    before: "string | null",
    after: "string",
  }),
  /** A hosting operator opened this school's data; the subject is the school (ADR 0007). */
  AuditBase.merge({ action: "'host.accessed'", reason: "string" }),
  /** Principal or Office opened a thread they are not in; the subject is the thread. */
  AuditBase.merge({ action: "'thread.opened'", reason: "string" }),
  /** School records left the school in a bulk export; the subject is the school (disclosure log, docs/privacy.md). */
  AuditBase.merge({
    action: "'records.exported'",
    format: "'oneroster' | 'full'",
    includes: "('email' | 'parents' | 'messages')[]",
    /** The files a full export gave, one per kind of record. */
    "files?": "string[] | undefined",
    /** Why a full export included private messages. */
    "reason?": "string | undefined",
  }),
  /** The calendar feed switches changed; the subject is the school. */
  AuditBase.merge({
    action: "'feeds.changed'",
    before: FeedSettings,
    after: FeedSettings,
  }),
  /** A shared calendar event was added, changed or deleted; the subject is the event (issue 360). */
  AuditBase.merge({
    action: "'calendarEvent.saved'",
    before: SchoolEventRecord.or("null"),
    after: SchoolEventRecord,
  }),
  AuditBase.merge({ action: "'calendarEvent.deleted'", before: SchoolEventRecord }),
  AuditBase.merge({ action: "'calendarEvent.restored'", after: SchoolEventRecord }),
  /** The school's survey rules changed (issue 516); the subject is the school. */
  AuditBase.merge({
    action: "'surveyRules.changed'",
    before: SurveyRules,
    after: SurveyRules,
  }),
  /** How the weekly memo goes out changed (issue 858); the subject is the school. */
  AuditBase.merge({
    action: "'memoSettings.changed'",
    // Entries written before issue 859 have no wait.
    before: MemoSettings.partial("changeWait"),
    after: MemoSettings.partial("changeWait"),
  }),
  /** A memo item was taken out, or put back; the subject is the item. */
  AuditBase.merge({
    action: "'memo.itemRemoved'",
    weekOf: IsoDate,
    heading: "string",
  }),
  AuditBase.merge({
    action: "'memo.itemRestored'",
    weekOf: IsoDate,
    heading: "string",
  }),
  /** A sent memo item was changed; the subject is the item. */
  AuditBase.merge({
    action: "'memo.itemChanged'",
    weekOf: IsoDate,
    heading: "string",
    changed: "('heading' | 'text' | 'audience' | 'date' | 'button')[]",
  }),
  /**
   * Readers were told that a sent item's day or time changed, or that it was taken out; the
   * subject is the item, and `before` and `after` are its start then and now.
   */
  AuditBase.merge({
    action: "'memo.changeNotified'",
    weekOf: IsoDate,
    heading: "string",
    before: "string | null",
    after: "string | null",
    people: "number.integer",
  }),
  /** A week's memo went out, by itself or by a reviewer's hand; the subject is the school. */
  AuditBase.merge({
    action: "'memo.sent'",
    weekOf: IsoDate,
    parts: "number.integer",
    byItself: "boolean",
  }),
  /**
   * The office or the host set, moved or cleared a student's last day; the subject is the student
   * (issue 948). Never the reason.
   */
  AuditBase.merge({
    action: "'student.leaving'",
    before: IsoDate.or("null"),
    after: IsoDate.or("null"),
  }),
  /**
   * Messages between the school and this guardian about one child were stopped, or allowed again; the
   * subject is the student (issue 789). Read only by those who may set it (access.ts: knowsNoContact).
   */
  AuditBase.merge({
    action: "'student.noContact'",
    guardianId: PersonId,
    on: "boolean",
    reason: "string",
  }),
  /** A students-and-families import; the subject is the school. */
  AuditBase.merge({
    action: "'people.imported'",
    studentsAdded: "number.integer",
    guardiansAdded: "number.integer",
    guardiansReused: "number.integer",
    familiesAdded: "number.integer",
    "studentsUpdated?": "number.integer | undefined",
    "rowsSkipped?": "number.integer | undefined",
    "source?": "'csv' | undefined",
    "fileName?": "string | undefined",
  }),
  /** A staff, sections, enrolment or grades import; the subject is the school, or the section for a Classroom import (#22). */
  AuditBase.merge({
    action: "'records.imported'",
    kind: "'staff' | 'sections' | 'enrolment' | 'grades'",
    source: "'csv' | 'classroom'",
    "fileName?": "string | undefined",
    "courseId?": "string | undefined",
    created: "number.integer",
    updated: "number.integer",
    rowsSkipped: "number.integer",
  }),
  /** A curriculum standard set was imported or updated; the subject is the set (issue 606). */
  AuditBase.merge({
    action: "'standards.imported'",
    title: "string",
    source: "'link' | 'case' | 'csv'",
    added: "number.integer",
    changed: "number.integer",
    returned: "number.integer",
    retired: "number.integer",
  }),
  /** A standard set was turned on or off; the subject is the set (issue 606). */
  AuditBase.merge({
    action: "'standards.switched'",
    title: "string",
    active: "boolean",
  }),
);

export type AuditEntry = typeof AuditEntry.infer;
/** The entries the Permissions page's log shows: who may do what, and who changed it. */
export const PERMISSION_LOG_ACTIONS = [
  "permissions.changed",
  "staffRole.saved",
  "staffRole.deleted",
  "staffRole.given",
  "staffRole.taken",
  "staffGroup.saved",
  "staffGroup.deleted",
  "role.granted",
  "role.removed",
  "cover.granted",
  "cover.takenBack",
] as const satisfies readonly AuditEntry["action"][];
