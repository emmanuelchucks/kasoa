import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { checkDocReferences, checkRepoDocs, markdownAnchors, slugifyHeading } from "./docs.ts";

describe("docs guard", () => {
  let root = "";

  beforeAll(async () => {
    const tmp = resolve(homedir(), "tmp");
    await mkdir(tmp, { recursive: true });
    root = await mkdtemp(resolve(tmp, "kasoa-docs-"));
    await mkdir(resolve(root, "docs"), { recursive: true });
    await mkdir(resolve(root, "src"), { recursive: true });
    await writeFile(resolve(root, "src/index.ts"), "export const ok = 1;\n");
    await writeFile(resolve(root, "docs/guide.md"), "# Guide\n\nSee [README](../README.md).\n");
    await writeFile(
      resolve(root, "README.md"),
      "# Project\n\nRead [the guide](docs/guide.md#guide) and `src/index.ts`.\n",
    );
  });

  afterAll(async () => {
    await rm(root, { force: true, recursive: true });
  });

  it("slugifies headings and deduplicates repeated anchors outside code fences", () => {
    expect(slugifyHeading("The `Owner`: person and series (FTS5)")).toBe(
      "the-owner-person-and-series-fts5",
    );
    expect(slugifyHeading("[Links](x.md) and #5j")).toBe("links-and-5j");
    expect([...markdownAnchors("# A\n```\n# ignored\n```\n## A\n")]).toStrictEqual(["a", "a-1"]);
  });

  it("reports broken links, missing headings, stale backticked paths, and forbidden prefixes", () => {
    const files = new Map<string, string>([
      ["docs/server.md", "# Server\n\n## Outbox\n\n## Outbox\n"],
      ["src/outbox.ts", "// docs/server.md#outbox and docs/server.md#missing\n"],
      [
        "README.md",
        [
          "# Repo",
          "[ok](docs/server.md#outbox-1) [bad-heading](docs/server.md#nope) [missing](docs/gone.md)",
          "See `src/outbox.ts:12`, `src/missing.ts`, `dist/out.js`, and `scratch/notes.md`.",
          "```ts",
          "// `src/ignored-in-fence.ts`",
          "```",
        ].join("\n"),
      ],
    ]);

    const result = checkDocReferences(files, {
      scanCodeForDocs: true,
      ignorePaths: ["dist/**"],
      forbiddenPrefixes: ["scratch"],
    });

    expect(result.ok).toBe(false);
    expect(result.problems).toStrictEqual([
      "src/outbox.ts: docs/server.md#missing — no such heading",
      "README.md: scratch/notes.md — outside the repo",
      "README.md: docs/server.md#nope — no such heading",
      "README.md: docs/gone.md — no such file or folder",
      "README.md: src/missing.ts — no such file or folder",
    ]);
  });

  it("enforces optional doc file and line budgets", () => {
    const files = new Map<string, string>([
      ["docs/a.md", "1\n2\n3"],
      ["docs/b.md", "1\n2\n3"],
    ]);

    const result = checkDocReferences(files, {
      budget: { maxFiles: 1, maxLines: 4 },
    });

    expect(result.ok).toBe(false);
    expect(result.problems).toStrictEqual([
      "Doc budget: 2 files exceeds maxFiles (1)",
      "Doc budget: 6 lines across 2 files exceeds maxLines (4)",
    ]);
  });

  it("checks repository docs from disk", () => {
    const result = checkRepoDocs({ root });

    expect(result).toStrictEqual({
      problems: [],
      docFilesChecked: 2,
      ok: true,
    });
  });
});
