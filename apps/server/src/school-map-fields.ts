import {
  Person,
  Section,
  StaffGroup,
  StaffRole,
  StudentGroup,
  hubChannel,
  hubMessage,
  hubResolution,
  hubTopic,
} from "@school-os/contract";

const schemas = {
  person: Person,
  section: Section,
  studentGroup: StudentGroup,
  staffGroup: StaffGroup,
  staffRole: StaffRole,
  channel: hubChannel,
  topic: hubTopic,
  resolution: hubResolution,
  message: hubMessage,
};

export type SchoolMapSchemas = typeof schemas;

/**
 * Each record's fields and their descriptions, read from its schema. In its own file because the demo's
 * build writes the answer in its place (apps/demo/vite.config.ts): its checks can't be read this way.
 */
export const schoolMapFields = Object.fromEntries(
  Object.entries(schemas).map(([kind, schema]) => {
    const { properties } = schema.toJsonSchema({ fallback: { default: (c) => c.base } });
    return [
      kind,
      Object.entries(properties ?? {}).map(([name, field]) => [name, field.description] as const),
    ];
  }),
);
