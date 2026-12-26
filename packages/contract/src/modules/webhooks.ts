import "../arktype.config.ts";
import { type } from "arktype";
import { HttpUrl } from "../formats.ts";
import { apiErrors } from "../errors.ts";
import { api, id } from "../procedure.ts";
import { Id, IsoDateTime, SchoolScoped } from "../record.ts";

/** Events other systems can subscribe to (#34). Each is listed in the OpenAPI file's `webhooks`. */
export const WEBHOOK_EVENT_TYPES = [
  "student.enrolled",
  "attendance.recorded",
  "announcement.published",
  "alert.sent",
] as const;
export const WebhookEventType = type.enumerated(...WEBHOOK_EVENT_TYPES);

/** What every webhook body looks like: the event, when, and the record's ids. Never names or grades. */
export const WebhookEvent = type({
  type: WebhookEventType,
  timestamp: IsoDateTime,
  data: "Record<string, string>",
});

/** Where the school sends events (#34). The secret is shown once, when it is created. */
export const WebhookEndpoint = SchoolScoped.merge({
  url: "string",
  events: WebhookEventType.array().atLeastLength(1),
  paused: "boolean",
  /** Allowed to reach an address on the school's own network. */
  allowPrivate: "boolean",
  /** The last 4 characters, so the admin can tell secrets apart. */
  secretEnd: "string",
  createdAt: IsoDateTime,
});

export const WebhookDelivery = SchoolScoped.merge({
  endpointId: Id,
  event: WebhookEventType,
  at: IsoDateTime,
  test: "boolean",
  status: "'delivered' | 'failed'",
  /** The receiver's HTTP status, or null when it couldn't be reached. */
  responseCode: "number | null",
  /** The signed headers that were sent, for checking a receiver. */
  headers: "Record<string, string>",
  body: "string",
});

export type WebhookEventType = typeof WebhookEventType.infer;
export type WebhookEndpoint = typeof WebhookEndpoint.infer;
export type WebhookDelivery = typeof WebhookDelivery.infer;

export const webhooksProcedures = {
  list: api
    .route({
      method: "GET",
      path: "/webhooks",
      summary: "Endpoints, and deliveries newest first",
    })
    .errors({ FORBIDDEN: {} })
    .output(type({ endpoints: WebhookEndpoint.array(), deliveries: WebhookDelivery.array() })),
  create: api
    .route({
      method: "POST",
      path: "/webhooks",
      summary:
        "Add an endpoint. Refuses an address on the school's own network unless allowPrivate is set and the host allows it (WEBHOOKS_ALLOW_PRIVATE=on), and a link-local address always",
    })
    .errors({ FORBIDDEN: {}, BAD_REQUEST: apiErrors.BAD_REQUEST })
    .input(
      type({
        url: HttpUrl,
        events: WebhookEventType.array().atLeastLength(1),
        allowPrivate: type("boolean").default(false),
      }),
    )
    .output(type({ endpoint: WebhookEndpoint, secret: "string" })),
  setPaused: api
    .route({ method: "PATCH", path: "/webhooks/{id}", summary: "Pause or resume an endpoint" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id, paused: "boolean" }))
    .output(WebhookEndpoint),
  delete: api
    .route({ method: "DELETE", path: "/webhooks/{id}", summary: "Remove an endpoint" })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id }))
    .output(type({ ok: "boolean" })),
  test: api
    .route({
      method: "POST",
      path: "/webhooks/{id}/test",
      summary: "Send a signed test event now",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ id }))
    .output(WebhookDelivery),
  resend: api
    .route({
      method: "POST",
      path: "/webhook-deliveries/{deliveryId}/resend",
      summary: "Send a logged delivery again, with a fresh timestamp and signature",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(type({ deliveryId: id }))
    .output(WebhookDelivery),
};
