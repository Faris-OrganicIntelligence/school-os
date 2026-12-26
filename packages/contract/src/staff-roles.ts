import "./arktype.config.ts";
import { type } from "arktype";
import { Ability } from "./abilities.ts";
import { PersonId, SectionId } from "./schemas.ts";

/** A named list of abilities a school gives its staff (issue 380). */
export const StaffRole = type({
  id: type("string").describe("Staff role identifier."),
  name: type("string.trim").to("1 <= string <= 60").describe("School name for the role.", "self"),
  abilities: Ability.array().describe("Abilities granted by the role.", "self"),
  /** Always allows everything, including abilities added later. A school has exactly one such role. */
  full: type("boolean").describe("Grants all current and future abilities."),
});

const GradeLevels = type("(0 <= number.integer <= 12)[] >= 1");

/** Where a role counts. */
export const RoleScope = type.or(
  { kind: "'school'" },
  {
    kind: "'grades'",
    gradeLevels: GradeLevels,
  },
  { kind: "'classes'", sectionIds: SectionId.array().atLeastLength(1) },
);

/** One person holding one role. */
export const RoleGrant = type({ roleId: "string", personId: PersonId, scope: RoleScope });

/** Who is in a group: people picked by hand, or staff the school's records put there (issue 382). */
export const GroupMembers = type.or(
  { kind: "'people'", personIds: PersonId.array() },
  { kind: "'teachers'" },
  /** Whoever teaches a class in these grades today. */
  { kind: "'gradeTeachers'", gradeLevels: GradeLevels },
);

/** Staff who get the same roles together. Someone who joins or leaves gains or loses them at once. */
export const StaffGroup = type({
  id: type("string").describe("Staff group identifier."),
  name: type("string.trim")
    .to("1 <= string <= 60")
    .describe("School name for this staff group.", "self"),
  members: GroupMembers.describe("People or teacher selection rule defining membership.", "self"),
  roles: RoleGrant.pick("roleId", "scope")
    .array()
    .describe("Staff roles and scopes granted to each member.", "self"),
});

export type GroupMembers = typeof GroupMembers.infer;
export type StaffGroup = typeof StaffGroup.infer;
export type StaffRole = typeof StaffRole.infer;
export type RoleScope = typeof RoleScope.infer;
export type RoleGrant = typeof RoleGrant.infer;
