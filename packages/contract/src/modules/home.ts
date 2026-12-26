import "../arktype.config.ts";
import { type } from "arktype";
import { api } from "../procedure.ts";
import { Section, SectionId } from "../schemas.ts";
import { AnnouncementCard } from "./announcements.ts";
import { TodoItem } from "./assignments.ts";
import { CalendarEvent } from "./calendar.ts";
import { LineItem, Result, ScoreAsCounted } from "./gradebook.ts";

// One request per home screen, carrying only what the screen shows (issue 445).

/** How many of each list a home screen shows; the server sends no more. */
export const HOME_LIMITS = { grades: 5, announcements: 3, events: 4 } as const;

export const StudentHomeData = type({
  todo: TodoItem.array(),
  /** The newest graded work across every class. */
  recentGrades: type({
    lineItem: LineItem,
    result: Result,
    counted: ScoreAsCounted,
    course: "string",
    sectionId: SectionId,
  }).array(),
  announcements: AnnouncementCard.array(),
  /** The next three weeks. */
  events: CalendarEvent.array(),
});
export type StudentHomeData = typeof StudentHomeData.infer;

const PersonName = type({ givenName: "string", familyName: "string" });

/** Something on the teacher's day: a class they take, or a group they run. Times are minutes. */
export const HomeMeeting = type.or(
  {
    kind: "'class'",
    section: Section,
    /** "none": no register is expected (no students, or a school holiday). */
    register: "'taken' | 'missing' | 'none'",
  },
  {
    kind: "'group'",
    id: "string",
    title: "string",
    startsAt: "number.integer",
    endsAt: "number.integer",
  },
);
export type HomeMeeting = typeof HomeMeeting.infer;

/** A message that needs the teacher, on their Home. */
export const HomeMessage = type.or(
  {
    kind: "'family'",
    threadId: "string",
    from: PersonName,
    role: "'parent' | 'student' | 'staff'",
    /** The student the conversation is about, when there is one. */
    "about?": PersonName.or("undefined"),
    excerpt: "string",
  },
  {
    kind: "'staffHub'",
    topicId: "string",
    messageId: "string",
    "from?": PersonName.describe("Absent once the writer has left the staff list.", "self").or(
      "undefined",
    ),
    excerpt: "string",
  },
);
export type HomeMessage = typeof HomeMessage.infer;

export const TeacherHomeData = type({
  /** The school's wall-clock time when this was read, such as "2026-12-09T10:00:00". */
  now: "string",
  /** Today's classes and the groups the teacher runs, earliest first. */
  meetings: HomeMeeting.array(),
  /** Everything waiting to be graded, and the piece due longest ago. */
  grading: {
    waiting: "number.integer",
    "oldest?": type({ lineItem: LineItem, section: Section }).or("undefined"),
  },
  /** Unread family conversations, then what Staff Hub's "Needs you" holds. */
  messages: HomeMessage.array(),
});
export type TeacherHomeData = typeof TeacherHomeData.infer;

export const homeProcedures = {
  student: api
    .route({
      method: "GET",
      path: "/me/home/student",
      summary: "What the signed-in student's home screen shows",
    })
    .errors({ FORBIDDEN: {} })
    .output(StudentHomeData),
  teacher: api
    .route({
      method: "GET",
      path: "/me/home/teacher",
      summary: "What the signed-in teacher's home screen shows",
    })
    .output(TeacherHomeData),
};
