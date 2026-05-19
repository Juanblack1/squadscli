import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { runSoftwareFactoryCommand } from "./run.js";

const tempDirs: string[] = [];

async function makeTempWorkspace() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sf-run-"));
  tempDirs.push(root);
  return root;
}

async function exists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

describe("runSoftwareFactoryCommand", () => {
  it("keeps dry-run as an in-memory preview by default", async () => {
    const workspaceDir = await makeTempWorkspace();

    const result = await runSoftwareFactoryCommand({
      brief: "Criar fluxo de onboarding",
      workspaceDir,
      mode: "full-run",
      provider: "opencode",
      dryRun: true,
    });

    expect(result.promptText).toContain("Criar fluxo de onboarding");
    expect(result.runDir).toBeNull();
    expect(result.promptPath).toBeNull();
    expect(await exists(path.join(workspaceDir, ".software-factory"))).toBe(false);
  });

  it("persists dry-run artifacts only when explicitly requested", async () => {
    const workspaceDir = await makeTempWorkspace();

    const result = await runSoftwareFactoryCommand({
      name: "preview-flow",
      brief: "Criar fluxo de onboarding",
      workspaceDir,
      mode: "full-run",
      provider: "opencode",
      dryRun: true,
      persistDryRun: true,
    });

    expect(result.runDir).toContain(path.join(".software-factory", "runs"));
    expect(result.promptPath).toContain("prompt.md");
    expect(await exists(result.promptPath)).toBe(true);
    expect(await exists(path.join(workspaceDir, ".software-factory", "workflows", "preview-flow", "state.json"))).toBe(true);
  });
});
