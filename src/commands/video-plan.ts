import fs from "node:fs/promises";
import path from "node:path";

import { loadEnvironment, resolveSoftwareFactoryStateDir } from "../config.js";
import { ensureDir, writeText } from "../fs-utils.js";
import { resolveModelForProvider } from "../model-utils.js";
import { createProvider } from "../provider-factory.js";
import type { EffortLevel, ProviderName, RunRequest } from "../types.js";
import {
  buildUniversalImportGuide,
  buildVideoPlanningPrompt,
  ensureVideoWorkflowPaths,
  getVideoWorkflowPaths,
  isYouTubeUrl,
  makeVideoRunId,
  prepareVideoSource,
  type VideoEditorTarget,
  writeVideoArtifacts,
} from "../video-utils.js";

export async function runVideoPlanCommand(options: {
  workspaceDir: string;
  workflowName: string;
  inputPath: string;
  goal: string;
  editor: VideoEditorTarget;
  provider: ProviderName;
  effort: EffortLevel;
  model?: string;
  dryRun: boolean;
}) {
  await loadEnvironment(options.workspaceDir);

  const absoluteInput = isYouTubeUrl(options.inputPath)
    ? options.inputPath
    : path.isAbsolute(options.inputPath)
    ? options.inputPath
    : path.join(options.workspaceDir, options.inputPath);
  const stateDir = await resolveSoftwareFactoryStateDir(options.workspaceDir);
  const workflowDir = path.join(stateDir, "workflows", options.workflowName);
  const preparedSource = await prepareVideoSource({
    workflowDir,
    input: absoluteInput,
  });
  const metadata = preparedSource.metadata;
  const videoPaths = getVideoWorkflowPaths(workflowDir, options.editor);
  const model = resolveModelForProvider(options.provider, options.model);
  const runId = makeVideoRunId();
  const runDir = path.join(stateDir, "runs", runId);
  const currentDir = path.join(stateDir, "runs", "current");
  const promptText = buildVideoPlanningPrompt({
    goal: options.goal,
    editor: options.editor,
    metadata,
    source: preparedSource.source,
  });
  const promptBundle = {
    system:
      "You are the Software Factory video planning specialist. Build an edit plan that can be executed in any modern video editor and materialized with ffmpeg when possible.",
    user: promptText,
  };
  const promptMarkdown = `# System\n\n${promptBundle.system}\n\n# User\n\n${promptBundle.user}\n`;

  await ensureVideoWorkflowPaths(videoPaths);
  await ensureDir(runDir);
  await ensureDir(currentDir);
  await writeText(path.join(runDir, "prompt.md"), promptMarkdown);
  await writeText(path.join(currentDir, "prompt.md"), promptMarkdown);

  if (options.dryRun) {
    return {
      runId,
      workflowName: options.workflowName,
      editor: options.editor,
      provider: options.provider,
      model: model || null,
      metadata,
      source: preparedSource.source,
      prompt: promptText,
      importGuide: buildUniversalImportGuide({ editor: options.editor, metadata }),
      paths: videoPaths,
    };
  }

  const provider = createProvider(options.provider);
  const result = await provider.invoke(
    promptBundle,
    {
      name: options.workflowName,
      brief: options.goal,
      mode: "full-run",
      stage: "full-run",
      effort: options.effort,
      model,
      workspaceDir: options.workspaceDir,
      stateDir,
      provider: options.provider,
      dryRun: false,
    } satisfies RunRequest,
  );

  await writeText(path.join(runDir, "response.md"), `${result.text.trim()}\n`);
  await writeText(path.join(currentDir, "response.md"), `${result.text.trim()}\n`);
  await fs.writeFile(path.join(runDir, "response.json"), JSON.stringify(result.raw ?? null, null, 2), "utf8");

  await writeVideoArtifacts({
    paths: videoPaths,
    editor: options.editor,
    metadata,
    planText: result.text,
    workflowName: options.workflowName,
  });

  return {
    runId,
    workflowName: options.workflowName,
    editor: options.editor,
    provider: options.provider,
    model: model || null,
    metadataPath: videoPaths.metadataPath,
    planPath: videoPaths.planPath,
    importGuidePath: videoPaths.importGuidePath,
    ffmpegTemplatePath: videoPaths.ffmpegTemplatePath,
    assetChecklistPath: videoPaths.assetChecklistPath,
  };
}
