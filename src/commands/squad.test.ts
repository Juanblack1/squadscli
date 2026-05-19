import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  formatSquadDetailForTerminal,
  formatSquadListForTerminal,
  runCreateSquadCommand,
  runListSquadsCommand,
  runShowSquadCommand,
} from "./squad.js";

const tempDirs: string[] = [];

async function makeTempWorkspace() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sf-squad-"));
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

describe("squad command helpers", () => {
  it("creates a minimal loadable squad", async () => {
    const workspaceDir = await makeTempWorkspace();

    const created = await runCreateSquadCommand({
      workspaceDir,
      code: "Growth Lab",
      name: "Growth Lab",
      description: "Squad para experimentos de produto.",
      skills: ["task-planning", "code-review"],
    });

    expect(created.code).toBe("growth-lab");
    expect(await exists(path.join(workspaceDir, "squads", "growth-lab", "squad.yaml"))).toBe(true);
    expect(await exists(path.join(workspaceDir, "_opensquad", "core", "runner.pipeline.md"))).toBe(true);

    const listed = runListSquadsCommand(workspaceDir);
    expect(listed.squads.some((squad) => squad.code === "growth-lab")).toBe(true);
    expect(formatSquadListForTerminal(listed.squads)).toContain("growth-lab");

    const detail = runShowSquadCommand(workspaceDir, "growth-lab");
    expect(detail.name).toBe("Growth Lab");
    expect(detail.skills).toEqual(expect.arrayContaining(["cy-create-prd", "cy-create-techspec", "cy-create-tasks", "cy-workflow-memory", "task-planning", "code-review"]));
    expect(detail.agents[0]?.id).toBe("lead");
    expect(detail.pipelineSteps.some((step) => step.agent === "lead")).toBe(true);
    expect(detail.pipelineSteps.map((step) => step.name)).toEqual(expect.arrayContaining(["Idea Factory", "PRD", "TechSpec", "Final Verify", "Workflow Memory"]));
    expect(formatSquadDetailForTerminal(detail)).toContain("agents:");
  });

  it("does not overwrite an existing squad without force", async () => {
    const workspaceDir = await makeTempWorkspace();

    await runCreateSquadCommand({ workspaceDir, code: "ops", name: "Ops" });

    await expect(runCreateSquadCommand({ workspaceDir, code: "ops", name: "Ops 2" })).rejects.toThrow("ja existe");
  });
});
