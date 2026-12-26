import "../arktype.config.ts";
import { type } from "arktype";
import { api, id, postRead } from "../procedure.ts";
import { Id, IsoDateTime, SchoolScoped } from "../record.ts";
import { Person, PersonId, Section, SectionId } from "../schemas.ts";

export const Message = type({
  id: Id,
  authorId: PersonId,
  body: "string",
  sentAt: IsoDateTime,
});

export const Thread = SchoolScoped.merge({
  subject: "string",
  participantIds: PersonId.array(),
  /** The student the conversation is about, if any. */
  "studentId?": PersonId.or("undefined"),
  /** The class it is about, if any. */
  "sectionId?": SectionId.or("undefined"),
  messages: Message.array(),
  /** Last time each participant opened the thread; the fake school's data marks unread with "". */
  readAt: { "[string]": IsoDateTime },
  /** Each person's own star and archive; nobody else sees them. */
  starredBy: Id.array().default(() => []),
  archivedBy: Id.array().default(() => []),
});

export type Message = typeof Message.infer;
export type Thread = typeof Thread.infer;

const MessageBody = type("string.trim").to("1 <= string <= 5000");

/** A thread as the signed-in person sees it: everyone in it, and their own read, star and archive. */
export const ThreadWithPeople = Thread.omit("starredBy", "archivedBy").merge({
  /** Everyone ever in it, so earlier messages keep their writer; `participantIds` is who gets it now. */
  participants: Person.array(),
  /** The student the thread is about, and which participants are their guardians. */
  "about?": Person.pick("givenName", "familyName", "arabicName")
    .merge({ guardianIds: PersonId.array() })
    .or("undefined"),
  /** The class's name, when the thread is about one. */
  "sectionName?": "string | undefined",
  unread: "boolean",
  starred: "boolean",
  archived: "boolean",
  "hasOlder?": "boolean | undefined",
});

/** A class the signed-in person may write about. Families are reached through their child. */
export const RecipientClass = type({
  section: Section.pick("id", "courseName"),
  students: type({
    student: Person,
    guardians: Person.array(),
    /** The student's other guardians, whom a message can't reach. Never why: they may have left. */
    unreachable: Person.pick("id", "givenName", "familyName", "arabicName").array(),
  }).array(),
});

export type ThreadWithPeople = typeof ThreadWithPeople.infer;
/** The inbox gets the latest message and a count for the whole thread. */
const InboxThread = ThreadWithPeople.merge({ messageCount: "number.integer > 0" });
export type InboxThread = typeof InboxThread.infer;
export type RecipientClass = typeof RecipientClass.infer;

const cursor = type({ id, sentAt: IsoDateTime });
const inboxCursor = cursor.merge({ "starred?": "boolean | undefined" });
export type MessageCursor = typeof inboxCursor.infer;
export const messageFolders = ["inbox", "unread", "starred", "sent", "archived"] as const;
const inboxFilter = type({
  "before?": inboxCursor.or("undefined"),
  "phrase?": type("string.trim").to("string <= 200").or("undefined"),
  "folder?": type.enumerated(...messageFolders).or("undefined"),
  "sectionId?": SectionId.or("undefined"),
});
export type MessageFilter = typeof inboxFilter.infer;

export const messagingProcedures = {
  inbox: postRead
    .route({
      method: "POST",
      path: "/me/threads/inbox",
      summary:
        "One page of my household conversations. Search the full history, including older messages.",
    })
    .input(inboxFilter)
    .output(
      type({
        items: InboxThread.array(),
        next: inboxCursor.or("null"),
        unread: "number.integer",
        classes: type({ id: SectionId, name: "string" }).array(),
      }),
    ),
  history: postRead
    .route({
      method: "POST",
      path: "/me/threads/{threadId}/history",
      summary: "One page of messages in a household conversation I belong to.",
    })
    .errors({ NOT_FOUND: {} })
    .input(type({ threadId: id, "before?": cursor.or("undefined"), "anchor?": id.or("undefined") }))
    .output(ThreadWithPeople),
  threads: api
    .route({
      method: "GET",
      path: "/me/threads",
      summary: "The signed-in person's conversations, newest first. Only threads they are in.",
    })
    .output(ThreadWithPeople.array()),
  recipients: api
    .route({
      method: "GET",
      path: "/me/recipients",
      summary: "The classes the signed-in person may write about, each with its families",
    })
    .output(RecipientClass.array()),
  groupRecipients: api
    .route({
      method: "GET",
      path: "/groups/{groupId}/recipients",
      summary:
        "A group's families, for the person who runs it or manages groups and may write to every one of them; otherwise none, with `some` when a family is out of their reach (issue 962)",
    })
    .errors({ NOT_FOUND: {} })
    .input(type({ groupId: id }))
    .output(type({ students: RecipientClass.get("students"), some: "boolean" })),
  start: api
    .route({
      method: "POST",
      path: "/threads",
      summary: "Start conversations: one per family, so families never see each other",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(
      type({
        /** The class written about, or instead the group whose families these are. */
        "sectionId?": SectionId.or("undefined"),
        "groupId?": id.or("undefined"),
        studentIds: PersonId.array().atLeastLength(1).atMostLength(100),
        subject: type("string.trim").to("1 <= string <= 200"),
        body: MessageBody,
      }).narrow(
        (i, ctx) =>
          !i.sectionId !== !i.groupId || ctx.reject({ message: "Name a class or a group." }),
      ),
    )
    .output(ThreadWithPeople.array()),
  send: api
    .route({ method: "POST", path: "/threads/{threadId}/messages", summary: "Reply" })
    .errors({ NOT_FOUND: {} })
    .input(type({ threadId: id, body: MessageBody }))
    .output(ThreadWithPeople),
  update: api
    .route({
      method: "PATCH",
      path: "/threads/{threadId}",
      summary: "Mark read or unread, star, or archive, for the signed-in person only",
    })
    .errors({ NOT_FOUND: {} })
    .input(
      type({
        threadId: id,
        "unread?": "boolean | undefined",
        "starred?": "boolean | undefined",
        "archived?": "boolean | undefined",
      }),
    )
    .output(ThreadWithPeople),
  /** Principal and Office open a thread they are not in, with a recorded reason (docs/privacy.md). */
  oversee: postRead
    .route({
      method: "POST",
      path: "/threads/{threadId}/oversee",
      summary: "Open someone else's thread with a reason, which the audit log records",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(
      type({
        threadId: id,
        reason: type("string.trim").to("3 <= string <= 500"),
        "before?": cursor.or("undefined"),
      }),
    )
    .output(ThreadWithPeople),
};
