import { precompile } from "@ark/aot/unplugin";
import type { Plugin } from "vite";

/**
 * The contract describes every endpoint, but the browser reads only the few checks its forms use.
 * A bundler keeps a definition nothing imports when its value comes from a call, in case the call
 * does something. The contract's only define data, so each is marked as safe to leave out.
 */
const dropUnusedContract: Plugin = {
  name: "drop-unused-contract",
  apply: "build",
  enforce: "post",
  transform: {
    filter: { id: /\/packages\/contract\/src\/(?!arktype\.config)/ },
    handler(code) {
      const edits = this.parse(code).body.flatMap((node) => {
        const declared = node.type === "ExportNamedDeclaration" ? node.declaration : node;
        if (declared?.type !== "VariableDeclaration") return [];
        return declared.declarations.flatMap(({ init }) =>
          init && ["CallExpression", "ObjectExpression"].includes(init.type) ? [init] : [],
        );
      });
      let out = code;
      for (const { start, end } of edits.toReversed()) {
        const value = `/* @__PURE__ */ (() => (${out.slice(start, end)}))()`;
        out = out.slice(0, start) + value + out.slice(end);
      }
      return { code: out, map: null };
    },
  },
};

/**
 * Writes each ArkType check as plain code, so ArkType itself isn't downloaded. Only in a build: it
 * takes a while, and the checks answer the same without it.
 */
export const writeChecks = () =>
  [precompile.vite()].flat().map((plugin): Plugin => ({ ...plugin, apply: "build" }));

/** The browser's checks, without the ones it never reads. */
export const buildChecks: Plugin[] = [...writeChecks(), dropUnusedContract];
