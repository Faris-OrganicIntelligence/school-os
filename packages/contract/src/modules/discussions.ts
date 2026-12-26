import "../arktype.config.ts";
import { type } from "arktype";
import { apiErrors } from "../errors.ts";
import { api, id } from "../procedure.ts";
import { Id, IsoDateTime, SchoolScoped } from "../record.ts";
import { Person, PersonId, RichText, SectionId } from "../schemas.ts";

/** A file added to a post. shortcut: name and size only, the bytes go nowhere until there is file storage. */
export const Attachment = type({
  name: "1 <= string <= 255",
  size: "number.integer >= 0",
  mimeType: "string <= 255",
});

/** A class discussion: the teacher's prompt, answered by the class (Canvas-style). */
export const Discussion = SchoolScoped.merge({
  sectionId: SectionId,
  authorId: PersonId,
  title: "string",
  prompt: RichText,
  /** Students' replies need at least this many words; 0 means no minimum. */
  minWords: "number.integer >= 0",
  /** Students see others' replies only after posting their own (issue 196). */
  postFirst: "boolean",
  /** A graded discussion's assignment, handed in as "discussion"; null when it isn't graded. */
  assignmentId: Id.or("null"),
  createdAt: IsoDateTime,
});

export const DiscussionReply = SchoolScoped.merge({
  discussionId: Id,
  /** The reply this answers, one level deep as Canvas shows; null for a reply to the prompt. */
  parentId: Id.or("null"),
  authorId: PersonId,
  body: RichText,
  attachments: Attachment.array(),
  createdAt: IsoDateTime,
});

export type Attachment = typeof Attachment.infer;
export type Discussion = typeof Discussion.infer;
export type DiscussionReply = typeof DiscussionReply.infer;

/** A new discussion as a teacher writes it. */
export const DiscussionDraft = type({
  sectionId: SectionId,
  title: type("string.trim").to("1 <= string <= 200"),
  prompt: RichText,
  minWords: "0 <= number.integer <= 5000",
  postFirst: "boolean",
  graded: type({
    categoryId: id,
    pointsPossible: "0 < number <= 10000",
    dueAt: IsoDateTime,
  }).or("null"),
});

export const discussionsProcedures = {
  list: api
    .route({
      method: "GET",
      path: "/sections/{sectionId}/discussions",
      summary: "A class's discussions, newest first, with how many replies each has",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ sectionId: SectionId }))
    .output(Discussion.merge({ replyCount: "number.integer" }).array()),
  get: api
    .route({
      method: "GET",
      path: "/discussions/{id}",
      summary:
        "One discussion, its replies oldest first, and the names of everyone in it. When a student must post first, others' replies are left out until they do",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id: "string" }))
    .output(
      type({
        discussion: Discussion,
        replies: DiscussionReply.array(),
        mustPost: "boolean",
        people: Person.pick("id", "givenName", "familyName", "arabicName", "roles").array(),
      }),
    ),
  create: api
    .route({
      method: "POST",
      path: "/sections/{sectionId}/discussions",
      summary:
        "Start a discussion in a class the teacher teaches. A graded one adds an assignment, handed in by replying",
    })
    .errors({ FORBIDDEN: apiErrors.FORBIDDEN, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(DiscussionDraft)
    .output(Discussion),
  reply: api
    .route({
      method: "POST",
      path: "/discussions/{id}/replies",
      summary:
        "Reply to a discussion, or to a reply to it. A student's reply to the prompt needs the discussion's minimum words",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        id: "string",
        "parentId?": "string | undefined",
        body: RichText,
        attachments: Attachment.array().atMostLength(10),
      }),
    )
    .output(DiscussionReply),
};
