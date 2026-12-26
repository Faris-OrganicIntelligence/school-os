// Class units (issue 193, Canvas Modules and Pages): a teacher orders a class's work into units.
// A unit holds pages, files and links, and links to the class's assignments and discussions.
import "./arktype.config.ts";
import { type } from "arktype";
import { WorkAttachment } from "./assignments.ts";
import { QuizQuestion, QuizQuestionForStudent, uniqueIds } from "./quizzes.ts";
import { saysVersion, StandardIds, TaggedStandard } from "./modules/standards.ts";
import { RichText, SectionId } from "./schemas.ts";

const id = type("string >= 1");

const PageItem = type({
  kind: "'page'",
  title: type("string.trim").to("1 <= string <= 200"),
  body: RichText,
});
const AttachmentItem = type({ kind: "'attachment'", attachment: WorkAttachment });
const AssignmentItem = type({ kind: "'assignment'", assignmentId: id });
const DiscussionItem = type({ kind: "'discussion'", discussionId: id });
/**
 * A practice quiz (issue 207): marked at once, never stored, so it has no line item and stays out
 * of the gradebook, the to-do list and report cards. No essays: nobody would mark them.
 */
const PracticeItem = type({
  kind: "'practice'",
  /** Its own ID, so moving items in the unit never sends answers to another practice quiz. */
  id: type("string.trim").to("1 <= string <= 64"),
  title: type("string.trim").to("1 <= string <= 200"),
  questions: QuizQuestion.array()
    .atLeastLength(1)
    .atMostLength(50)
    .narrow(
      (qs, ctx) =>
        !qs.some((q) => q.kind === "essay") ||
        ctx.reject({ message: "A practice quiz can't have essays." }),
    )
    .narrow(
      (qs, ctx) =>
        qs.every((q) => q.kind !== "choice" || q.correct.every((i) => i < q.options.length)) ||
        ctx.reject({ message: "A right answer must be one of the options." }),
    )
    .narrow(
      (value, ctx) => uniqueIds(value) || ctx.reject({ message: "Give each question its own ID." }),
    ),
});

/** One thing in a unit, as the teacher saves it. Order is the array order. */
export const UnitItem = type.or(
  PageItem,
  AttachmentItem,
  AssignmentItem,
  DiscussionItem,
  PracticeItem,
);

/** An item as people read it: linked work carries its current title (and due date). */
export const ShownUnitItem = type.or(
  PageItem,
  AttachmentItem,
  AssignmentItem.merge({ title: "string", dueAt: "string" }),
  DiscussionItem.merge({ title: "string" }),
  /** `questions` (with answers) for the class's staff only; everyone gets `shown`, without them. */
  PracticeItem.merge({
    questions: QuizQuestion.array().or("null"),
    shown: QuizQuestionForStudent.array(),
  }),
);

/** The most items a unit holds. */
export const MAX_UNIT_ITEMS = 100;

/** Create (no id) or edit a unit. */
export const UnitDraft = type({
  "id?": id.or("undefined"),
  sectionId: SectionId.atLeastLength(1),
  title: type("string.trim").to("1 <= string <= 200"),
  /** Hidden units show only to the class's staff, until the teacher is ready. */
  hidden: "boolean",
  items: UnitItem.array()
    .atMostLength(MAX_UNIT_ITEMS)
    .narrow(
      (items, ctx) =>
        uniqueIds(items.flatMap((i) => (i.kind === "practice" ? [i] : []))) ||
        ctx.reject({ message: "Give each practice quiz its own ID." }),
    ),
  /**
   * The version the editor opened with. If the record changed since, the save is refused with
   * `recordChanged`. Without one, the save replaces whatever is stored.
   */
  "version?": "string <= 64 | undefined",
  /** Curriculum standards (issue 607). */
  "standardIds?": StandardIds,
}).narrow(
  (value, ctx) =>
    saysVersion(value) || ctx.reject({ message: "Send the version with the standards." }),
);

export const Unit = type({
  id,
  schoolId: id,
  sectionId: SectionId,
  title: "string",
  hidden: "boolean",
  items: UnitItem.array(),
});

/** A unit as the list returns it. Work that was deleted drops out. */
export const ShownUnit = Unit.merge({
  items: ShownUnitItem.array(),
  /** Changes with anything the unit editor saves; for the class's staff only. */
  "version?": "string | undefined",
  standards: TaggedStandard.array(),
});

export type UnitItem = typeof UnitItem.infer;
export type ShownUnitItem = typeof ShownUnitItem.infer;
export type UnitDraft = typeof UnitDraft.infer;
export type Unit = typeof Unit.infer;
export type ShownUnit = typeof ShownUnit.infer;

/** Links to discussions and scheduled assignments can disappear for a reader. Count
 * only the unit's own material so a link to a later page still opens that page. */
export function unitSources<T extends Pick<UnitItem, "kind">>(unit: { id: string; items: T[] }) {
  let number = 0;
  return unit.items.map((item) => ({
    item,
    anchor:
      item.kind === "assignment" || item.kind === "discussion"
        ? undefined
        : "unit-" + unit.id + "-" + number++,
  }));
}
