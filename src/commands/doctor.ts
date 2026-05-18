import { loadEnvironment, resolveProvider, resolveSoftwareFactoryConfig } from "../config.js";
import { resolveModelForProvider } from "../model-utils.js";
import { PROVIDER_COMMAND_TEMPLATES, PROVIDER_REGISTRY } from "../provider-registry.js";
import { buildFallbackOrder, detectBinary } from "../provider-utils.js";

export async function runDoctorCommand(workspaceDir: string, preferredProvider?: string) {
  await loadEnvironment(workspaceDir);

  const { config, configPath, hasConfig, stateDir } = await resolveSoftwareFactoryConfig(workspaceDir);
  const provider = resolveProvider(preferredProvider, config.defaultProvider);
  const profile = PROVIDER_REGISTRY[provider];
  const commandTemplateKey = `${provider.toUpperCase().replaceAll("-", "_")}_COMMAND_TEMPLATE`;
  const commandTemplate = profile.kind === "cli" ? process.env[commandTemplateKey] || PROVIDER_COMMAND_TEMPLATES[provider] || null : null;
  const commandBinary = detectBinary(commandTemplate);
  const fallbackProviders = buildFallbackOrder(provider);
  const fallbackStatus = fallbackProviders.map((name) => {
    const template = process.env[`${name.toUpperCase().replaceAll("-", "_")}_COMMAND_TEMPLATE`] || PROVIDER_COMMAND_TEMPLATES[name] || null;

    return {
      provider: name,
      template,
      binary: detectBinary(template),
    };
  });

  const checks = {
    workspaceDir,
    stateDir,
    provider,
    providerKind: profile.kind,
    configPath,
    hasConfig,
    hasOpenAiKey: Boolean(process.env.OPENAI_API_KEY),
    hasOpenAiCompatibleKey: Boolean(process.env.OPENAI_COMPATIBLE_API_KEY),
    hasOpenAiCompatibleBaseUrl: Boolean(process.env.OPENAI_COMPATIBLE_BASE_URL),
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    commandTemplate,
    commandBinary,
    activeModel: resolveModelForProvider(provider),
    requiredEnvKeys: profile.envKeys,
    providerReady:
      profile.kind === "api"
        ? provider === "openai"
          ? Boolean(process.env.OPENAI_API_KEY)
          : provider === "openai-compatible"
            ? Boolean(process.env.OPENAI_COMPATIBLE_API_KEY && process.env.OPENAI_COMPATIBLE_BASE_URL)
            : Boolean(process.env.GEMINI_API_KEY)
        : Boolean(commandBinary?.available),
    fallbackProviders: fallbackStatus,
    designRule: config.promptPolicy.requirePencilBeforeFrontend,
    imageRule: config.promptPolicy.useGeminiForImages,
  };

  return checks;
}
