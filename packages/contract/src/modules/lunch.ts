import "../arktype.config.ts";
import { type } from "arktype";
import { apiErrors } from "../errors.ts";
import { api } from "../procedure.ts";
import { Id } from "../record.ts";
import { PersonId } from "../schemas.ts";

/** Who a school lets order lunch (issue 487); the school decides, families and staff by default. */
export const LunchOrderer = type("'families' | 'staff'");
export const LunchSettings = type({ orderers: LunchOrderer.array() });

/** School-local wall time to the minute, "2026-12-11T12:00", as a time field gives it. */
const WallTime = type("string.date.iso").matching(/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\dZ?$/);

/** One meal on one day of a week's menu. Prices are in cents. */
export const LunchOption = type({
  id: Id,
  date: "string.date.iso.date",
  name: type("string.trim").to("1 <= string <= 80"),
  /** Who makes it, so the office knows what to order from whom; a school can use several. */
  caterer: type("string.trim").to("string <= 80"),
  priceCents: "0 <= number.integer <= 100000",
});

/** A week's menu: seven days from `startsOn`, closing for orders at `deadline`. */
export const LunchWeek = type({
  startsOn: "string.date.iso.date",
  deadline: WallTime,
  /** The office reopened ordering until this time for people who forgot. */
  "reopenUntil?": WallTime.or("undefined"),
  options: LunchOption.array(),
  /** Orders can be placed or changed now. */
  open: "boolean",
  /** Only for people who manage lunch. Saving takes the one opened; `""` for a week not there yet. */
  "version?": "string | undefined",
});

export const SaveLunchWeek = LunchWeek.omit("open", "options").merge({
  /** Options without an `id` are new. Leaving one out removes it, unless someone ordered it. */
  options: LunchOption.partial("id").array().atMostLength(100),
});

/** One person's lunch on one day. */
export const LunchOrder = type({ personId: PersonId, date: "string.date.iso.date", optionId: Id });

/** Someone the viewer orders for: themself as staff, or their child. */
export const LunchEater = type({
  personId: PersonId,
  name: "string",
  /** A child who is leaving: no lunch is ordered after this day. */
  "lastDay?": "string.date.iso.date | undefined",
});

/** An order with who it's for, for the office's totals and hand-out lists. */
export const LunchListRow = LunchOrder.merge({
  name: "string",
  /** The meal and its caterer as saved now, so a list never leans on an older menu copy. */
  meal: "string",
  caterer: "string",
  /** The school's Arabic spelling, when it has one (ADR 0011). */
  "arabicName?": "string | undefined",
  /** Absent for staff. */
  "gradeLevel?": "number.integer | undefined",
});

export type LunchOrderer = typeof LunchOrderer.infer;
export type LunchSettings = typeof LunchSettings.infer;
export type LunchOption = typeof LunchOption.infer;
export type LunchWeek = typeof LunchWeek.infer;
export type SaveLunchWeek = typeof SaveLunchWeek.infer;
export type LunchOrder = typeof LunchOrder.infer;
export type LunchEater = typeof LunchEater.infer;
export type LunchListRow = typeof LunchListRow.infer;

export const lunchProcedures = {
  menus: api
    .route({
      method: "GET",
      path: "/lunch",
      summary:
        "Menus for weeks that haven't ended, who the viewer may order for, and their orders in those weeks",
    })
    .output(
      type({
        weeks: LunchWeek.array(),
        orderFor: LunchEater.array(),
        orders: LunchOrder.array(),
      }),
    ),
  order: api
    .route({
      method: "PUT",
      path: "/lunch/orders",
      summary:
        "Order one option for one person and day, or clear it with null. Only for themself as staff or their own child, while the week is open (CONFLICT once closed)",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {}, CONFLICT: {} })
    .input(type({ personId: PersonId, date: "string.date.iso.date", optionId: Id.or("null") }))
    .output(type({ ok: "boolean" })),
  saveWeek: api
    .route({
      method: "PUT",
      path: "/lunch/weeks",
      summary:
        "Add or change a week's menu, deadline and late-order time. People who manage lunch only; CONFLICT when it overlaps another week or removes an option someone ordered. With `version`, a save over newer changes is refused (recordChanged)",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST, CONFLICT: {} })
    .input(SaveLunchWeek)
    .output(LunchWeek),
  list: api
    .route({
      method: "GET",
      path: "/lunch/weeks/{startsOn}/orders",
      summary: "Every order in a week, with names and grades. People who manage lunch only",
    })
    .errors({ FORBIDDEN: {} })
    .input(type({ startsOn: "string.date.iso.date" }))
    .output(LunchListRow.array()),
  settings: api
    .route({ method: "GET", path: "/lunch/settings", summary: "Who may order lunch" })
    .errors({ FORBIDDEN: {} })
    .output(LunchSettings),
  saveSettings: api
    .route({
      method: "PUT",
      path: "/lunch/settings",
      summary: "Choose who may order lunch. People who manage lunch only",
    })
    .errors({ FORBIDDEN: {} })
    .input(LunchSettings)
    .output(LunchSettings),
};
