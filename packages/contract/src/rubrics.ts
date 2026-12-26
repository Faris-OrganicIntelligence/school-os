// Rubrics (issue 195): criteria with point levels on an assignment. While grading, a teacher picks
// one level per criterion; the picked points fill the score, which the teacher can still change.
import "./arktype.config.ts";
import { type } from "arktype";

const title = type("string.trim").to("1 <= string <= 200");

export const RubricCriterion = type({
  title,
  /** Best first, as teachers usually write them. */
  levels: type({ title, points: "0 <= number <= 1000" }).array().atLeastLength(1).atMostLength(6),
});
export type RubricCriterion = typeof RubricCriterion.infer;

export const Rubric = type({
  assignmentId: "string",
  criteria: RubricCriterion.array().atLeastLength(1).atMostLength(20),
  /** Only for those who may save over it. */
  "version?": "string | undefined",
});
export type Rubric = typeof Rubric.infer;

/** No criteria removes the rubric. */
export const RubricDraft = type({
  assignmentId: "string",
  criteria: RubricCriterion.array().atMostLength(20),
  /** The version the builder opened with; `""` when there was no rubric yet. */
  "version?": "string | undefined",
});
export type RubricDraft = typeof RubricDraft.infer;

/** The picked level of each criterion, in order; null where none is picked yet. */
export const RubricPicks = type("(number.integer >= 0 | null)[] <= 20");
export type RubricPicks = typeof RubricPicks.infer;

/** The most a rubric gives: the best level of each criterion. */
export const rubricPoints = (criteria: readonly RubricCriterion[]) =>
  criteria.reduce((sum, c) => sum + Math.max(...c.levels.map((l) => l.points)), 0);

/** The points of the picked levels. */
export const pickedPoints = (criteria: readonly RubricCriterion[], picks: RubricPicks) =>
  criteria.reduce((sum, c, i) => {
    const pick = picks[i];
    return sum + (pick == null ? 0 : (c.levels[pick]?.points ?? 0));
  }, 0);

/** Picks that fit the rubric: one per criterion, each naming a level it has. */
export const picksFit = (criteria: readonly RubricCriterion[], picks: RubricPicks) =>
  picks.length === criteria.length &&
  picks.every((p, i) => p == null || p < (criteria[i]?.levels.length ?? 0));
