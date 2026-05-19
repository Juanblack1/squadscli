import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { runPublishCommand } from "./publish.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

describe("runPublishCommand", () => {
  it("defaults to a non-destructive publish preview", async () => {
    const projectDir = await fs.mkdtemp(path.join(os.tmpdir(), "sf-publish-"));
    tempDirs.push(projectDir);

    const result = await runPublishCommand({
      projectDir,
      owner: "example-owner",
      repo: "example-repo",
      description: "Preview only",
    });

    expect(result.dryRun).toBe(true);
    expect(result.plannedActions).toContain("git init");
    await expect(fs.access(path.join(projectDir, ".git"))).rejects.toThrow();
  });
});
