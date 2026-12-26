// The GitHub adapter for `pnpm ticket`: every call goes through the gh CLI, and its JSON is parsed here.
import "../../packages/contract/src/arktype.config.ts";
import { execFileSync } from "node:child_process";
import { type } from "arktype";
import { CLAIMED_LABEL, type GitHub } from "./ticket.ts";

type Schema<T> = { assert: (data: unknown) => T };

// execFileSync passes arguments without a shell, so bodies need no quoting on Windows.
const gh = (...args: string[]) =>
  execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const json = <T>(schema: Schema<T>, ...args: string[]): T => schema.assert(JSON.parse(gh(...args)));
// `--paginate --jq '.[]'` prints one JSON value per line across all pages.
const lines = <T>(schema: Schema<T>, path: string): T[] =>
  gh("api", "--paginate", path, "--jq", ".[] | tojson")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => schema.assert(JSON.parse(line)));

const RestComment = type({ id: "number", body: "string | null", created_at: "string" }).pipe(
  (c) => ({ id: c.id, body: c.body ?? "", createdAt: c.created_at }),
);
const RestIssue = type({
  number: "number",
  title: "string",
  state: "string",
  assignees: "unknown[]",
  labels: type({ name: "string" }).array(),
  "pull_request?": "unknown",
  "issue_dependencies_summary?": type({ blocked_by: "number" }).or("undefined"),
});

export const github: GitHub = {
  comments: (issue) =>
    lines(RestComment, `repos/{owner}/{repo}/issues/${issue}/comments?per_page=100`),
  addComment: (issue, body) =>
    json(RestComment, "api", `repos/{owner}/{repo}/issues/${issue}/comments`, "-f", `body=${body}`),
  deleteComment: (id) => {
    gh("api", "-X", "DELETE", `repos/{owner}/{repo}/issues/comments/${id}`);
  },
  setClaimed: (issue, claimed) => {
    if (claimed) {
      gh(
        "label",
        "create",
        CLAIMED_LABEL,
        "--force",
        "--color",
        "5319E7",
        "--description",
        "Leased by a pnpm ticket claim",
      );
      gh("issue", "edit", String(issue), "--add-label", CLAIMED_LABEL, "--add-assignee", "@me");
    } else {
      gh(
        "issue",
        "edit",
        String(issue),
        "--remove-label",
        CLAIMED_LABEL,
        "--remove-assignee",
        "@me",
      );
    }
  },
  issues: (label, map) =>
    lines(
      RestIssue,
      map === undefined
        ? `repos/{owner}/{repo}/issues?state=open&per_page=100&labels=${encodeURIComponent(label)}`
        : `repos/{owner}/{repo}/issues/${map}/sub_issues?per_page=100`,
    )
      .filter(
        (i) =>
          i.pull_request === undefined &&
          i.state === "open" &&
          i.labels.some((l) => l.name === label),
      )
      .map((i) => ({
        number: i.number,
        title: i.title,
        assignees: i.assignees.length,
        openBlockers: i.issue_dependencies_summary?.blocked_by ?? 0,
      })),
  openPullRequests: () =>
    json(
      type({
        number: "number",
        url: "string",
        title: "string",
        body: "string",
        files: type({ path: "string" }).array(),
      }).array(),
      "pr",
      "list",
      "--state",
      "open",
      "--limit",
      "100",
      "--json",
      "number,url,title,body,files",
    ).map((pr) => ({ ...pr, files: pr.files.map((f) => f.path) })),
};
