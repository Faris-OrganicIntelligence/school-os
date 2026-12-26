import "../arktype.config.ts";
import { type } from "arktype";
import { HttpUrlInput, QueryInteger } from "../formats.ts";
import { api, id, postRead } from "../procedure.ts";
import { Id, IsoDateTime, NoNul, SchoolScoped } from "../record.ts";
import { SectionId } from "../schemas.ts";
import { toCsv } from "../import.ts";

/** Columns of a school-written standards spreadsheet (issue 606), in the order the template has them. */
export const STANDARD_COLUMNS = ["id", "code", "text", "subject", "grade", "parent_code"] as const;
/** The largest standards file, in UTF-8 bytes: room above the largest state subject (about 12 MB), and less time blocking the server. */
export const MAX_STANDARDS_BYTES = 15 * 1024 * 1024;
/** The most standards one set may hold: Florida's largest subject has about 1,700. */
export const MAX_STANDARDS = 20_000;
/** The most standards a preview lists by name for each kind of change; the counts cover all of them. */
export const PREVIEW_LISTED = 50;

/** One curriculum standard, or a heading above some, such as a strand. */
export const Standard = SchoolScoped.merge({
  setId: Id,
  /** The permanent ID a re-import matches on: the CASE GUID, or the spreadsheet row's own. Unique in its set. */
  sourceId: "string",
  code: "string | null",
  /** The wording as the source has it; a CASE package may write Markdown and line breaks. */
  text: "string",
  /** As the source writes it, such as "Mathematics (B.E.S.T.)". */
  subject: "string | null",
  /** 0 is kindergarten. Empty when the source names none that school-os has. */
  grades: "number.integer[]",
  /** What the source calls it, such as "Strand". */
  type: "string | null",
  parentId: Id.or("null"),
  /** Its place in the set, with every heading before what is under it. */
  position: "number.integer",
  /** Gone from the source's latest file. Kept, never deleted. */
  retired: "boolean",
});
export type Standard = typeof Standard.infer;

/** A set as the spreadsheet the school downloads, with every row's permanent ID filled in. */
export function standardsCsv(
  standards: Pick<
    Standard,
    "id" | "sourceId" | "code" | "text" | "subject" | "grades" | "parentId"
  >[],
) {
  const codes = new Map(standards.map((s) => [s.id, s.code]));
  return toCsv([
    [...STANDARD_COLUMNS],
    ...standards.map((s) => [
      s.sourceId,
      s.code,
      s.text,
      s.subject,
      s.grades.map((g) => (g === 0 ? "K" : g)).join("; "),
      s.parentId && codes.get(s.parentId),
    ]),
  ]);
}

/** A set of curriculum standards, such as one subject of Florida's (issue 606). */
export const StandardSet = SchoolScoped.merge({
  title: "string",
  source: "'case' | 'csv'",
  /** The CASE link it came from; null for a file. */
  url: "string | null",
  /** The source's licence or copyright notice. */
  notice: "string | null",
  /** Only sets that are on show where people pick standards. */
  active: "boolean",
  importedAt: IsoDateTime,
});
export type StandardSet = typeof StandardSet.infer;
export const StandardSetSummary = StandardSet.merge({
  current: "number.integer",
  retired: "number.integer",
});
export type StandardSetSummary = typeof StandardSetSummary.infer;

const file = type("string")
  .atMostLength(MAX_STANDARDS_BYTES)
  .narrow(
    (s, ctx) =>
      new TextEncoder().encode(s).length <= MAX_STANDARDS_BYTES ||
      ctx.reject({ message: "Over 15 MB." }),
  );
/** Where an import's standards come from: a CASE 1.1 package by link or file, or a school's spreadsheet. */
export const StandardsSource = type.or(
  { kind: "'link'", url: HttpUrlInput },
  { kind: "'case'", file },
  {
    kind: "'csv'",
    file,
    title: type("string.trim").to("1 <= string <= 200"),
    "notice?": type("string.trim").to("string <= 5000").or("undefined"),
  },
);
export type StandardsSource = typeof StandardsSource.infer;
const ImportInput = type({
  source: StandardsSource,
  /** The set to update. A CASE package finds its own set, so there it only guards against the wrong file. */
  "setId?": id.or("undefined"),
});

/** Why an import can't go ahead. Each has its text in the app's `standards.problem`. */
export const STANDARDS_PROBLEMS = [
  "linkPrivate",
  "linkFailed",
  "linkStatus",
  "linkTooBig",
  "linkLogin",
  "linkNotUtf8",
  "notJson",
  "notPackage",
  "badFile",
  "badItem",
  "empty",
  "tooMany",
  "notCommas",
  "missingColumns",
  "badQuotes",
  "extraCells",
  "missingValue",
  "badValue",
  "badGrade",
  "duplicateId",
  "duplicateCode",
  "missingParent",
  "missingItem",
  "twoParents",
  "cycle",
  "codeNeedsId",
  "idInOtherSet",
  "otherSet",
  "titleTaken",
  "tooBigWithIds",
] as const;
export const StandardsProblem = type({
  code: type.enumerated(...STANDARDS_PROBLEMS),
  /** The spreadsheet row, counted as the spreadsheet does; absent for CASE. */
  "row?": "number.integer | undefined",
  /** The CASE item: its code, or else its ID or place in the file. */
  "item?": "string | undefined",
  "detail?": "string | undefined",
});
export type StandardsProblem = typeof StandardsProblem.infer;
const Problem = type({ kind: "'problem'", problem: StandardsProblem });

const Listed = Standard.pick("code", "text", "subject", "grades", "type").merge({
  /** Its parent's code, or its text when it has none; null at the top. */
  parent: "string | null",
});
/** What an import saves on the set itself, besides the day. */
const SetFields = StandardSet.pick("title", "notice", "url");
/** `before` holds the old value of each field that changes, and no other. */
const Revised = Listed.merge({ before: Listed.partial() });
export type StandardsListed = typeof Listed.infer & Partial<Pick<typeof Revised.infer, "before">>;
const Changes = type("<t>", { count: "number.integer", first: `t[] <= ${PREVIEW_LISTED}` });
export const StandardsPreview = SetFields.merge({
  kind: "'ready'",
  /** The set's old value of each of its own fields that changes. */
  before: SetFields.partial(),
  /** The set this updates, by its title today; null for a new set. */
  updates: "string | null",
  added: Changes(Listed),
  changed: Changes(Revised),
  /** Retired standards the file has again. */
  returned: Changes(Revised),
  retired: Changes(Listed),
  unchanged: "number.integer",
  /** The order of the standards changes. */
  moved: "boolean",
  /** Codes two or more items share: allowed in CASE, where the ID tells them apart. */
  repeatedCodes: "string[]",
  /** Saving would change nothing. */
  upToDate: "boolean",
  /** What the preview was made from. Saving sends it back, and refuses if the file or the set has changed. */
  fingerprint: "string",
});
export type StandardsPreview = typeof StandardsPreview.infer;

/** A standard on a unit or an assignment (issue 607), in its current wording. */
export const TaggedStandard = Standard.pick("id", "code", "text", "retired").merge({
  /** New work may still be tagged with it: current, in a set that is on, and not a heading. */
  pickable: "boolean",
  /** Its set's licence or copyright notice, shown wherever the standard is. */
  notice: StandardSet.get("notice"),
});
export type TaggedStandard = typeof TaggedStandard.infer;

/** The standards an editor saves on a unit or an assignment, all of them. Left out, they stay as they are. */
export const StandardIds = NoNul.atLeastLength(1).array().atMostLength(500).or("undefined");
/** An edit that lists the standards replaces them, so it says which version it replaces. */
export const saysVersion = (draft: {
  id?: string | undefined;
  standardIds?: string[] | undefined;
  version?: string | undefined;
}) => !draft.id || !draft.standardIds || draft.version !== undefined;

/** How many standards the picker loads at a time. */
export const STANDARDS_PAGE = 25;
const Named = Standard.pick("id", "code", "text");
/** A standard as the picker lists it, with where it sits in its set. */
export const StandardChoice = Named.merge({
  setTitle: "string",
  notice: StandardSet.get("notice"),
  /** The headings it is under, the widest first. */
  headings: Named.array(),
});
export type StandardChoice = typeof StandardChoice.infer;

/** How far a class is with a standard (issue 608), the furthest first. A standard shows only the furthest. */
export const COVERAGE_STATES = ["assessed", "taught", "planned", "notCovered"] as const;
export const CoverageState = type.enumerated(...COVERAGE_STATES);
export type CoverageState = typeof CoverageState.infer;
/** How many standards the coverage view loads at a time. Most classes have fewer. */
export const COVERAGE_PAGE = 100;
/** A unit or an assignment tagged with a standard. */
export const TaggedWork = type.or(
  {
    kind: "'unit'",
    id: Id,
    title: "string",
    hidden: "boolean",
  },
  { kind: "'assignment'", id: Id, title: "string" },
);
export type TaggedWork = typeof TaggedWork.infer;
export const CoveredStandard = StandardChoice.merge({
  retired: Standard.get("retired"),
  /** Its set is on. */
  active: StandardSet.get("active"),
  state: CoverageState,
  work: TaggedWork.array(),
});
export type CoveredStandard = typeof CoveredStandard.infer;

/** Curriculum standard sets (issue 606). Staff whose role allows `manageStandards`. */
export const standardsProcedures = {
  sets: api
    .route({
      method: "GET",
      path: "/standards/sets",
      summary: "The school's standard sets, with how many standards each has",
    })
    .errors({ FORBIDDEN: {} })
    .output(StandardSetSummary.array()),
  list: api
    .route({
      method: "GET",
      path: "/standards/sets/{setId}",
      summary: "One set's current standards, each heading before what is under it",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ setId: id }))
    .output(Standard.array()),
  preview: postRead
    .route({
      method: "POST",
      path: "/standards/imports/preview",
      summary:
        "What importing this link or file would change. Saves nothing. A link must be on the public internet",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(ImportInput)
    .output(type.or(Problem, StandardsPreview)),
  import: api
    .route({
      method: "POST",
      path: "/standards/imports",
      summary:
        "Save a previewed import. Answers `stale` and saves nothing when the file or the set changed since the preview",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(ImportInput.merge({ fingerprint: "string <= 100" }))
    .output(type.or(Problem, { kind: "'stale'" }, { kind: "'saved'", set: StandardSetSummary })),
  setActive: api
    .route({
      method: "PATCH",
      path: "/standards/sets/{setId}",
      summary: "Turn a set on or off. Off hides it from pickers and changes nothing else",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ setId: id, active: "boolean" }))
    .output(type({ ok: "true" })),
  choices: api
    .route({
      method: "GET",
      path: "/sections/{sectionId}/standards",
      summary:
        "Standards the class's teachers can tag its work with, a page at a time: the ones for its subject and grade, or a search of every set that is on",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(
      type({
        sectionId: SectionId,
        /** Every word must be in the standard's code or text, or in a heading above it. */
        "query?": NoNul.atMostLength(200).or("undefined"),
        "offset?": QueryInteger.to("0 <= number <= 1000000").or("undefined"),
      }),
    )
    .output(
      type({
        choices: StandardChoice.array().atMostLength(STANDARDS_PAGE),
        total: "number.integer",
        /** Without a search: these match the class. False when none do, so these are all the school's. */
        forClass: "boolean",
        /** Of the sets that are on: pages with different versions, or totals, don't make one list. Empty when the page is. */
        version: "string",
      }),
    ),
  coverage: api
    .route({
      method: "GET",
      path: "/sections/{sectionId}/standards/coverage",
      summary:
        "Which standards a class has assessed, taught, planned or not covered, worked out from the standards on its units and assignments, a page at a time",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(
      type({
        sectionId: SectionId,
        "offset?": QueryInteger.to("0 <= number <= 1000000").or("undefined"),
      }),
    )
    .output(
      type({
        /** The current standards of the sets that are on for its subject and grade, and any other its work has. */
        standards: CoveredStandard.array().atMostLength(COVERAGE_PAGE),
        /** Over all pages. */
        counts: {
          "+": "reject",
          assessed: "number.integer",
          taught: "number.integer",
          planned: "number.integer",
          notCovered: "number.integer",
        },
        /** A set that is on has standards for the class's subject and grade. Without one, nothing is "not covered". */
        forClass: "boolean",
      }),
    ),
};
