import "../arktype.config.ts";
import { type } from "arktype";
import { HttpUrl, HttpUrlInput } from "../formats.ts";
import { api, id } from "../procedure.ts";
import { IsoDate, IsoDateTime, SchoolScoped } from "../record.ts";
import { PersonId } from "../schemas.ts";

/**
 * A link to a form, folder or outside tool on the staff home page (issue 486). Only the address:
 * the file stays where it is.
 */
export const StaffLink = SchoolScoped.merge({
  title: "string",
  url: HttpUrl,
  "note?": "string | undefined",
  /** One of the school's staff groups; absent means all staff. */
  "groupId?": "string | undefined",
  /** The last day it shows. */
  "endsOn?": IsoDate.or("undefined"),
  addedById: PersonId,
  addedAt: IsoDateTime,
  /** The viewer pinned it for themself. */
  pinned: "boolean",
});
export type StaffLink = typeof StaffLink.infer;

/** A new link, as the office writes it. Screens check the address with it before sending. */
export const StaffLinkInput = type({
  title: type("string.trim").to("1 <= string <= 120"),
  url: HttpUrlInput,
  "note?": type("string.trim").to("string <= 200").or("undefined"),
  "groupId?": "string | undefined",
  "endsOn?": "string.date.iso.date | undefined",
});

export const linksProcedures = {
  list: api
    .route({
      method: "GET",
      path: "/links",
      summary:
        "Staff links the signed-in person sees, pinned first, then newest. Who may add links also gets every link and the staff groups to send one to",
    })
    .errors({ FORBIDDEN: {} })
    .output(
      type({
        links: StaffLink.array(),
        /** The staff groups a link can go to; empty for people who can't add links. */
        groups: type({ id: "string", name: "string" }).array(),
      }),
    ),
  create: api
    .route({ method: "POST", path: "/links", summary: "Add a staff link" })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: {} })
    .input(StaffLinkInput)
    .output(StaffLink),
  delete: api
    .route({ method: "DELETE", path: "/links/{id}", summary: "Remove a staff link" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id }))
    .output(type({ ok: "boolean" })),
  /** Pinning is the viewer's own: it moves the link to the top for them only. */
  pin: api
    .route({
      method: "PUT",
      path: "/links/{id}/pin",
      summary: "Pin or unpin a staff link for yourself",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id, pinned: "boolean" }))
    .output(type({ ok: "boolean" })),
};
