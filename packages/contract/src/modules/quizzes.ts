import "../arktype.config.ts";
import { type } from "arktype";
import { apiErrors } from "../errors.ts";
import { api, id } from "../procedure.ts";
import {
  OpenQuizAttempt,
  Quiz,
  QuizAnswer,
  QuizAttempt,
  QuizDraft,
  QuizLogEvent,
  QUIZ_LOG_LIMIT,
  QuizStats,
} from "../quizzes.ts";
import { PersonId } from "../schemas.ts";
import { Result } from "./gradebook.ts";

export const quizzesProcedures = {
  get: api
    .route({
      method: "GET",
      path: "/assignments/{assignmentId}/quiz",
      summary:
        "A quiz's questions with their answers and students' accommodations, for the class's staff. Null before it has any",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ assignmentId: id }))
    .output(Quiz.or("null")),
  save: api
    .route({
      method: "PUT",
      path: "/assignments/{assignmentId}/quiz",
      summary:
        "Set a quiz's questions. The assignment's points become the questions' total. With `version`, a save over newer changes is refused (recordChanged)",
    })
    .errors({ FORBIDDEN: apiErrors.FORBIDDEN, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(QuizDraft)
    .output(Quiz),
  take: api
    .route({
      method: "GET",
      path: "/assignments/{assignmentId}/quiz/attempts",
      summary:
        "A quiz as a student sees it, without answers, and their attempts (the signed-in student by default, or a parent's child)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ assignmentId: id, "studentId?": PersonId.or("undefined") }))
    .output(
      type({
        /** The questions stay hidden until an attempt starts, so an access code protects them. */
        questionCount: "number.integer",
        /** Attempts, time limit and due date include this student's own accommodations. */
        attemptsAllowed: "number.integer",
        timeLimit: "number.integer | null",
        /** This student's own later due date; null when the assignment's applies. */
        dueAt: "string | null",
        oneAtATime: "boolean",
        needsCode: "boolean",
        attempts: QuizAttempt.array(),
        /**
         * A score the class's staff typed in the gradebook over the quiz's own. Marking essays and
         * new attempts leave it in place. Null when the quiz sets the score, and for anyone else.
         */
        typedScore: "number | null",
        /** The signed-in student's started attempt; null for anyone else. */
        open: OpenQuizAttempt.or("null"),
      }),
    ),
  start: api
    .route({
      method: "POST",
      path: "/assignments/{assignmentId}/quiz/start",
      summary:
        "Start an attempt, or carry on the one already started. Needs the access code when the quiz has one",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(type({ assignmentId: id, "accessCode?": "string <= 50 | undefined" }))
    .output(OpenQuizAttempt),
  submit: api
    .route({
      method: "POST",
      path: "/assignments/{assignmentId}/quiz/attempts",
      summary:
        "Hand in the started attempt, answers in the order it showed them. It is marked at once; the best attempt is the score",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        assignmentId: id,
        answers: QuizAnswer.array().atMostLength(100),
        /** Entries the `log` call has not stored yet; one already stored is kept once. */
        log: QuizLogEvent.array()
          .atMostLength(QUIZ_LOG_LIMIT)
          .default(() => []),
        /** Entries the page left out of `log` (see `capLog`). */
        logDropped: type("number.integer >= 0").default(0),
      }),
    )
    .output(QuizAttempt),
  log: api
    .route({
      method: "POST",
      path: "/assignments/{assignmentId}/quiz/log",
      summary:
        "Add when the signed-in student left the tab or full screen to their started attempt, so a reload can't lose it. An entry sent again is kept once",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        assignmentId: id,
        events: QuizLogEvent.array().atLeastLength(1).atMostLength(QUIZ_LOG_LIMIT),
      }),
    )
    .output(type({ ok: "boolean" })),
  mark: api
    .route({
      method: "POST",
      path: "/assignments/{assignmentId}/quiz/marks",
      summary:
        "Give points to a student's essay answers in one attempt, for the class's staff. The attempt's score counts once every essay has points",
    })
    .errors({ FORBIDDEN: apiErrors.FORBIDDEN, NOT_FOUND: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        assignmentId: id,
        studentId: PersonId,
        /** The attempt's place in the student's list, from 0. */
        attempt: "0 <= number.integer <= 9",
        /** By question ID (the attempt's `questionIds`), so an edited quiz can't shift them. */
        points: type({
          questionId: "1 <= string <= 64",
          points: "0 <= number <= 1000",
        })
          .array()
          .atLeastLength(1)
          .atMostLength(100),
      }),
    )
    /** `result` is the student's result with it; null when marking left it alone (a typed score, excused, part of the points in a closed quarter). */
    .output(QuizAttempt.merge({ result: Result.or("null") })),
  stats: api
    .route({
      method: "GET",
      path: "/assignments/{assignmentId}/quiz/stats",
      summary:
        "Per question, how many students got it right and the wrong answer given most, from each student's latest attempt. For the class's staff",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ assignmentId: id }))
    .output(QuizStats),
};
