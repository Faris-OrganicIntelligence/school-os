import "../arktype.config.ts";
import { type } from "arktype";
import { apiErrors } from "../errors.ts";
import { api } from "../procedure.ts";
import { IsoDate } from "../record.ts";
import { Person } from "../schemas.ts";

/**
 * Results for fewer answers than this are hidden, so nobody can be picked out (issue 484). A school
 * may raise it (SurveyRules.minGroup), never lower it.
 */
export const SURVEY_MIN_GROUP = 5;

/**
 * A survey, who was asked and its answers are deleted this many years after its last day
 * (docs/privacy.md, Retention). Staff download the counts as CSV before then.
 */
export const SURVEY_KEPT_YEARS = 2;

/** The agree scale's points, from "Strongly disagree" (0) to "Strongly agree" (4). */
export const AGREE_POINTS = 5;

const text = type("string.trim").to("1 <= string <= 500");

/** One question. Answers are stored by the question's place in the survey, which never changes once sent. */
export const SurveyQuestion = type.or(
  { kind: "'agree'", text },
  {
    kind: "'choice'",
    text,
    options: type("string.trim").to("1 <= string <= 200").array().atLeastLength(2).atMostLength(10),
  },
  { kind: "'short'", text },
  { kind: "'long'", text },
);
export type SurveyQuestion = typeof SurveyQuestion.infer;

const Grades = type("(0 <= number.integer <= 12)[] <= 13");

/** Who is asked. An empty grade list means every grade. Families are each student's guardians who get notices. */
export const SurveyAudience = type.or(
  { kind: "'staff'" },
  { kind: "'families'", grades: Grades },
  { kind: "'students'", grades: Grades },
);
export type SurveyAudience = typeof SurveyAudience.infer;

/**
 * One answer per question, in order: the point or option picked, the text written, or null when
 * skipped. Only a named survey stores who wrote it, beside the answers (docs/privacy.md, Surveys).
 */
export const SurveyAnswer = type.or(
  "number.integer >= 0",
  type("string.trim").to("string <= 5000"),
  "null",
);
export type SurveyAnswer = typeof SurveyAnswer.infer;

/** The school's rules for every survey it sends (issue 516). Principal only to change. */
export const SurveyRules = type({
  /** The youngest grade whose students may be asked; null means any grade. Families and staff aren't limited. */
  youngestGrade: "0 <= number.integer <= 12 | null",
  /** Results for fewer answers than this stay hidden. Each survey keeps the size it was sent with. */
  minGroup: type("number.integer").atLeast(SURVEY_MIN_GROUP).atMost(100),
  /** May students be asked in a named survey (issue 594)? No unless set; rules saved before it lack it. */
  namedStudents: type("boolean").default(false),
});
export type SurveyRules = typeof SurveyRules.infer;

export const Survey = type({
  id: "string",
  title: "string",
  audience: SurveyAudience,
  questions: SurveyQuestion.array(),
  /** Results show who gave each answer. Set when sent and never changed (issue 594). */
  named: "boolean",
  /** The last day to answer, in the school's time zone. */
  closesOn: IsoDate,
  /** Past its last day, or closed early. Results show only then, so a new answer can't be told apart. */
  closed: "boolean",
});
export type Survey = typeof Survey.infer;

/** A survey as the staff who run surveys see it: how many were asked and answered, never who. */
export const RunSurvey = Survey.merge({
  invited: "number",
  answered: "number",
  /** Results for fewer answers than this stay hidden: the school's size when it was sent. */
  minGroup: "number",
});
export type RunSurvey = typeof RunSurvey.infer;

export const QuestionResult = type.or(
  /** How many picked each point or option, in order. */
  { kind: "'counts'", answered: "number", counts: "number[]" },
  /** The written answers, sorted, so their order says nothing about who sent them. */
  { kind: "'texts'", answered: "number", texts: "string[]" },
  /** Fewer than the survey's minimum answered this question; in a named survey, nobody did. */
  { kind: "'hidden'" },
);
export type QuestionResult = typeof QuestionResult.infer;

/** One person's answers to a named survey, one per question. */
export const NamedAnswers = type({
  person: Person.pick("id", "givenName", "familyName", "arabicName"),
  answers: SurveyAnswer.array(),
});
export type NamedAnswers = typeof NamedAnswers.infer;

export const SurveyResults = type.or(
  /** Still open: results wait until it closes. */
  { kind: "'open'" },
  { kind: "'tooFew'", invited: "number", answered: "number" },
  {
    kind: "'shown'",
    invited: "number",
    answered: "number",
    questions: QuestionResult.array(),
    /** Who answered what in a named survey; always empty for an anonymous one. */
    people: NamedAnswers.array(),
  },
);
export type SurveyResults = typeof SurveyResults.infer;

const ById = type({ id: "string" });

export const surveysProcedures = {
  list: api
    .route({
      method: "GET",
      path: "/surveys",
      summary:
        "Open surveys the viewer was asked and hasn't answered; for staff who run surveys, every survey with its counts and the school's survey rules",
    })
    .output(
      type({
        toAnswer: Survey.array(),
        run: RunSurvey.array(),
        "rules?": SurveyRules.or("undefined"),
      }),
    ),
  setRules: api
    .route({
      method: "PUT",
      path: "/surveys/rules",
      summary:
        "Set the youngest grade students may be asked in, the smallest group results show for, and whether students may be asked by name. Principal only",
    })
    .errors({ FORBIDDEN: {} })
    .input(SurveyRules)
    .output(SurveyRules),
  create: api
    .route({
      method: "POST",
      path: "/surveys",
      summary:
        "Send a new survey, anonymous unless named is set, to its audience by inbox, email and push. Run surveys only",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        title: type("string.trim").to("1 <= string <= 120"),
        audience: SurveyAudience,
        named: type("boolean").default(false),
        questions: SurveyQuestion.array().atLeastLength(1).atMostLength(50),
        closesOn: "string.date.iso.date",
      }),
    )
    .output(type({ id: "string", invited: "number" })),
  answer: api
    .route({
      method: "POST",
      path: "/surveys/{id}/answer",
      summary:
        "Answer an open survey once. Only a named survey keeps who sent the answers, and it refuses them unless named says the person was told",
    })
    .errors({ NOT_FOUND: {}, CONFLICT: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      ById.merge({
        answers: SurveyAnswer.array().atMostLength(50),
        /** The page told the person their name shows. A page from before named surveys leaves it out. */
        named: type("boolean").default(false),
      }),
    )
    .output(type({ ok: "boolean" })),
  close: api
    .route({
      method: "POST",
      path: "/surveys/{id}/close",
      summary: "Close a survey before its last day. Run surveys only",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(ById)
    .output(type({ ok: "boolean" })),
  results: api
    .route({
      method: "GET",
      path: "/surveys/{id}/results",
      summary:
        "Counts per question once a survey has closed. An anonymous survey hides any group smaller than its minimum; a named one also lists each person's answers. Run surveys only",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(ById)
    .output(SurveyResults),
};
