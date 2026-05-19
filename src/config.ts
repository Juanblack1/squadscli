import path from "node:path";
import { config as loadDotEnv } from "dotenv";
import { z } from "zod";

import { DEFAULT_CONFIG } from "./default-config.js";
import { fileExists } from "./fs-utils.js";
import type { ProviderName, SoftwareFactoryConfig } from "./types.js";

export const PRIMARY_CONFIG_FILE = "squadscli.config.json";
export const LEGACY_CONFIG_FILE = "software-factory.config.json";
export const LEGACY_OUTPUT_DIR = ".software-factory";

const configSchema = z.object({
  version: z.string(),
  name: z.string(),
  outputDir: z.string(),
  defaultProvider: z.enum(["openai", "openai-compatible", "opencode", "codex", "claude", "gemini"]),
  defaultEffort: z.enum(["lite", "balanced", "deep"]),
  promptPolicy: z.object({
    askWhenBlocked: z.boolean(),
    improvePrompts: z.boolean(),
    requirePencilBeforeFrontend: z.boolean(),
    useGeminiForImages: z.boolean(),
  }),
});

export async function loadEnvironment(workspaceDir: string) {
  loadDotEnv({ quiet: true });
  loadDotEnv({ path: path.join(workspaceDir, ".env"), override: false, quiet: true });
}

export function getSoftwareFactoryConfigCandidates(workspaceDir: string) {
  return [
    path.join(workspaceDir, DEFAULT_CONFIG.outputDir, PRIMARY_CONFIG_FILE),
    path.join(workspaceDir, LEGACY_OUTPUT_DIR, LEGACY_CONFIG_FILE),
    path.join(workspaceDir, DEFAULT_CONFIG.outputDir, LEGACY_CONFIG_FILE),
    path.join(workspaceDir, LEGACY_OUTPUT_DIR, PRIMARY_CONFIG_FILE),
  ];
}

function mergeSoftwareFactoryConfig(raw: Partial<SoftwareFactoryConfig>): SoftwareFactoryConfig {
  return configSchema.parse({
    ...DEFAULT_CONFIG,
    ...raw,
    promptPolicy: {
      ...DEFAULT_CONFIG.promptPolicy,
      ...(raw.promptPolicy || {}),
    },
  });
}

export async function resolveSoftwareFactoryConfig(workspaceDir: string): Promise<{
  config: SoftwareFactoryConfig;
  configPath: string;
  hasConfig: boolean;
  stateDir: string;
}> {
  const candidates = getSoftwareFactoryConfigCandidates(workspaceDir);
  const configPath = await (async () => {
    for (const candidate of candidates) {
      if (await fileExists(candidate)) {
        return candidate;
      }
    }

    return candidates[0];
  })();

  if (!(await fileExists(configPath))) {
    return {
      config: DEFAULT_CONFIG,
      configPath,
      hasConfig: false,
      stateDir: path.join(workspaceDir, DEFAULT_CONFIG.outputDir),
    };
  }

  const raw = JSON.parse(await import("node:fs/promises").then((fs) => fs.readFile(configPath, "utf8")));
  const config = mergeSoftwareFactoryConfig(raw);

  return {
    config,
    configPath,
    hasConfig: true,
    stateDir: path.join(workspaceDir, config.outputDir),
  };
}

export async function loadSoftwareFactoryConfig(workspaceDir: string): Promise<SoftwareFactoryConfig> {
  return (await resolveSoftwareFactoryConfig(workspaceDir)).config;
}

export async function resolveSoftwareFactoryStateDir(workspaceDir: string) {
  return (await resolveSoftwareFactoryConfig(workspaceDir)).stateDir;
}

export function resolveProvider(preferred?: string, fallback?: ProviderName): ProviderName {
  const candidate = preferred ?? process.env.SF_PROVIDER ?? fallback ?? DEFAULT_CONFIG.defaultProvider;

  if (candidate === "opencode") {
    return "opencode";
  }

  if (candidate === "openai-compatible") {
    return "openai-compatible";
  }

  if (candidate === "codex") {
    return "codex";
  }

  if (candidate === "claude") {
    return "claude";
  }

  if (candidate === "gemini") {
    return "gemini";
  }

  return "openai";
}

export function resolveEffort(preferred?: string, fallback?: SoftwareFactoryConfig["defaultEffort"]) {
  const candidate = preferred ?? process.env.SF_EFFORT ?? fallback ?? DEFAULT_CONFIG.defaultEffort;

  if (candidate === "lite" || candidate === "deep") {
    return candidate;
  }

  return "balanced";
}
