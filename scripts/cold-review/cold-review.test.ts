import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { check, isDocsOnly, READ_BY_CODE, record, type Repo } from "./cold-review.ts";

const X = "a".repeat(40);
const Y = "b".repeat(40);

function fake(over: Partial<Repo> = {}) {
  const calls: string[] = [];
  const repo: Repo = {
    changedPaths: () => ["apps/server/src/access.ts"],
    hasVerdict: () => false,
    pullRequest: () => ({ head: X, base: "main", state: "open" }),
    comment: (pr, body) => {
      calls.push(`comment ${pr} ${body}`);
      return "https://example.test/note";
    },
    setStatus: (sha, state) => calls.push(`${state} ${sha}`),
    ...over,
  };
  return { repo, calls };
}

describe("isDocsOnly", () => {
  it.each([
    [["docs/privacy.md", "README.md", "docs/images/a.svg", "docs/adr/0001-x.md"], true],
    // A code file moved into docs/: git lists the old name too.
    [["apps/server/src/access.ts", "docs/access.md"], false],
    [["docs/run.ts"], false],
    [["docs/diagrams/page.html"], false],
    [["docs/.claude/skills/a/SKILL.md"], false],
    [["docs/AGENTS.md"], false],
    [["AGENTS.md"], false],
    [["Docs/privacy.md"], false],
    [["docs/privacy.md\n.github/workflows/ci.yml"], false],
    [["docs/a.md/evil.ts"], false],
    [[".github/workflows/cold-review.yml"], false],
    [["pnpm-lock.yaml"], false],
    [["apps/help/src/content/docs/groups.md"], false],
    [["scripts/cold-review/cold-review.ts", "docs/privacy.md"], false],
    [[], false],
  ])("%j is %s", (paths, docs) => expect(isDocsOnly(paths)).toBe(docs));

  it("one code file among thousands of docs counts", () => {
    const docs = Array.from({ length: 4000 }, (_, i) => `docs/research/${i}.md`);
    expect(isDocsOnly(docs)).toBe(true);
    expect(isDocsOnly([...docs, "apps/a.ts"])).toBe(false);
  });

  it("knows every doc that code reads", () => {
    const root = resolve(import.meta.dirname, "../..");
    const files = execFileSync("git", ["ls-files", "*.ts", "*.tsx", "*.mjs", "*.astro"], {
      cwd: root,
      encoding: "utf8",
    });
    const read = files
      .split("\n")
      .filter((file) => file !== "" && !file.startsWith("prototypes/"))
      .flatMap((file) => [
        ...readFileSync(resolve(root, file), "utf8").matchAll(
          /(?:readFileSync\(|^import )[^\n]*?["'/](docs\/[\w/.-]+\.md)/gm,
        ),
      ])
      .map((match) => match[1]);
    expect(new Set(read)).toEqual(new Set(READ_BY_CODE));
  });
});

describe("check", () => {
  it("is green for docs and pending for code", () => {
    const docs = fake({ changedPaths: () => ["docs/privacy.md"] });
    check(docs.repo, X);
    expect(docs.calls).toEqual([`success ${X}`]);
    const code = fake();
    check(code.repo, X);
    expect(code.calls).toEqual([`pending ${X}`]);
  });

  it("is pending when git can't tell what changed", () => {
    const { repo, calls } = fake({
      changedPaths: () => {
        throw new Error("no merge base");
      },
    });
    check(repo, X);
    expect(calls).toEqual([`pending ${X}`]);
  });

  it("keeps a verdict a person recorded", () => {
    const { repo, calls } = fake({ hasVerdict: () => true, changedPaths: () => ["docs/a.md"] });
    check(repo, X);
    expect(calls).toEqual([]);
  });
});

describe("record", () => {
  it("writes the note, then turns the reviewed commit green", () => {
    const { repo, calls } = fake();
    record(repo, 7, X, "PASS", "Ran the tests.");
    expect(calls).toEqual([
      `comment 7 Ran the tests.\n\n**Cold review: PASS** for commit ${X}\n`,
      `success ${X}`,
    ]);
  });

  it("turns a FIX red", () => {
    const { repo, calls } = fake();
    record(repo, 7, X, "FIX", "access.ts:3 lets a parent in.");
    expect(calls.at(-1)).toBe(`failure ${X}`);
  });

  it.each([
    [
      "a commit that is no longer the head",
      { head: Y, base: "main", state: "open" },
      "notes",
      "Review that commit",
    ],
    [
      "a pull request into another branch",
      { head: X, base: "feat/a", state: "open" },
      "notes",
      "Point it at main",
    ],
    ["a closed pull request", { head: X, base: "main", state: "closed" }, "notes", "#7 is closed"],
    ["empty notes", { head: X, base: "main", state: "open" }, " \n", "notes are empty"],
  ])("refuses %s and writes nothing", (_, pullRequest, notes, message) => {
    const { repo, calls } = fake({ pullRequest: () => pullRequest });
    expect(() => record(repo, 7, X, "PASS", notes)).toThrow(message);
    expect(calls).toEqual([]);
  });
});
