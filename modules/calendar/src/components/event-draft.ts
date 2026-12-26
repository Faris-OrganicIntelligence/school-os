import "@school-os/contract/arktype.config";
import { type } from "arktype";
import { useKept } from "@school-os/ui/lib/drafts";

/** A half-made event, new or a change, with the version a change was typed over. */
const EventDraft = type({
  title: "string",
  startDate: "string",
  startTime: "string",
  "endDate?": "string | undefined",
  "endTime?": "string | undefined",
  "kind?": "string | undefined",
  "who?": "'school' | 'grade' | 'class' | 'me' | undefined",
  "grade?": "string | undefined",
  "sectionId?": "string | undefined",
  "place?": "string | undefined",
  "note?": "string | undefined",
  "multiDay?": "boolean | undefined",
  /** A new event's ID, so a save sent again is known. */
  "newId?": "string | undefined",
  "version?": "string | undefined",
});

/** `eventId` undefined is the one new event being written. */
export const eventDraftKey = (eventId: string | undefined) =>
  eventId ? `event:${eventId}` : "new-event";

export const useEventDraft = (eventId: string | undefined) =>
  useKept(eventDraftKey(eventId), EventDraft);
