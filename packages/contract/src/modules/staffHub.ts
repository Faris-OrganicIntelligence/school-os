import "../arktype.config.ts";
import { type } from "arktype";
import { ClockTime, UtcMillis } from "../formats.ts";
import { apiErrors } from "../errors.ts";
import { api } from "../procedure.ts";
import { PersonId, hasRole, type Person } from "../schemas.ts";

/** A staff identity is never inferred from family participation or from a saved chat. */
export const usesStaffHub = (p: Pick<Person, "roles" | "access">) =>
  !hasRole(p, "student") && (hasRole(p, "teacher") || (hasRole(p, "admin") && p.access.length > 0));

export const MAX_FORWARDED_MESSAGES = 20;
const key = type("1 <= string <= 160");
const title = type("string.trim").to("1 <= string <= 120");
const reason = type("string.trim").to("3 <= string <= 500");
// All comparisons and date cursors use the same sortable UTC form as toISOString().
const instant = UtcMillis;
const ids = PersonId.array();
const body = type("string.trim").to("string <= 8000");
const fileKind = type("'image' | 'video' | 'voice' | 'document'");
const emoji = type("string <= 32").matching(new RegExp("^\\p{RGI_Emoji}$", "v"));
const file = type({
  key: /^[\w-]+\.[a-z0-9]+$/,
  name: type("string.trim").to(
    type("1 <= string <= 180").matching(/^[^\\/\p{Cc}\p{Bidi_Control}]+$/u),
  ),
  type: "string <= 80",
  caption: type("string.trim").to("string <= 300"),
});
export type HubFile = typeof file.infer;

export const hubPreferences = type({
  density: "'compact' | 'standard' | 'comfortable'",
  available: "'hidden' | 'available' | 'busy' | 'away'",
  acceptDirect: "boolean",
  typing: "boolean",
  previews: "boolean",
  mutedChannels: key.array().atMostLength(500),
  favorites: emoji.array().atMostLength(12),
  snoozeUntil: instant.or("null"),
  quietFrom: ClockTime.or("null"),
  quietTo: ClockTime.or("null"),
  pauseInClass: "boolean",
});
export type HubPreferences = typeof hubPreferences.infer;
export const hubDefaults: HubPreferences = {
  density: "standard",
  available: "hidden",
  acceptDirect: true,
  typing: true,
  previews: true,
  mutedChannels: [],
  favorites: ["👍", "❤️", "👏", "😊", "✅"],
  snoozeUntil: null,
  quietFrom: null,
  quietTo: null,
  pauseInClass: false,
};
const person = type({
  id: PersonId,
  givenName: "string",
  familyName: "string",
  arabicName: "string | null",
  title: "string | null",
  available: hubPreferences.get("available"),
  acceptDirect: "boolean",
});
export type HubPerson = typeof person.infer;
const policy = type({
  enabled: "boolean",
  editMinutes: "0 <= number.integer <= 525600",
  allowForward: "boolean",
  anonymousMinimum: "2 <= number.integer <= 1000",
  holidays: "string.date.iso.date[] <= 366",
});
export type HubPolicy = typeof policy.infer;
const channelSettings = type({
  purpose: type("string.trim").to("string <= 280").describe("What the channel is for.", "self"),
  history: type("'year' | 'joining' | 'all' | 'date'").describe(
    "Rule for how far back members can read.",
    "self",
  ),
  since: type("string.date.iso.date | null").describe(
    "First readable date for date-based history.",
    "self",
  ),
  start: type("'members' | 'publishers'").describe("Who may start topics.", "self"),
  reply: type("'members' | 'publishers'").describe("Who may reply to topics.", "self"),
  archived: type("boolean").describe("Whether the channel is archived."),
  idleDays: type("0 <= number.integer <= 3650").describe(
    "Inactive days before a topic counts as resolved, or zero to disable.",
    "self",
  ),
});
export type HubChannelSettings = typeof channelSettings.infer;
/** A member may have joined before a date or school-year cutoff, or after it. */
export function widensHistory(current: HubChannelSettings, next: HubChannelSettings) {
  if (current.history === "all") return false;
  return (
    current.history !== next.history ||
    (next.history === "date" && (next.since ?? "") < (current.since ?? ""))
  );
}
const channel = channelSettings.merge({
  id: key.describe("Channel identifier.", "self"),
  name: type("string").describe("Channel display name."),
  kind: type("'staff' | 'group' | 'managed' | 'open'").describe(
    "How channel membership is determined.",
    "self",
  ),
  members: ids.describe("Staff members visible to the viewer.", "self"),
  joined: type("boolean").describe("Whether the viewer belongs to this channel."),
  canPublish: type("boolean").describe("Whether the viewer is a publisher."),
  canManage: type("boolean").describe("Whether the viewer may manage this channel."),
  canStart: type("boolean").describe("Whether the viewer may start topics."),
  canReply: type("boolean").describe("Whether the viewer may reply."),
  canLeave: type("boolean").describe("Whether the viewer may leave."),
  historyFrom: type("string | null").describe(
    "Earliest history visible to this viewer, if limited.",
    "self",
  ),
  // Public listings of open channels have no send token or member list.
  audience: key.or("''").describe("Audience token for sending, empty on public listings.", "self"),
});
export type HubChannel = typeof channel.infer;
const directory = type({
  viewerId: PersonId,
  policy,
  preferences: hubPreferences,
  people: person.array(),
  channels: channel.array(),
  canCreate: "boolean",
  canConfigure: "boolean",
  canReview: "boolean",
  canRedact: "boolean",
  canExport: "boolean",
  timeZone: "string",
  today: "string.date.iso.date",
  now: instant,
});
export type HubDirectory = typeof directory.infer;

const poll = type({
  question: title,
  mode: "'one' | 'many' | 'yesNoMaybe' | 'availability'",
  options: type("string.trim").to("1 <= string <= 100").array().atLeastLength(2).atMostLength(20),
  anonymous: "boolean",
  changes: "boolean",
  suggestions: "boolean",
  results: "'immediate' | 'voted' | 'closed' | 'organiser'",
  eligible: ids.atMostLength(1000),
  closesAt: instant.or("null"),
});
export type HubPoll = typeof poll.infer;
const pollView = poll.omit("eligible").merge({
  minimum: "number.integer",
  mayVote: "boolean",
  closed: "boolean",
  mine: "number[]",
  tallies: type({ total: "number.integer", voters: ids }).array().or("null"),
});
const receiptSource = type({
  messageId: key.describe("The supporting post in this topic.", "self"),
  editedAt: instant
    .or("null")
    .describe("The revision selected by the resolver, null for the original.", "self"),
});
const receiptLinks = receiptSource
  .merge({
    excerpt: type("string").describe("A short passage from the still readable revision."),
  })
  .array()
  .describe("Supporting posts whose selected revision the reader may still open.", "self");
const quote = type({
  messageId: key,
  passage: type("string.trim").to("1 <= string <= 1000"),
  "sourceEditedAt?": instant.or("null").or("undefined"),
});
const channelAddress = type({ kind: "'channel'", channelId: key });
const directAddress = type({ kind: "'direct'", recipients: ids.atLeastLength(1).atMostLength(30) });
const topicAddress = type({ kind: "'topic'", topicId: key });
export const hubAddress = type.or(
  channelAddress,
  directAddress,
  topicAddress.merge({
    "source?": quote.omit("passage").or("undefined"),
    "replyClientId?": "string.uuid | undefined",
  }),
);
export type HubAddress = typeof hubAddress.infer;
const target = type.or(
  channelAddress.merge({ title: type("string.trim").to("string <= 120"), audience: key }),
  directAddress,
  topicAddress.merge({ audience: key }),
);
export type HubTarget = typeof target.infer;
export const hubSend = type({
  clientId: "string.uuid",
  senderId: PersonId,
  target,
  body,
  files: file.array().atMostLength(10),
  quote: quote.or("null"),
  mentions: ids.atMostLength(100),
  everyone: "boolean",
  poll: poll.or("null"),
  silent: "boolean",
  scheduledAt: instant.or("null"),
});
export type HubSend = typeof hubSend.infer;

/** Check the proposed instant when scheduling and the actual instant when delivering. */
export function hubScheduleError(at: string | null, ballot: HubPoll | null, now: string) {
  if (at && at <= now) return "invalidTime";
  if (ballot?.closesAt && ballot.closesAt <= (at ?? now)) return "pollDeadline";
  return null;
}
const reaction = type({ emoji: "string", count: "number.integer", mine: "boolean" });
const message = type({
  id: key.describe("Message identifier.", "self"),
  clientId: type("string | null").describe(
    "Identifier the viewer's app gave a message the viewer sent, otherwise null.",
    "self",
  ),
  seq: type("number.integer").describe("Message sequence number.", "self"),
  topicId: key.describe("Topic containing this message.", "self"),
  authorId: PersonId.describe("Person who wrote the message.", "self"),
  body: type("string").describe("Readable message text."),
  sentAt: instant.describe("Time the message was sent.", "self"),
  files: file.array().describe("Attached files.", "self"),
  mentions: ids.describe("Staff mentioned by the author.", "self"),
  everyone: type("boolean").describe("Whether the message mentions everyone."),
  quote: quote
    .merge({ authorId: PersonId })
    .or("null")
    .describe("Quoted passage with source when available.", "self"),
  forwardedBy: PersonId.or("null").describe("Staff member who forwarded the message.", "self"),
  originalId: key.or("null").describe("Original message identifier for a forward.", "self"),
  editedAt: instant.or("null").describe("Time of the last edit, if edited.", "self"),
  deleted: type("boolean").describe("Whether the message was deleted."),
  reactions: reaction.array().describe("Emoji counts and viewer reactions.", "self"),
  saved: type("boolean").describe("Whether the viewer saved this message."),
  reminder: instant.or("null").describe("Viewer reminder time, if set.", "self"),
  pinned: type("boolean").describe("Whether the message is pinned."),
  poll: pollView.or("null").describe("Poll visible to this viewer, if present.", "self"),
  canReact: type("boolean").describe("Whether the viewer may react."),
  canEdit: type("boolean").describe("Whether the viewer may edit."),
  canDelete: type("boolean").describe("Whether the viewer may delete."),
});
export type HubMessage = typeof message.infer;
export const hubResolution = type({
  id: type("number.integer").describe("Identifier of a past topic resolution.", "self"),
  topicId: key.describe("Topic the decision belongs to.", "self"),
  resolvedAt: instant.describe("Time the topic was resolved.", "self"),
  resolvedBy: PersonId.or("null").describe("Person who resolved the topic, if recorded.", "self"),
  summary: type("string | null").describe(
    "Decision summary before reopening, if supplied.",
    "self",
  ),
  reopenedAt: instant.describe("Time the topic was reopened.", "self"),
  reopenedBy: PersonId.describe("Person who reopened the topic.", "self"),
  receipts: receiptLinks,
});
const topic = type({
  id: key.describe("Stable topic identifier.", "self"),
  channelId: key
    .or("null")
    .describe("Containing channel, absent for direct conversations.", "self"),
  title: type("string").describe("Topic heading."),
  createdBy: PersonId.describe("Staff member who started the topic.", "self"),
  participants: ids.describe(
    "Direct participants or the channel members who can see this topic. Empty when all channel members can see it.",
    "self",
  ),
  audience: key.describe("Audience token for sending replies.", "self"),
  canReply: type("boolean").describe("Whether the viewer may reply."),
  canManage: type("boolean").describe("Whether the viewer may manage this topic."),
  canModerate: type("boolean").describe("Whether the viewer may moderate this topic."),
  resolvedAt: instant.or("null").describe("Time of the current resolution, if resolved.", "self"),
  resolvedBy: PersonId.or("null").describe("Person who resolved the topic, if recorded.", "self"),
  summary: type("string | null").describe("Current decision summary, if supplied.", "self"),
  closesAt: instant.or("null").describe("Scheduled closing time, if set.", "self"),
  locked: type("boolean").describe("Whether replies are locked."),
  pinned: type("boolean").describe("Whether the topic is pinned for everyone."),
  personalPin: type("boolean").describe("Whether the viewer pinned this topic."),
  following: type("boolean").describe("Whether the viewer follows this topic."),
  muted: type("boolean").describe("Whether the viewer muted this topic."),
  readSeq: type("number.integer").describe("Last message sequence read by the viewer.", "self"),
  unread: type("number.integer").describe("Number of unread messages for the viewer.", "self"),
  related: type({ id: key, title: "string" })
    .array()
    .describe("Linked topics visible to the viewer.", "self"),
  latest: message.or("null").describe("Latest visible message, if any.", "self"),
});
export { channel as hubChannel, topic as hubTopic, message as hubMessage };
export type HubTopic = typeof topic.infer;
const filter = type.enumerated(
  "all",
  "unread",
  "direct",
  "mentions",
  "groups",
  "replies",
  "followed",
  "saved",
  "reminders",
  "resolved",
  "pins",
  "recent",
  "alerts",
);
export const hubFilter = type({
  "channelId?": key.or("undefined"),
  "topicId?": key.or("undefined"),
  "filter?": filter.or("undefined"),
  "phrase?": type("string.trim").to("string <= 150").or("undefined"),
  "authorId?": PersonId.or("undefined"),
  "from?": "string.date.iso.date | undefined",
  "until?": "string.date.iso.date | undefined",
  "file?": fileKind.or("'any'").or("'poll'").or("'link'").or("undefined"),
  "before?": "number.integer > 0 | undefined",
  "beforePinned?": "boolean | undefined",
});
export type HubFilter = typeof hubFilter.infer;
const history = type({
  "topicId?": key.or("undefined"),
  "anchor?": key.or("undefined"),
  "day?": "string.date.iso.date | undefined",
  "firstUnread?": "boolean | undefined",
  "before?": "number.integer > 0 | undefined",
  "after?": "number.integer > 0 | undefined",
});
export type HubHistory = typeof history.infer;
const byTopic = type({ topicId: key });
const byMessage = type({ messageId: key });
const done = type({ ok: "true" });
const endpoint = api.errors({
  FORBIDDEN: {},
  NOT_FOUND: {},
  BAD_REQUEST: apiErrors.BAD_REQUEST,
  CONFLICT: {},
});
const readEndpoint = endpoint.meta({ reads: true });
const channelChange = type.or(
  {
    kind: "'create'",
    name: title,
    mode: "'managed' | 'open'",
    members: ids.atMostLength(1000),
    settings: channelSettings,
  },
  {
    kind: "'configure'",
    channelId: key,
    settings: channelSettings,
    audience: key,
    discloseHistory: "boolean",
  },
  {
    kind: "'members'",
    channelId: key,
    members: ids.atMostLength(1000),
    audience: key,
    discloseHistory: "boolean",
  },
  { kind: "'join'", channelId: key, join: "boolean" },
);
export type HubChannelChange = typeof channelChange.infer;
const organise = type.or(
  {
    kind: "'resolve'",
    summary: type("string.trim").to("string <= 500"),
    "receipts?": receiptSource.array().atMostLength(10).or("undefined"),
  },
  { kind: "'reopen'" },
  { kind: "'rename'", title },
  { kind: "'lock'", locked: "boolean" },
  { kind: "'pin'", pinned: "boolean" },
  { kind: "'closeAt'", closesAt: instant.or("null") },
  { kind: "'move'", channelId: key, audience: key },
  { kind: "'split'", messageId: key, title },
  { kind: "'merge'", into: key },
  { kind: "'link'", other: key },
  { kind: "'promote'", channelId: key, audience: key, title },
  {
    kind: "'invite'",
    participants: ids.atLeastLength(1).atMostLength(30),
    audience: key,
    discloseHistory: "true",
  },
);
export type HubOrganise = typeof organise.infer;
const action = type.or(
  { kind: "'react'", emoji, active: "boolean" },
  { kind: "'save'", saved: "boolean" },
  { kind: "'remind'", at: instant.or("null") },
  { kind: "'pin'", pinned: "boolean" },
  {
    kind: "'edit'",
    body: type("string.trim").to("1 <= string <= 8000"),
    editedAt: instant.or("null"),
  },
  { kind: "'delete'", reason },
  { kind: "'report'", reason },
  { kind: "'vote'", choices: "(number.integer >= 0)[] <= 20" },
  { kind: "'suggest'", option: type("string.trim").to("1 <= string <= 100") },
  { kind: "'closePoll'", closed: "boolean", closesAt: instant.or("null") },
);
export type HubAction = typeof action.infer;
const state = type.or(
  { kind: "'read'", through: "number.integer > 0" },
  { kind: "'unread'" },
  // "No reply needed" up to this message; an earlier number undoes it.
  { kind: "'noReply'", through: "number.integer >= 0" },
  { kind: "'pin'", active: "boolean" },
  { kind: "'follow'", active: "boolean" },
  { kind: "'mute'", active: "boolean" },
  { kind: "'typing'", active: "boolean" },
);
export type HubStateChange = typeof state.infer;
const page = type({ more: "boolean" });
const timed = type({ refreshAfter: "number.integer > 0 | null" });
const receipt = type({
  topicId: key.or("null"),
  messageId: key.or("null"),
  scheduled: "boolean",
});
const scheduleCursor = type({ at: instant, clientId: "string.uuid" });
const report = type({
  id: key,
  messageId: key,
  reportedAt: instant,
  held: "boolean",
  reviewed: "boolean",
});
const oversight = type({
  messageId: key,
  "reportId?": key.or("undefined"),
  reason,
  purpose: "'review' | 'export'",
});

/** Reads use POST for search and private cursors so URLs and access logs carry no search text. */
export const staffHubProcedures = {
  directory: endpoint.route({ method: "GET", path: "/staff-hub/directory" }).output(directory),
  policy: endpoint.route({ method: "POST", path: "/staff-hub/policy" }).input(policy).output(done),
  preferences: endpoint
    .route({ method: "POST", path: "/staff-hub/preferences" })
    .input(hubPreferences)
    .output(done),
  channel: endpoint
    .route({ method: "POST", path: "/staff-hub/channel" })
    .input(channelChange)
    .output(type({ id: key })),
  inbox: readEndpoint
    .route({ method: "POST", path: "/staff-hub/inbox" })
    .input(hubFilter)
    .output(page.merge({ "...": timed, topics: topic.array() })),
  front: readEndpoint.route({ method: "GET", path: "/staff-hub/front" }).output(
    type({
      items: type({
        topicId: key,
        messageId: key,
        seq: "number.integer",
        authorId: PersonId,
        sentAt: instant,
        doneSeq: type("number.integer").describe(
          "Where to set No reply needed back to, to undo it.",
          "self",
        ),
        channelId: key.or("null"),
        title: "string",
        participants: ids,
        kind: "'mention' | 'direct' | 'reply'",
        excerpt: "string",
      })
        .array()
        .describe("Conversations that need the viewer, newest first.", "self"),
      channels: type({ channelId: key, unread: "number.integer" })
        .array()
        .describe("Unread messages in each channel the viewer has not muted.", "self"),
    }),
  ),
  activity: readEndpoint
    .route({ method: "POST", path: "/staff-hub/activity" })
    .input(hubFilter)
    .output(
      page.merge({
        "...": timed,
        items: type({
          message,
          channelId: key.or("null"),
          title: "string",
          decision: "string | null",
          participants: ids,
          audience: key,
          canReply: "boolean",
        }).array(),
      }),
    ),
  history: readEndpoint
    .route({ method: "POST", path: "/staff-hub/history" })
    .input(history)
    .output(
      timed.merge({
        topic,
        moveAudiences: "string[]",
        receipts: receiptLinks,
        messages: message.array(),
        older: "boolean",
        newer: "boolean",
        typing: ids,
        focus: "number.integer | null",
      }),
    ),
  resolutions: readEndpoint
    .route({ method: "POST", path: "/staff-hub/resolutions" })
    .input(byTopic.merge({ "before?": "number.integer > 0 | undefined" }))
    .output(
      page.merge({
        items: hubResolution.array(),
      }),
    ),
  send: endpoint.route({ method: "POST", path: "/staff-hub/send" }).input(hubSend).output(receipt),
  organise: endpoint
    .route({ method: "POST", path: "/staff-hub/organise" })
    .input(byTopic.merge({ action: organise }))
    .output(byTopic),
  state: endpoint
    .route({ method: "POST", path: "/staff-hub/state" })
    .input(byTopic.merge({ action: state }))
    .output(done),
  act: endpoint
    .route({ method: "POST", path: "/staff-hub/act" })
    .input(byMessage.merge({ action }))
    .output(done),
  forward: endpoint
    .route({ method: "POST", path: "/staff-hub/forward" })
    .input(
      type({
        messageIds: key.array().atLeastLength(1).atMostLength(MAX_FORWARDED_MESSAGES),
        topicId: key,
        audience: key,
        clientId: "string.uuid",
      }),
    )
    .output(done),
  destinations: readEndpoint
    .route({ method: "POST", path: "/staff-hub/destinations" })
    .input(type({ addresses: hubAddress.array().atLeastLength(1).atMostLength(250) }))
    .output(
      type({
        index: "number.integer",
        title: "string",
        participants: ids,
        channelId: key.or("null"),
        "quoteChanged?": "boolean | undefined",
        "replySent?": "boolean | undefined",
        "mergedInto?": key.or("undefined"),
      }).array(),
    ),
  scheduled: endpoint
    .route({ method: "GET", path: "/staff-hub/scheduled" })
    .input(type({ "after?": scheduleCursor.or("undefined") }).or("undefined"))
    .output(
      type({
        items: type
          .or(
            {
              kind: "'scheduled'",
              send: hubSend,
              failed: "boolean",
              title: "string",
            },
            { kind: "'unavailable'", clientId: "string.uuid" },
          )
          .array(),
        next: scheduleCursor.or("null"),
      }),
    ),
  reschedule: endpoint
    .route({ method: "POST", path: "/staff-hub/reschedule" })
    .input(type({ clientId: "string.uuid", at: instant.or("null"), body }))
    .output(done),
  reports: endpoint
    .route({ method: "GET", path: "/staff-hub/reports" })
    .input(
      type({ "before?": report.pick("id", "reportedAt", "reviewed").or("undefined") }).or(
        "undefined",
      ),
    )
    .output(type({ items: report.array(), more: "boolean" })),
  inspect: readEndpoint
    .route({ method: "POST", path: "/staff-hub/inspect" })
    .input(oversight)
    .output(
      type({
        body: "string",
        concern: "string | null",
        files: file.omit("key").array(),
        poll: type({ question: "string", options: "string[]" }).or("null"),
        reactions: type({ personId: PersonId, emoji: "string" }).array(),
        revisions: type({ body: "string", at: instant }).array(),
        authorId: PersonId,
        sentAt: instant,
        held: "boolean",
      }),
    ),
  review: endpoint
    .route({ method: "POST", path: "/staff-hub/review" })
    .input(
      type({
        reportId: key,
        reason,
        decision: "'dismiss' | 'redact' | 'hold' | 'release'",
      }),
    )
    .output(done),
  pulse: readEndpoint
    .route({ method: "POST", path: "/staff-hub/pulse" })
    .input(type({ after: "string <= 80", wait: "boolean", "watch?": key.or("undefined") }))
    .output(
      type.or(
        { kind: "'idle'", version: "string", typing: "boolean" },
        {
          kind: "'updated'",
          version: "string",
          enabled: "boolean",
          unread: "number.integer",
          alerts: "number.integer",
          reminders: "number.integer",
          latest: type({
            seq: "number.integer",
            messageId: key,
            topicId: key,
            kind: "'mention' | 'group' | 'reply' | 'direct' | 'follow'",
          }).or("null"),
          reminder: type({ at: instant, messageId: key, topicId: key }).or("null"),
        },
      ),
    ),
};
