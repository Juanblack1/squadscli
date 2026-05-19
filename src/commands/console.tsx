import fs from "node:fs/promises";
import path from "node:path";
import { stdin as input, stdout as output } from "node:process";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, render, Static, Text, useApp, useInput } from "ink";
import TextInput from "ink-text-input";

import { loadSoftwareFactoryConfig, resolveSoftwareFactoryStateDir } from "../config.js";
import {
  extractWorkspaceSquadSkills,
  listAvailableSquadSummaries,
  listRecentRuns,
  listWorkflowSummaries,
  parseSkillSelection,
} from "../console-utils.js";
import { runDoctorCommand } from "./doctor.js";
import { runModelsCommand } from "./models.js";
import { runProvidersCommand } from "./providers.js";
import { runSoftwareFactoryCommand } from "./run.js";
import {
  COMPOZY_CORE_SKILLS,
  COMPOZY_ORCHESTRATION_PHASES,
  formatCompozyOrchestrationForTerminal,
  formatSquadDetailForTerminal,
  formatSquadListForTerminal,
  runCreateSquadCommand,
  runShowSquadCommand,
} from "./squad.js";
import type { EffortLevel, ProviderName, RunMode, RunStage } from "../types.js";

type SessionState = {
  workspaceDir: string;
  squad: string;
  provider: ProviderName;
  model?: string;
  effort: EffortLevel;
  workflowName?: string;
  mode: RunMode;
  stage: RunStage;
  orchestrationMode: "default" | "compozy";
  focusSkills: string[];
  dryRun: boolean;
};

type PersistedSessionState = Partial<
  Pick<SessionState, "squad" | "provider" | "model" | "effort" | "workflowName" | "mode" | "stage" | "orchestrationMode" | "focusSkills" | "dryRun">
>;

type SlashCommand = {
  name: string;
  argText: string;
};

type MessageKind = "system" | "user" | "result" | "error";
type SidePanel = "squads" | "providers" | "workflows" | "runs" | "skills";
type ConsoleTrack = "build" | "plan" | "review" | "autonomy";
type OverlayMode = "none" | "commands" | "session" | "run" | "message" | "picker";
type PickerKind = "squad" | "provider" | "model" | "stage" | "mode" | "effort";
type ProviderRuntime = Awaited<ReturnType<typeof runProvidersCommand>>["providers"][number];
type ModelRuntime = Awaited<ReturnType<typeof runModelsCommand>>["providers"][number];

type CommandSuggestion = {
  command: string;
  description: string;
};

type PickerOption = {
  value: string;
  label: string;
  description?: string;
  meta?: string;
  active?: boolean;
};

type PickerState = {
  kind: PickerKind;
  title: string;
  subtitle?: string;
  options: PickerOption[];
  cursor: number;
  query: string;
  emptyText: string;
};

type ConsoleMessage = {
  id: number;
  kind: MessageKind;
  title: string;
  body: string;
  createdAt: string;
};

const STAGE_PRESETS: Record<string, { mode: RunMode; stage: RunStage }> = {
  run: { mode: "full-run", stage: "full-run" },
  prd: { mode: "full-run", stage: "prd" },
  techspec: { mode: "full-run", stage: "techspec" },
  tasks: { mode: "full-run", stage: "tasks" },
  review: { mode: "review", stage: "review" },
  autonomy: { mode: "autonomy", stage: "autonomy" },
};

const EFFORT_VALUES: EffortLevel[] = ["lite", "balanced", "deep"];
const MODE_VALUES: RunMode[] = ["full-run", "review", "autonomy"];
const STAGE_VALUES: RunStage[] = ["full-run", "prd", "techspec", "tasks", "review", "autonomy"];
const PANEL_ORDER: SidePanel[] = ["squads", "providers", "workflows", "runs", "skills"];
const HELP_TEXT = [
  "/compozy mostra a orquestracao Idea -> Verify",
  "/idea | /prd | /techspec | /tasks | /execute | /review | /fix | /verify <brief>",
  "/squad list | /squad show | /squad create meu-squad Nome do Squad",
  "/squad next | /squad prev | /squad 2 | /squad software-factory",
  "/help ou /commands abre a tela de comandos",
  "/status ou /session abre a tela de sessao",
  "/dashboard ou /run abre o monitor de execucao",
  "/build | /plan | /review | /autonomy",
  "/provider list | /provider next | /provider 2 | /provider claude",
  "/model list | /model next | /model 2 | /model sonnet | /model auto",
  "/workflow onboarding | auto",
  "/stage prd | techspec | tasks | full-run | review | autonomy",
  "/skills set api-design,code-review | /skills clear",
  "/dry-run on | off",
  "/doctor | /providers | /models | /workflows | /history | /reset | /exit",
  "Providers e models tambem podem ser listados pelos comandos /providers e /models.",
  "Digite um brief direto para executar com o estado atual da sessao.",
].join("\n");

const COMMAND_SUGGESTIONS: CommandSuggestion[] = [
  { command: "/compozy", description: "mostra pipeline e skills estilo Compozy" },
  { command: "/compozy off", description: "desliga workflow automatico Compozy" },
  { command: "/idea", description: "explora ideia antes do PRD" },
  { command: "/prd", description: "gera requisitos de produto" },
  { command: "/techspec", description: "gera desenho tecnico" },
  { command: "/tasks", description: "quebra em tarefas executaveis" },
  { command: "/execute", description: "executa fluxo completo" },
  { command: "/review", description: "revisa riscos e regressao" },
  { command: "/fix", description: "corrige issues de review" },
  { command: "/verify", description: "verificacao final com evidencias" },
  { command: "/build", description: "ativa o fluxo padrao de execucao completa" },
  { command: "/plan", description: "ativa o fluxo de planejamento rapido via PRD" },
  { command: "/provider list", description: "lista providers e mostra como trocar" },
  { command: "/model list", description: "lista modelos do provider atual" },
  { command: "/squad next", description: "troca rapidamente para o proximo squad" },
  { command: "/squad show", description: "mostra o squad atual com agentes e pipeline" },
  { command: "/squad create", description: "cria um squad minimo no workspace" },
  { command: "/squad list", description: "lista os squads disponiveis com indice" },
  { command: "/provider claude", description: "troca o provider da sessao" },
  { command: "/workflow auto", description: "usa workflow automatico para a proxima execucao" },
  { command: "/history", description: "mostra runs recentes" },
  { command: "/doctor", description: "verifica o ambiente atual da sessao" },
  { command: "/help", description: "mostra a ajuda completa" },
];

const TRACK_RECIPES: Record<ConsoleTrack, string[]> = {
  build: [
    "implemente a melhoria no onboarding e rode os testes",
    "corrija o erro que ocorre ao selecionar squad pelo app desktop",
    "adicione uma nova feature e deixe pronta para PR",
  ],
  plan: [
    "planeje a refatoracao da selecao de squad para web e desktop",
    "descreva a arquitetura para suportar multiplos runtimes de squad",
    "quero um PRD curto para melhorar a UX da console",
  ],
  review: [
    "revise este fluxo como code review e aponte riscos reais",
    "avalie regressao na troca de squad e lacunas de teste",
    "faça uma review de seguranca antes do release",
  ],
  autonomy: [
    "leve esta melhoria de ponta a ponta e valide tudo no final",
    "resolva a issue inteira e retorne com build e smoke feitos",
    "faça a rodada completa de implementacao e qualidade",
  ],
};

const ORCHESTRATION_COMMANDS = [
  {
    command: "idea",
    mode: "full-run" as RunMode,
    stage: "prd" as RunStage,
    skill: "cy-idea-factory",
    promptPrefix: "Execute uma fase Idea Factory: refine a ideia, levante riscos, alternativas e perguntas bloqueantes antes do PRD.",
  },
  {
    command: "prd",
    mode: "full-run" as RunMode,
    stage: "prd" as RunStage,
    skill: "cy-create-prd",
    promptPrefix: "Execute uma fase PRD: transforme o brief em requisitos de produto, criterios de aceite e decisoes rastreaveis.",
  },
  {
    command: "techspec",
    mode: "full-run" as RunMode,
    stage: "techspec" as RunStage,
    skill: "cy-create-techspec",
    promptPrefix: "Execute uma fase TechSpec: traduza requisitos em arquitetura, contratos, dados, riscos e plano tecnico.",
  },
  {
    command: "tasks",
    mode: "full-run" as RunMode,
    stage: "tasks" as RunStage,
    skill: "cy-create-tasks",
    promptPrefix: "Execute uma fase Tasks: quebre PRD e TechSpec em tarefas independentes, verificaveis e ordenadas.",
  },
  {
    command: "execute",
    mode: "full-run" as RunMode,
    stage: "full-run" as RunStage,
    skill: "cy-execute-task",
    promptPrefix: "Execute tarefas end-to-end com memoria, validacao e status rastreavel.",
  },
  {
    command: "review",
    mode: "review" as RunMode,
    stage: "review" as RunStage,
    skill: "cy-review-round",
    promptPrefix: "Execute uma rodada de review: priorize bugs, regressao, riscos e lacunas de teste.",
  },
  {
    command: "fix",
    mode: "review" as RunMode,
    stage: "review" as RunStage,
    skill: "cy-fix-reviews",
    promptPrefix: "Execute correcao de reviews: triagem, fix de causa raiz, verificacao e atualizacao dos issues.",
  },
  {
    command: "verify",
    mode: "review" as RunMode,
    stage: "review" as RunStage,
    skill: "cy-final-verify",
    promptPrefix: "Execute verificacao final com evidencia fresca antes de declarar pronto.",
  },
];

const SOFTWARE_FACTORY_MCP_TOOL_COUNT = 9;

function getOrchestrationCommand(name: string) {
  return ORCHESTRATION_COMMANDS.find((item) => item.command === name);
}

function getCommandAction(command: SlashCommand) {
  return command.argText.trim().split(/\s+/)[0]?.toLowerCase() || "";
}

function shouldShowCommandResult(command: SlashCommand) {
  if (["help", "commands", "status", "session", "dashboard", "run", "providers", "models", "history"].includes(command.name)) {
    return false;
  }

  if (["compozy", "provider", "p", "model", "m", "workflow", "effort", "mode", "stage", "dry-run", "clear", "exit", "quit"].includes(command.name)) {
    return false;
  }

  if (getOrchestrationCommand(command.name) && !command.argText) {
    return false;
  }

  if (["build", "plan", "review", "autonomy"].includes(command.name) && !command.argText) {
    return false;
  }

  if (command.name in STAGE_PRESETS && !command.argText) {
    return false;
  }

  if (command.name === "skills") {
    const action = getCommandAction(command);
    return action !== "set" && action !== "clear";
  }

  return true;
}

function getMcpSkillNames(skills: string[]) {
  return skills.filter((skill) => skill.toLowerCase().split(/[\s,_-]+/).includes("mcp"));
}

function formatMcpSummary(skills: string[]) {
  const mcpSkills = getMcpSkillNames(skills);
  const suffix = mcpSkills.length > 0 ? ` + ${mcpSkills.length} squad` : "";
  return `software_factory:${SOFTWARE_FACTORY_MCP_TOOL_COUNT} tools${suffix}`;
}

function stageToMode(stage: RunStage): RunMode {
  if (stage === "review") return "review";
  if (stage === "autonomy") return "autonomy";
  return "full-run";
}

function modeToStage(mode: RunMode, currentStage: RunStage): RunStage {
  if (mode === "review") return "review";
  if (mode === "autonomy") return "autonomy";
  return currentStage === "review" || currentStage === "autonomy" ? "full-run" : currentStage;
}

function pickerCursorFor(options: PickerOption[]) {
  const activeIndex = options.findIndex((option) => option.active);
  return Math.max(0, activeIndex);
}

function getFilteredPickerOptions(picker: PickerState) {
  const query = picker.query.trim().toLowerCase();
  if (!query) {
    return picker.options;
  }

  return picker.options.filter((option) => {
    const haystack = [option.label, option.value, option.description || "", option.meta || ""].join(" ");
    return haystack.toLowerCase().includes(query) || fuzzyMatch(query, haystack);
  });
}

function createPickerState(
  kind: PickerKind,
  session: SessionState,
  availableSquads: ReturnType<typeof listAvailableSquadSummaries>,
  providersData: Awaited<ReturnType<typeof runProvidersCommand>> | null,
  modelsData: Awaited<ReturnType<typeof runModelsCommand>> | null,
): PickerState {
  if (kind === "squad") {
    const options = availableSquads.map((squad) => ({
      value: squad.code,
      label: `${squad.icon} ${squad.code}`,
      description: squad.name,
      meta: squad.code === session.squad ? "active" : undefined,
      active: squad.code === session.squad,
    }));
    return { kind, title: "Select squad", subtitle: session.squad, options, cursor: pickerCursorFor(options), query: "", emptyText: "Nenhum squad encontrado." };
  }

  if (kind === "provider") {
    const options = (providersData?.providers || []).map((provider) => ({
      value: provider.provider,
      label: provider.provider,
      description: provider.description,
      meta: `${provider.ready ? "ready" : "not ready"}${provider.activeModel ? ` · ${provider.activeModel}` : ""}`,
      active: provider.provider === session.provider,
    }));
    return { kind, title: "Select provider", subtitle: session.provider, options, cursor: pickerCursorFor(options), query: "", emptyText: "Providers ainda nao carregados." };
  }

  if (kind === "model") {
    const choices = modelsData ? getModelChoices(modelsData.providers, session.provider) : ["auto"];
    const effectiveModel = session.model || "auto";
    const options = choices.map((model) => ({
      value: model,
      label: model,
      description: model === "auto" ? "usa o modelo ativo do provider" : `modelo para ${session.provider}`,
      meta: model === effectiveModel ? "active" : undefined,
      active: model === effectiveModel,
    }));
    return { kind, title: "Select model", subtitle: session.provider, options, cursor: pickerCursorFor(options), query: "", emptyText: "Modelos ainda nao carregados." };
  }

  if (kind === "stage") {
    const descriptions: Record<RunStage, string> = {
      "full-run": "execucao ponta a ponta",
      prd: "planejamento e requisitos",
      techspec: "arquitetura e contratos",
      tasks: "tarefas executaveis",
      review: "revisao e riscos",
      autonomy: "fechamento autonomo",
    };
    const options = STAGE_VALUES.map((stage) => ({
      value: stage,
      label: stage,
      description: descriptions[stage],
      meta: stage === session.stage ? "active" : undefined,
      active: stage === session.stage,
    }));
    return { kind, title: "Select stage", subtitle: session.stage, options, cursor: pickerCursorFor(options), query: "", emptyText: "Nenhum stage disponivel." };
  }

  if (kind === "mode") {
    const descriptions: Record<RunMode, string> = {
      "full-run": "build, plan, spec e tasks",
      review: "review/fix/verify",
      autonomy: "rodada autonoma",
    };
    const options = MODE_VALUES.map((mode) => ({
      value: mode,
      label: mode,
      description: descriptions[mode],
      meta: mode === session.mode ? "active" : undefined,
      active: mode === session.mode,
    }));
    return { kind, title: "Select mode", subtitle: session.mode, options, cursor: pickerCursorFor(options), query: "", emptyText: "Nenhum mode disponivel." };
  }

  const effortDescriptions: Record<EffortLevel, string> = {
    lite: "rapido e economico",
    balanced: "padrao recomendado",
    deep: "mais analise e contexto",
  };
  const options = EFFORT_VALUES.map((effort) => ({
    value: effort,
    label: effort,
    description: effortDescriptions[effort],
    meta: effort === session.effort ? "active" : undefined,
    active: effort === session.effort,
  }));
  return { kind, title: "Select effort", subtitle: session.effort, options, cursor: pickerCursorFor(options), query: "", emptyText: "Nenhum effort disponivel." };
}

function formatOrchestrationCommands() {
  return ORCHESTRATION_COMMANDS.map((item) => `/${item.command} (${item.skill})`).join(" -> ");
}

function getCompozyFocusSkills(current: string[]) {
  return Array.from(new Set([...COMPOZY_CORE_SKILLS, ...current].map((skill) => skill.trim()).filter(Boolean)));
}

function decorateCompozyBrief(brief: string) {
  return [
    "Execute o workflow Compozy completo no SquadsCli: Idea -> PRD -> TechSpec -> Tasks -> Execute -> Review -> Fix -> Final Verify.",
    "Use memoria de workflow, artifacts markdown rastreaveis e handoffs claros entre fases.",
    "Se alguma fase nao for aplicavel, registre o motivo e continue para a proxima fase util.",
    "",
    "Brief:",
    brief,
  ].join("\n");
}

function completeInputFromSuggestion(inputValue: string, suggestions: CommandSuggestion[]) {
  const suggestion = suggestions[0]?.command;
  if (!suggestion) {
    return inputValue;
  }

  return suggestion.includes(" ") ? suggestion : `${suggestion} `;
}

function parseSlashCommand(line: string): SlashCommand {
  const trimmed = line.trim().slice(1);
  const [name = "", ...rest] = trimmed.split(" ");
  return { name: name.toLowerCase(), argText: rest.join(" ").trim() };
}

function getDefaultProvider(providers: Awaited<ReturnType<typeof runProvidersCommand>>) {
  const preferred = providers.providers.find((provider) => provider.provider === providers.defaultProvider && provider.ready);
  if (preferred) {
    return preferred.provider;
  }

  return providers.providers.find((provider) => provider.ready)?.provider || providers.defaultProvider;
}

function formatDate(value: string) {
  return value.replace("T", " ").replace(".000Z", "Z");
}

function formatJson(value: unknown) {
  return JSON.stringify(value, null, 2);
}

function formatClock(value: string) {
  return new Date(value).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function truncateLines(text: string, maxLines = 12) {
  const lines = text.split(/\r?\n/);
  if (lines.length <= maxLines) {
    return text;
  }

  return `${lines.slice(0, maxLines).join("\n")}\n...`;
}

function truncateText(text: string, maxLength = 92) {
  return text.length <= maxLength ? text : `${text.slice(0, Math.max(0, maxLength - 3))}...`;
}

function compactWorkspacePath(workspaceDir: string) {
  const home = process.env.USERPROFILE || process.env.HOME;
  if (home && workspaceDir.toLowerCase().startsWith(home.toLowerCase())) {
    return `~${workspaceDir.slice(home.length)}`;
  }
  return workspaceDir;
}

function splitCompactPath(value: string, maxLength: number) {
  if (value.length <= maxLength) return [value];
  const first = value.slice(0, maxLength);
  const second = value.slice(maxLength, maxLength * 2);
  return [first, second ? truncateText(second, maxLength) : undefined].filter(Boolean) as string[];
}

function formatSkillSummary(skills: string[]) {
  if (skills.length === 0) {
    return "none";
  }

  if (skills.length <= 4) {
    return skills.join(", ");
  }

  return `${skills.slice(0, 4).join(", ")} +${skills.length - 4}`;
}

function statusColor(kind: MessageKind) {
  if (kind === "error") return "red" as const;
  if (kind === "result") return "green" as const;
  if (kind === "user") return "yellow" as const;
  return "cyan" as const;
}

function cyclePanel(current: SidePanel, step: number) {
  const index = PANEL_ORDER.indexOf(current);
  return PANEL_ORDER[(index + step + PANEL_ORDER.length) % PANEL_ORDER.length];
}

function cycleSquad(current: string, step: number, availableSquads: ReturnType<typeof listAvailableSquadSummaries>) {
  if (availableSquads.length === 0) {
    return current;
  }

  const index = availableSquads.findIndex((item) => item.code === current);
  const baseIndex = index >= 0 ? index : 0;
  return availableSquads[(baseIndex + step + availableSquads.length) % availableSquads.length]?.code || current;
}

function formatSquadList(availableSquads: ReturnType<typeof listAvailableSquadSummaries>, currentSquad: string) {
  if (availableSquads.length === 0) {
    return "Nenhum squad encontrado.";
  }

  return availableSquads
    .map((item, index) => {
      const marker = item.code === currentSquad ? "*" : " ";
      return `${marker} ${index + 1}. ${item.icon} ${item.code}  ${item.name}`;
    })
    .join("\n");
}

function resolveSquadInput(inputValue: string, currentSquad: string, availableSquads: ReturnType<typeof listAvailableSquadSummaries>) {
  const normalized = inputValue.trim().toLowerCase();
  if (!normalized || normalized === "list") {
    return { action: "list" as const };
  }

  if (normalized === "next") {
    return { action: "select" as const, squad: cycleSquad(currentSquad, 1, availableSquads) };
  }

  if (normalized === "prev" || normalized === "previous") {
    return { action: "select" as const, squad: cycleSquad(currentSquad, -1, availableSquads) };
  }

  const asIndex = Number(normalized);
  if (Number.isInteger(asIndex) && asIndex >= 1 && asIndex <= availableSquads.length) {
    return { action: "select" as const, squad: availableSquads[asIndex - 1]?.code };
  }

  const exact = availableSquads.find((item) => item.code.toLowerCase() === normalized);
  if (exact) {
    return { action: "select" as const, squad: exact.code };
  }

  const byPrefix = availableSquads.filter((item) => item.code.toLowerCase().startsWith(normalized));
  if (byPrefix.length === 1) {
    return { action: "select" as const, squad: byPrefix[0].code };
  }

  return { action: "invalid" as const };
}

function stripWrappingQuotes(value: string) {
  return value.trim().replace(/^['"]|['"]$/g, "");
}

function titleFromCode(code: string) {
  return code
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function parseSquadCreateArgs(argText: string) {
  const [rawCode = "", ...nameParts] = argText.trim().split(/\s+/);
  const code = rawCode.trim();
  const name = stripWrappingQuotes(nameParts.join(" ")) || titleFromCode(code);
  return { code, name };
}

function messageGlyph(kind: MessageKind) {
  if (kind === "error") return "x";
  if (kind === "result") return "+";
  if (kind === "user") return ">";
  return "~";
}

function resolveTrack(session: SessionState): ConsoleTrack {
  if (session.mode === "review" || session.stage === "review") {
    return "review";
  }

  if (session.mode === "autonomy" || session.stage === "autonomy") {
    return "autonomy";
  }

  return session.stage === "full-run" ? "build" : "plan";
}

function applyTrack(session: SessionState, track: ConsoleTrack): SessionState {
  if (track === "build") {
    return { ...session, mode: "full-run", stage: "full-run" };
  }

  if (track === "plan") {
    return { ...session, mode: "full-run", stage: "prd" };
  }

  if (track === "review") {
    return { ...session, mode: "review", stage: "review" };
  }

  return { ...session, mode: "autonomy", stage: "autonomy" };
}

function togglePrimaryTrack(session: SessionState): SessionState {
  return applyTrack(session, resolveTrack(session) === "plan" ? "build" : "plan");
}

function getTrackTone(track: ConsoleTrack) {
  if (track === "build") return "success" as const;
  if (track === "plan") return "warning" as const;
  if (track === "review") return "default" as const;
  return "muted" as const;
}

function formatTrackLabel(track: ConsoleTrack) {
  if (track === "build") return "build";
  if (track === "plan") return "plan";
  if (track === "review") return "review";
  return "autonomy";
}

function fuzzyMatch(query: string, target: string): boolean {
  const q = query.toLowerCase().replace(/\s/g, "");
  const t = target.toLowerCase();
  let qi = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) qi++;
  }
  return qi === q.length;
}

function searchCommands(query: string, allCommands: CommandSuggestion[]): CommandSuggestion[] {
  if (!query) return allCommands.slice(0, 6);
  const q = query.replace(/^\//, "").toLowerCase();
  if (!q) return allCommands.slice(0, 6);
  const exact = allCommands.filter((c) => c.command.toLowerCase().includes(q));
  if (exact.length > 0) return exact.slice(0, 6);
  const fuzzy = allCommands.filter((c) => fuzzyMatch(q, c.command) || fuzzyMatch(q, c.description));
  if (fuzzy.length > 0) return fuzzy.slice(0, 6);
  const words = q.split("").filter(Boolean);
  const byChar = allCommands.filter((c) => words.every((w) => c.command.toLowerCase().includes(w) || c.description.toLowerCase().includes(w)));
  return byChar.slice(0, 6);
}

function getInputSuggestions(
  inputValue: string,
  session: SessionState,
  availableSquads: ReturnType<typeof listAvailableSquadSummaries>,
  providersData: Awaited<ReturnType<typeof runProvidersCommand>> | null,
  modelsData: Awaited<ReturnType<typeof runModelsCommand>> | null,
) {
  const trimmed = inputValue.trim();
  if (!trimmed.startsWith("/")) {
    return [] as CommandSuggestion[];
  }

  if (trimmed === "/" || trimmed.length === 1) {
    return COMMAND_SUGGESTIONS.slice(0, 6);
  }

  const parsed = parseSlashCommand(trimmed);
  if (parsed.name === "squad") {
    const filter = parsed.argText.toLowerCase();
    const filtered = filter ? availableSquads.filter((s) => fuzzyMatch(filter, s.code) || fuzzyMatch(filter, s.name)) : availableSquads;
    return [
      {
        command: "/squad next",
        description: `proximo squad apos ${session.squad}`,
      },
      {
        command: "/squad prev",
        description: `squad anterior a ${session.squad}`,
      },
      ...filtered.slice(0, 6).map((item, index) => ({
        command: `/squad ${index + 1}`,
        description: `${item.icon} ${item.code}${item.code === session.squad ? " · ativo" : ""}`,
      })),
    ].slice(0, 6);
  }

  if (parsed.name === "provider" || parsed.name === "p") {
    const filter = parsed.argText.toLowerCase();
    const providers = providersData?.providers || [];
    const filtered = filter ? providers.filter((p) => fuzzyMatch(filter, p.provider)) : providers;
    return [
      { command: "/provider list", description: `providers disponiveis · atual ${session.provider}` },
      { command: "/provider next", description: "troca para o proximo provider pronto" },
      ...filtered.slice(0, 4).map((item, index) => ({
        command: `/provider ${index + 1}`,
        description: `${item.provider}${item.provider === session.provider ? " · ativo" : ""}${item.ready ? " · ready" : " · not ready"}`,
      })),
    ].slice(0, 6);
  }

  if (parsed.name === "model" || parsed.name === "m") {
    const modelChoices = modelsData ? getModelChoices(modelsData.providers, session.provider) : ["auto"];
    const filter = parsed.argText.toLowerCase();
    const filtered = filter ? modelChoices.filter((m) => fuzzyMatch(filter, m)) : modelChoices;
    return [
      { command: "/model list", description: `modelos para ${session.provider}` },
      { command: "/model next", description: `proximo modelo do provider ${session.provider}` },
      ...filtered.slice(0, 4).map((item, index) => ({
        command: `/model ${index + 1}`,
        description: `${item}${item === (session.model || "auto") ? " · ativo" : ""}`,
      })),
    ].slice(0, 6);
  }

  const query = `/${parsed.name}`;
  return searchCommands(parsed.name, COMMAND_SUGGESTIONS.filter((item) => item.command.startsWith(query)));
}

function getPromptRecipes(track: ConsoleTrack, squad: string) {
  return TRACK_RECIPES[track].map((text) => `${text} [${squad}]`);
}

function getSquadQuickPicks(currentSquad: string, availableSquads: ReturnType<typeof listAvailableSquadSummaries>) {
  return availableSquads.slice(0, 5).map((item, index) => ({
    command: `/squad ${index + 1}`,
    label: `${item.icon} ${item.code}`,
    active: item.code === currentSquad,
  }));
}

function formatCurrentModel(session: SessionState, modelsData: Awaited<ReturnType<typeof runModelsCommand>> | null) {
  return session.model || modelsData?.providers.find((item) => item.provider === session.provider)?.activeModel || "auto";
}

function getModelChoices(models: ModelRuntime[], provider: ProviderName) {
  const providerBlock = models.find((item) => item.provider === provider);
  return Array.from(
    new Set(
      ["auto", providerBlock?.activeModel || "", ...(providerBlock?.suggestedModels || [])]
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  );
}

function cycleProvider(currentProvider: ProviderName, step: number, providers: ProviderRuntime[]) {
  const candidates = providers.some((item) => item.ready) ? providers.filter((item) => item.ready) : providers;
  if (candidates.length === 0) {
    return currentProvider;
  }

  const index = candidates.findIndex((item) => item.provider === currentProvider);
  const baseIndex = index >= 0 ? index : 0;
  return candidates[(baseIndex + step + candidates.length) % candidates.length]?.provider || currentProvider;
}

function cycleModel(currentModel: string | undefined, step: number, choices: string[]) {
  if (choices.length === 0) {
    return currentModel || "auto";
  }

  const effectiveCurrent = currentModel || "auto";
  const index = choices.findIndex((item) => item === effectiveCurrent);
  const baseIndex = index >= 0 ? index : 0;
  return choices[(baseIndex + step + choices.length) % choices.length] || "auto";
}

function resolveProviderInput(inputValue: string, currentProvider: ProviderName, providers: ProviderRuntime[]) {
  const normalized = inputValue.trim().toLowerCase();
  if (!normalized || normalized === "list") {
    return { action: "list" as const };
  }

  if (normalized === "next") {
    return { action: "select" as const, provider: cycleProvider(currentProvider, 1, providers) };
  }

  if (normalized === "prev" || normalized === "previous") {
    return { action: "select" as const, provider: cycleProvider(currentProvider, -1, providers) };
  }

  const asIndex = Number(normalized);
  if (Number.isInteger(asIndex) && asIndex >= 1 && asIndex <= providers.length) {
    return { action: "select" as const, provider: providers[asIndex - 1]?.provider };
  }

  const exact = providers.find((item) => item.provider.toLowerCase() === normalized);
  if (exact) {
    return { action: "select" as const, provider: exact.provider };
  }

  const byPrefix = providers.filter((item) => item.provider.toLowerCase().startsWith(normalized));
  if (byPrefix.length === 1) {
    return { action: "select" as const, provider: byPrefix[0].provider };
  }

  return { action: "invalid" as const };
}

function resolveModelInput(inputValue: string, currentModel: string | undefined, choices: string[]) {
  const normalized = inputValue.trim().toLowerCase();
  if (!normalized || normalized === "list") {
    return { action: "list" as const };
  }

  if (normalized === "next") {
    return { action: "select" as const, model: cycleModel(currentModel, 1, choices) };
  }

  if (normalized === "prev" || normalized === "previous") {
    return { action: "select" as const, model: cycleModel(currentModel, -1, choices) };
  }

  if (normalized === "default" || normalized === "reset") {
    return { action: "select" as const, model: "auto" };
  }

  const asIndex = Number(normalized);
  if (Number.isInteger(asIndex) && asIndex >= 1 && asIndex <= choices.length) {
    return { action: "select" as const, model: choices[asIndex - 1] };
  }

  const exact = choices.find((item) => item.toLowerCase() === normalized);
  if (exact) {
    return { action: "select" as const, model: exact };
  }

  const byPrefix = choices.filter((item) => item.toLowerCase().startsWith(normalized));
  if (byPrefix.length === 1) {
    return { action: "select" as const, model: byPrefix[0] };
  }

  return { action: "invalid" as const };
}

function formatProviderList(providers: ProviderRuntime[], currentProvider: ProviderName) {
  if (providers.length === 0) {
    return "Nenhum provider detectado.";
  }

  return [
    "Troca com /provider <numero|nome|next|prev>.",
    ...providers.map((provider, index) => {
      const marker = provider.provider === currentProvider ? "*" : " ";
      const status = provider.ready ? "ready" : "not ready";
      const model = provider.activeModel ? ` · ${provider.activeModel}` : "";
      return `${marker} ${index + 1}. ${provider.provider} [${status}]${model}`;
    }),
  ].join("\n");
}

function formatModelList(provider: ProviderName, choices: string[], currentModel: string | undefined) {
  if (choices.length === 0) {
    return `Nenhum modelo encontrado para ${provider}.`;
  }

  const effectiveCurrent = currentModel || "auto";
  return [
    `Provider atual: ${provider}`,
    "Troca com /model <numero|nome|next|prev>.",
    ...choices.map((model, index) => `${model === effectiveCurrent ? "*" : " "} ${index + 1}. ${model}`),
  ].join("\n");
}

async function getSessionFilePath(workspaceDir: string) {
  return path.join(await resolveSoftwareFactoryStateDir(workspaceDir), "console-session.json");
}

async function loadPersistedState(workspaceDir: string): Promise<PersistedSessionState | null> {
  try {
    const filePath = await getSessionFilePath(workspaceDir);
    return JSON.parse(await fs.readFile(filePath, "utf8")) as PersistedSessionState;
  } catch {
    return null;
  }
}

async function persistState(state: SessionState) {
  const filePath = await getSessionFilePath(state.workspaceDir);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(
    filePath,
    `${JSON.stringify(
      {
        squad: state.squad,
        provider: state.provider,
        model: state.model || null,
        effort: state.effort,
        workflowName: state.workflowName || null,
        mode: state.mode,
        stage: state.stage,
        orchestrationMode: state.orchestrationMode,
        focusSkills: state.focusSkills,
        dryRun: state.dryRun,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}

async function buildInitialState(workspaceDir: string, options?: { ignorePersisted?: boolean; preferredSquad?: string }): Promise<SessionState> {
  const providers = await runProvidersCommand(workspaceDir);
  const config = await loadSoftwareFactoryConfig(workspaceDir);
  const persisted = options?.ignorePersisted ? null : await loadPersistedState(workspaceDir);
  const availableSquads = listAvailableSquadSummaries(workspaceDir);

  if (options?.preferredSquad && !availableSquads.some((item) => item.code === options.preferredSquad)) {
    throw new Error(`Squad nao encontrado: ${options.preferredSquad}`);
  }

  const providerCandidates = new Set(providers.providers.map((provider) => provider.provider));
  const persistedProvider = persisted?.provider && providerCandidates.has(persisted.provider) ? persisted.provider : undefined;
  const preferredSquad = options?.preferredSquad && availableSquads.some((item) => item.code === options.preferredSquad)
    ? options.preferredSquad
    : undefined;
  const squad = preferredSquad || (persisted?.squad && availableSquads.some((item) => item.code === persisted.squad)
    ? persisted.squad
    : availableSquads.find((item) => item.code === "software-factory")?.code || availableSquads[0]?.code || "software-factory");
  const provider = persistedProvider || getDefaultProvider(providers);
  const mode = persisted?.mode && MODE_VALUES.includes(persisted.mode) ? persisted.mode : "full-run";
  const stage = persisted?.stage && STAGE_VALUES.includes(persisted.stage)
    ? persisted.stage
    : mode === "review"
      ? "review"
      : mode === "autonomy"
        ? "autonomy"
        : "full-run";

  return {
    workspaceDir,
    squad,
    provider,
    model: persisted?.model || undefined,
    effort: persisted?.effort && EFFORT_VALUES.includes(persisted.effort) ? persisted.effort : config.defaultEffort,
    workflowName: persisted?.workflowName || undefined,
    mode,
    stage,
    orchestrationMode: persisted?.orchestrationMode === "compozy" ? "compozy" : "default",
    focusSkills: Array.isArray(persisted?.focusSkills) ? persisted.focusSkills.filter((item) => typeof item === "string") : [],
    dryRun: Boolean(persisted?.dryRun),
  };
}

function toneColor(tone?: "default" | "success" | "warning" | "muted" | "accent") {
  if (tone === "success") return "greenBright" as const;
  if (tone === "warning") return "yellowBright" as const;
  if (tone === "muted") return "gray" as const;
  if (tone === "accent") return "magentaBright" as const;
  return "cyanBright" as const;
}

function toneBorderColor(tone?: "default" | "success" | "warning" | "muted" | "accent") {
  if (tone === "success") return "green" as const;
  if (tone === "warning") return "yellow" as const;
  if (tone === "muted") return "gray" as const;
  if (tone === "accent") return "magenta" as const;
  return "cyan" as const;
}

function makeProgressBar(completed: number, total: number, width = 24) {
  if (total <= 0) {
    return "-".repeat(width);
  }

  const filled = Math.max(0, Math.min(width, Math.round((completed / total) * width)));
  return `${"=".repeat(filled)}${".".repeat(width - filled)}`;
}

function Panel(props: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  width?: number | string;
  flexGrow?: number;
  tone?: "default" | "success" | "warning" | "muted" | "accent";
}) {
  return (
    <Box flexDirection="column" width={props.width} flexGrow={props.flexGrow} borderStyle="round" borderColor={toneBorderColor(props.tone)} paddingX={1} paddingY={0}>
      <Box justifyContent="space-between">
        <Text bold color={toneColor(props.tone)}>{props.title}</Text>
        {props.subtitle ? <Text color="gray">{props.subtitle}</Text> : null}
      </Box>
      <Box marginTop={1} flexDirection="column">
        {props.children}
      </Box>
    </Box>
  );
}

function StatusChip(props: { label: string; value: string; tone?: "default" | "success" | "warning" | "muted" | "accent" }) {
  return (
    <Text color={toneColor(props.tone)}>
      ● <Text color="gray">{props.label}</Text> <Text color="white">{props.value}</Text>
    </Text>
  );
}

function WorkspacePulse(props: {
  workspaceDir: string;
  session: SessionState;
  providersData: Awaited<ReturnType<typeof runProvidersCommand>> | null;
  workflows: Awaited<ReturnType<typeof listWorkflowSummaries>>;
  recentRuns: Awaited<ReturnType<typeof listRecentRuns>>;
  skills: string[];
}) {
  const readyProviders = props.providersData?.providers.filter((provider) => provider.ready).length || 0;
  const workflowLabel = props.session.workflowName || "auto";
  const skillLabel = props.session.focusSkills.length > 0
    ? `${props.session.focusSkills.length} focus`
    : `${props.skills.length} squad`;

  return (
    <Panel title="Workbench" subtitle={path.basename(props.workspaceDir)} tone="muted">
      <Box flexDirection="column">
        <Text color="gray">Rota visivel antes de executar. Ajuste com slash commands ou use atalhos.</Text>
        <Box marginTop={1} flexDirection="row" gap={2} flexWrap="wrap">
          <StatusChip label="squad" value={props.session.squad} tone="accent" />
          <StatusChip label="workflow" value={workflowLabel} tone="muted" />
          <StatusChip label="stage" value={props.session.stage} tone={getTrackTone(resolveTrack(props.session))} />
          <StatusChip label="skills" value={skillLabel} tone="muted" />
        </Box>
        <Text color="gray">{readyProviders} providers prontos · {props.workflows.length} workflows · {props.recentRuns.length} runs recentes</Text>
      </Box>
    </Panel>
  );
}

function QuickActionDeck(props: { track: ConsoleTrack; squad: string }) {
  const actions = [
    ["build", "/build <brief>", "implementar ponta a ponta"],
    ["plan", "/plan <brief>", "gerar PRD/rota primeiro"],
    ["review", "/review <brief>", "avaliar riscos e regressao"],
    ["autonomy", "/autonomy <brief>", "consolidar proximo ciclo"],
  ] as const;

  return (
    <Panel title="Acoes rapidas" subtitle="copie o padrao mental" tone="accent">
      <Box flexDirection="column">
        {actions.map(([track, command, description]) => (
          <Text key={track}>
            <Text color={props.track === track ? "magentaBright" : "cyan"}>{props.track === track ? "* " : "  "}{command}</Text>
            <Text color="gray">  {description}</Text>
          </Text>
        ))}
        <Box marginTop={1} flexDirection="column">
          <Text color="gray">Exemplo para {props.squad}:</Text>
          <Text color="gray">{getPromptRecipes(props.track, props.squad)[0]}</Text>
        </Box>
      </Box>
    </Panel>
  );
}

function SuggestionList(props: { suggestions: CommandSuggestion[] }) {
  if (props.suggestions.length === 0) {
    return null;
  }

  return (
    <Box marginTop={1} flexDirection="column">
      <Text color="gray">Command palette</Text>
      {props.suggestions.map((item, index) => (
        <Text key={item.command}>
          <Text color={index === 0 ? "cyanBright" : "cyan"}>{index === 0 ? "> " : "  "}{item.command}</Text>
          <Text color="gray">  {item.description}</Text>
        </Text>
      ))}
    </Box>
  );
}

function TrackTabs(props: { active: ConsoleTrack }) {
  const tracks: ConsoleTrack[] = ["build", "plan", "review", "autonomy"];

  return (
    <Box marginBottom={1} borderStyle="round" borderColor="gray" paddingX={1}>
      <Text color="gray">Tracks </Text>
      {tracks.map((track, index) => (
        <React.Fragment key={track}>
          <Text color={props.active === track ? "magentaBright" : "gray"}>{props.active === track ? `[${track}]` : track}</Text>
          {index < tracks.length - 1 ? <Text color="gray">  </Text> : null}
        </React.Fragment>
      ))}
      <Text color="gray">  Tab alterna build/plan</Text>
    </Box>
  );
}

function PromptRecipeList(props: { track: ConsoleTrack; squad: string; visible: boolean }) {
  if (!props.visible) {
    return null;
  }

  const recipes = getPromptRecipes(props.track, props.squad);
  return (
    <Box marginTop={1} flexDirection="column">
      <Text color="gray">Starter prompts</Text>
      {recipes.map((recipe) => (
        <Text key={recipe} color="gray">- {recipe}</Text>
      ))}
    </Box>
  );
}

function SquadQuickPicker(props: {
  currentSquad: string;
  squads: ReturnType<typeof listAvailableSquadSummaries>;
  visible: boolean;
}) {
  if (!props.visible || props.squads.length === 0) {
    return null;
  }

  const picks = getSquadQuickPicks(props.currentSquad, props.squads);
  return (
    <Box marginTop={1} flexDirection="column">
      <Text color="gray">Squad quick picker</Text>
      <Text color="gray">Use /squad next, /squad prev ou um indice direto.</Text>
      {picks.map((item) => (
        <Text key={item.command}>
          <Text color={item.active ? "magentaBright" : "cyan"}>{item.command}</Text>
          <Text color="gray">  {item.label}</Text>
          {item.active ? <Text color="green">  ativo</Text> : null}
        </Text>
      ))}
    </Box>
  );
}

function ProviderModelQuickPicker(props: {
  session: SessionState;
  providersData: Awaited<ReturnType<typeof runProvidersCommand>> | null;
  modelsData: Awaited<ReturnType<typeof runModelsCommand>> | null;
}) {
  const providers = props.providersData?.providers || [];
  const modelChoices = props.modelsData ? getModelChoices(props.modelsData.providers, props.session.provider) : ["auto"];
  const effectiveModel = formatCurrentModel(props.session, props.modelsData);
  const modelNotes = props.modelsData?.providers.find((item) => item.provider === props.session.provider)?.notes;

  return (
    <Box flexDirection="column">
      <Text color="gray">Troca rapida</Text>
      <Text color="gray">/provider list, /provider next, /provider 2, /provider claude</Text>
      <Text color="gray">/model list, /model next, /model 2, /model sonnet, /model auto</Text>

      <Box marginTop={1} flexDirection="column">
        <Text color="yellowBright">Providers</Text>
        {providers.length === 0 ? <Text color="gray">Carregando providers...</Text> : providers.map((provider, index) => (
          <Text key={provider.provider}>
            <Text color={provider.provider === props.session.provider ? "magentaBright" : provider.ready ? "green" : "gray"}>{provider.provider === props.session.provider ? "*" : " "}</Text>
            <Text color="gray"> {index + 1}. </Text>
            <Text>{provider.provider}</Text>
            <Text color="gray"> {provider.ready ? "ready" : "not ready"}</Text>
          </Text>
        ))}
      </Box>

      <Box marginTop={1} flexDirection="column">
        <Text color="yellowBright">Modelos de {props.session.provider}</Text>
        {modelChoices.map((model, index) => (
          <Text key={`${props.session.provider}-${model}`}>
            <Text color={model === effectiveModel ? "magentaBright" : "gray"}>{model === effectiveModel ? "*" : " "}</Text>
            <Text color="gray"> {index + 1}. </Text>
            <Text>{model}</Text>
          </Text>
        ))}
        {modelNotes ? <Text color="gray">{modelNotes}</Text> : null}
      </Box>
    </Box>
  );
}

function MessageView({ message }: { message: ConsoleMessage }) {
  return (
    <Box marginBottom={1} borderStyle="round" borderColor="gray" paddingX={1} flexDirection="column">
      <Text bold color={statusColor(message.kind)}>
        {messageGlyph(message.kind)} {message.title} <Text color="gray">{message.kind} · {formatClock(message.createdAt)}</Text>
      </Text>
      <Text color={message.kind === "user" ? "white" : "gray"}>{truncateLines(message.body, message.kind === "result" ? 16 : 10)}</Text>
    </Box>
  );
}

function latestMessageTone(kind: MessageKind) {
  if (kind === "error") return "warning" as const;
  if (kind === "result") return "success" as const;
  if (kind === "user") return "accent" as const;
  return "muted" as const;
}

function LatestMessageCard(props: { message: ConsoleMessage | null }) {
  if (!props.message) {
    return null;
  }

  return (
    <Panel title={props.message.title} subtitle={`${props.message.kind} · ${formatClock(props.message.createdAt)}`} tone={latestMessageTone(props.message.kind)}>
      <Text color={props.message.kind === "error" ? "red" : "gray"}>{truncateLines(props.message.body, 10)}</Text>
    </Panel>
  );
}

function TemporaryScreen(props: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <Box flexDirection="column" paddingX={1} paddingY={1}>
      <Box marginBottom={1}>
        <Text color="cyanBright" bold>{props.title}</Text>
        {props.subtitle ? <Text color="gray">  {props.subtitle}</Text> : null}
      </Box>
      <Box flexDirection="column">
        {props.children}
      </Box>
      <Box marginTop={1}>
        <Text color="gray">Esc volta para o prompt</Text>
      </Box>
    </Box>
  );
}

function CommandResultScreen(props: { message: ConsoleMessage | null }) {
  if (!props.message) {
    return (
      <TemporaryScreen title="SquadsCli">
        <Text color="gray">Nenhum resultado ainda.</Text>
      </TemporaryScreen>
    );
  }

  return (
    <TemporaryScreen title={props.message.title} subtitle={`${props.message.kind} · ${formatClock(props.message.createdAt)}`}>
      <Text color={props.message.kind === "error" ? "red" : "gray"}>{truncateLines(props.message.body, props.message.kind === "result" ? 18 : 24)}</Text>
    </TemporaryScreen>
  );
}

function PromptDock(props: {
  session: SessionState;
  track: ConsoleTrack;
  model: string;
  providerReady: boolean;
  mcpSummary: string;
  busy: boolean;
}) {
  const modeLabel = props.session.orchestrationMode === "compozy" ? "compozy" : formatTrackLabel(props.track);

  return (
    <Box flexDirection="column">
      <Text>
        <Text color="cyanBright" bold>squadscli</Text>
        <Text color="gray">  </Text>
        <Text color={props.busy ? "yellowBright" : "greenBright"}>{props.busy ? "running" : "prompt"}</Text>
        <Text color="gray">  </Text>
        <Text color="white">{props.session.squad}</Text>
        <Text color="gray"> / </Text>
        <Text color={props.providerReady ? "white" : "yellowBright"}>{props.session.provider}</Text>
        <Text color="gray"> / </Text>
        <Text color="white">{props.model}</Text>
      </Text>
      <Text>
        <Text color="gray">agent </Text><Text color={modeLabel === "compozy" ? "magentaBright" : "white"}>{modeLabel}</Text>
        <Text color="gray">  stage </Text><Text color="white">{props.session.stage}</Text>
        <Text color="gray">  run </Text><Text color={props.session.dryRun ? "yellowBright" : "greenBright"}>{props.session.dryRun ? "dry-run" : "live"}</Text>
        <Text color="gray">  mcp </Text><Text color="cyanBright">{props.mcpSummary}</Text>
      </Text>
    </Box>
  );
}

function ModalFrame(props: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <Box flexDirection="column" width={84} borderStyle="round" borderColor="magenta" paddingX={1} paddingY={0}>
      <Box justifyContent="space-between">
        <Text color="magentaBright" bold>{props.title}</Text>
        {props.subtitle ? <Text color="gray">{truncateText(props.subtitle, 48)}</Text> : null}
      </Box>
      <Box marginTop={1} flexDirection="column">
        {props.children}
      </Box>
      <Box marginTop={1}>
        <Text color="gray">Esc fecha · Enter confirma · digite para filtrar</Text>
      </Box>
    </Box>
  );
}

function ModalScreen(props: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  session: SessionState;
  track: ConsoleTrack;
  model: string;
  providerReady: boolean;
  mcpSummary: string;
  busy: boolean;
}) {
  return (
    <Box flexDirection="column" paddingX={1} paddingY={1}>
      <PromptDock
        session={props.session}
        track={props.track}
        model={props.model}
        providerReady={props.providerReady}
        mcpSummary={props.mcpSummary}
        busy={props.busy}
      />
      <Box marginTop={1}>
        <ModalFrame title={props.title} subtitle={props.subtitle}>{props.children}</ModalFrame>
      </Box>
    </Box>
  );
}

function PickerOverlay(props: { picker: PickerState }) {
  const filteredOptions = getFilteredPickerOptions(props.picker);
  const cursor = Math.min(props.picker.cursor, Math.max(0, filteredOptions.length - 1));

  if (props.picker.options.length === 0) {
    return <Text color="gray">{props.picker.emptyText}</Text>;
  }

  if (filteredOptions.length === 0) {
    return (
      <Box flexDirection="column">
        <Text color="gray">filter </Text>
        <Text color="white">{props.picker.query || "type to filter"}</Text>
        <Box marginTop={1}>
          <Text color="yellowBright">Nenhum item encontrado.</Text>
        </Box>
      </Box>
    );
  }

  const maxVisible = 10;
  const maxStart = Math.max(0, filteredOptions.length - maxVisible);
  const start = Math.min(Math.max(0, cursor - 4), maxStart);
  const visible = filteredOptions.slice(start, start + maxVisible);

  return (
    <Box flexDirection="column">
      <Box marginBottom={1}>
        <Text color="gray">filter </Text>
        <Text color="white">{props.picker.query || "type to filter"}</Text>
        <Text color="gray">  {filteredOptions.length}/{props.picker.options.length}</Text>
      </Box>
      {start > 0 ? <Text color="gray">... {start} above</Text> : null}
      {visible.map((option, index) => {
        const realIndex = start + index;
        const focused = realIndex === cursor;
        const marker = focused ? ">" : option.active ? "*" : " ";
        const rowTone = focused ? "cyanBright" : option.active ? "magentaBright" : "white";
        return (
          <Text key={`${props.picker.kind}-${option.value}`}>
            <Text color={focused ? "cyanBright" : option.active ? "magentaBright" : "gray"}>{marker}</Text>
            <Text color="gray"> {String(realIndex + 1).padStart(2, "0")} </Text>
            <Text color={rowTone} bold={focused}>{truncateText(option.label, 28)}</Text>
            {option.meta ? <Text color={option.meta.includes("not ready") ? "yellowBright" : "green"}>  {option.meta}</Text> : null}
            {option.description ? <Text color="gray">  {truncateText(option.description, 34)}</Text> : null}
          </Text>
        );
      })}
      {start + maxVisible < filteredOptions.length ? <Text color="gray">... {filteredOptions.length - start - maxVisible} below</Text> : null}
      <Box marginTop={1}>
        <Text color="gray">Up/Down move · Enter select · Backspace edit filter · Esc cancel</Text>
      </Box>
    </Box>
  );
}

function MinimalPromptView(props: {
  session: SessionState;
  inputValue: string;
  onInputChange: (value: string) => void;
  onSubmit: () => void;
  completionHint?: string;
  messages: ConsoleMessage[];
  busy: boolean;
  track: ConsoleTrack;
  model: string;
  providerReady: boolean;
  mcpSummary: string;
}) {
  const modeLabel = props.session.orchestrationMode === "compozy" ? "compozy" : formatTrackLabel(props.track);
  const hasMessages = props.messages.length > 0;
  const inputPlaceholder = hasMessages ? "Continue a tarefa ou use / para comandos" : "Ask anything... \"What should this squad do next?\"";
  const workspaceRows = splitCompactPath(compactWorkspacePath(props.session.workspaceDir), 70);

  return (
    <Box flexDirection="column" paddingX={2} paddingY={1}>
      {hasMessages ? <ConversationView messages={props.messages} session={props.session} /> : (
        <Box flexDirection="column" alignItems="center" marginTop={3} marginBottom={2}>
          <Text color="gray">  ____                        _      ____ _     ___ </Text>
          <Text color="gray"> / ___|  __ _ _   _  __ _  __| |___ / ___| |   |_ _|</Text>
          <Text color="white"> \___ \ / _` | | | |/ _` |/ _` / __| |   | |    | | </Text>
          <Text color="white">  ___) | (_| | |_| | (_| | (_| \__ \ |___| |___ | | </Text>
          <Text color="gray"> |____/ \__, |\__,_|\__,_|\__,_|___/\____|_____|___|</Text>
          <Text color="gray">        |___/                                      </Text>
        </Box>
      )}

      <Box flexDirection="column" alignItems="center">
        <Box width={76} flexDirection="column">
          <Box>
            <Text color={props.busy ? "yellowBright" : "cyanBright"}>┃</Text>
            <Text>  </Text>
            <Text color={props.busy ? "yellowBright" : "white"}>{props.busy ? "... " : ""}</Text>
            <TextInput value={props.inputValue} onChange={props.onInputChange} onSubmit={() => { props.onSubmit(); }} placeholder={inputPlaceholder} />
          </Box>
          <Box marginTop={1} justifyContent="space-between">
            <Box>
              <Text color={props.busy ? "yellowBright" : "cyanBright"}>┃</Text>
              <Text>  </Text>
              <Text color={props.track === "build" ? "magentaBright" : "gray"}>{formatTrackLabel(props.track)}</Text>
              <Text color="gray">  </Text>
              <Text color={props.providerReady ? "white" : "yellowBright"}>{props.model}</Text>
              <Text color="gray">  </Text>
              <Text color="gray">{props.session.provider}</Text>
            </Box>
            <Text>
              <Text color="gray">{props.session.squad}</Text>
              <Text color="gray"> | </Text>
              <Text color={props.session.dryRun ? "yellowBright" : "greenBright"}>{props.session.dryRun ? "dry-run" : "live"}</Text>
              <Text color="gray"> | </Text>
              <Text color={modeLabel === "compozy" ? "magentaBright" : "gray"}>{modeLabel}</Text>
            </Text>
          </Box>
          <Text>
            <Text color={props.busy ? "yellowBright" : "cyanBright"}>╹</Text>
            <Text color="gray">──────────────────────────────────────────────────────────────────────────</Text>
          </Text>
        </Box>
        <Box width={76} justifyContent="flex-end" marginTop={1}>
          <Text color="gray">tab agents</Text>
          <Text color="gray">  ctrl+p commands</Text>
        </Box>
        {props.completionHint ? <Box width={76}><Text color="gray">Tab completa <Text color="cyan">{props.completionHint}</Text></Text></Box> : null}
        <Box width={76} flexDirection="column" marginTop={4}>
          {workspaceRows.map((row) => <Text key={row} color="gray">{row}</Text>)}
          <Text color="gray">squadscli</Text>
        </Box>
      </Box>
    </Box>
  );
}

function EmptyConversation(props: { session: SessionState }) {
  return (
    <Box flexDirection="column" marginTop={1} marginBottom={1}>
      <Text color="gray">Digite no prompt abaixo. A rota atual fica na barra de contexto.</Text>
      <Text color="gray">Pipeline: <Text color="cyan">/idea</Text> <Text color="gray">-&gt;</Text> <Text color="cyan">/prd</Text> <Text color="gray">-&gt;</Text> <Text color="cyan">/techspec</Text> <Text color="gray">-&gt;</Text> <Text color="cyan">/tasks</Text> <Text color="gray">-&gt;</Text> <Text color="cyan">/execute</Text> <Text color="gray">-&gt;</Text> <Text color="cyan">/review</Text> <Text color="gray">-&gt;</Text> <Text color="cyan">/fix</Text> <Text color="gray">-&gt;</Text> <Text color="cyan">/verify</Text></Text>
      <Text color="gray">Comandos uteis: <Text color="cyan">/compozy</Text> <Text color="cyan">/squad show</Text> <Text color="cyan">/provider list</Text> <Text color="cyan">/model list</Text></Text>
      <Text color="gray">Sessao: <Text color="white">{props.session.squad}</Text> · <Text color="white">{props.session.provider}</Text> · <Text color="white">{props.session.model || "auto"}</Text></Text>
    </Box>
  );
}

function ChatMessageView(props: { message: ConsoleMessage }) {
  const marker = props.message.kind === "user"
    ? ">"
    : props.message.kind === "result"
      ? "✓"
      : props.message.kind === "error"
        ? "!"
        : "•";
  const color = props.message.kind === "user"
    ? "cyanBright"
    : props.message.kind === "result"
      ? "greenBright"
      : props.message.kind === "error"
        ? "redBright"
        : "gray";

  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text color={color}>
        {marker} <Text bold>{props.message.title}</Text> <Text color="gray">{formatClock(props.message.createdAt)}</Text>
      </Text>
      <Text color={props.message.kind === "error" ? "red" : "gray"}>{truncateLines(props.message.body, props.message.kind === "result" ? 8 : 5)}</Text>
    </Box>
  );
}

function ConversationView(props: { messages: ConsoleMessage[]; session: SessionState }) {
  const visible = props.messages.slice(-7);

  if (visible.length === 0) {
    return <EmptyConversation session={props.session} />;
  }

  return (
    <Box flexDirection="column" marginTop={1} marginBottom={1}>
      {visible.map((message) => <ChatMessageView key={message.id} message={message} />)}
    </Box>
  );
}

function ContextBar(props: {
  session: SessionState;
  track: ConsoleTrack;
  model: string;
  providerReady: boolean;
  busy: boolean;
}) {
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text>
        <Text color={props.busy ? "yellowBright" : "greenBright"}>{props.busy ? "running" : "ready"}</Text>
        <Text color="gray">  squad </Text><Text color="white">{props.session.squad}</Text>
        <Text color="gray">  provider </Text><Text color={props.providerReady ? "white" : "yellowBright"}>{props.session.provider}</Text>
        <Text color="gray">  model </Text><Text color="white">{props.model}</Text>
      </Text>
      <Text>
        <Text color="gray">stage </Text><Text color="white">{props.session.stage}</Text>
        <Text color="gray">  track </Text><Text color="white">{formatTrackLabel(props.track)}</Text>
        <Text color="gray">  mode </Text><Text color={props.session.dryRun ? "yellowBright" : "greenBright"}>{props.session.dryRun ? "dry-run" : "live"}</Text>
        <Text color="gray">  workflow </Text><Text color="white">{props.session.workflowName || "auto"}</Text>
      </Text>
    </Box>
  );
}

function stepStatusGlyph(status: "planned" | "completed" | "failed") {
  if (status === "completed") return "✓";
  if (status === "failed") return "x";
  return "·";
}

function stepStatusColor(status: "planned" | "completed" | "failed") {
  if (status === "completed") return "green" as const;
  if (status === "failed") return "red" as const;
  return "gray" as const;
}

function findPrimaryExecution(
  workflows: Awaited<ReturnType<typeof listWorkflowSummaries>>,
  recentRuns: Awaited<ReturnType<typeof listRecentRuns>>,
) {
  const runningWorkflow = workflows.find((workflow) => workflow.execution?.status === "running")?.execution;
  if (runningWorkflow) {
    return runningWorkflow;
  }

  return recentRuns.find((run) => Boolean(run.execution))?.execution || null;
}

function RunMonitorView(props: { execution: Awaited<ReturnType<typeof listRecentRuns>>[number]["execution"] | null; busy: boolean }) {
  if (!props.execution) {
    return (
      <Box flexDirection="column">
        <Text color="gray">Execute um brief para ver o monitor.</Text>
      </Box>
    );
  }

  const firstPending = props.execution.steps.find((s) => s.status !== "completed");
  const currentAgent = firstPending?.agentName || firstPending?.name || "—";
  const nextStep = props.execution.steps.slice((props.execution.steps.findIndex((s) => s.status !== "completed") + 1)).find((s) => s.status === "planned");
  const nextAgent = nextStep?.agentName || nextStep?.name || "done";
  const completed = props.execution.steps.filter((s) => s.status === "completed").length;
  const total = props.execution.steps.length;
  const progress = total > 0 ? Math.round((completed / total) * 100) : 0;
  const progressBar = makeProgressBar(completed, total);

  return (
    <Box flexDirection="column">
      <Text color="cyanBright" bold>{props.execution.workflowName}</Text>
      <Box flexDirection="row" gap={2}>
        <Text color="gray">stage:</Text><Text>{props.execution.stage}</Text>
        <Text color="gray">│p:</Text><Text>{props.execution.provider}</Text>
        <Text color="gray">│m:</Text><Text>{props.execution.model || "auto"}</Text>
      </Box>
      <Box flexDirection="row" marginTop={1}>
        <Text color="greenBright">▶</Text><Text color="gray"> </Text><Text bold>{currentAgent}</Text>
      </Box>
      <Box flexDirection="row" marginTop={0}>
        <Text color="gray">next:</Text><Text> {nextAgent}</Text>
      </Box>
      <Box marginTop={1} flexDirection="row">
        <Text color="gray">[</Text>
        <Text color="green">{progressBar}</Text>
        <Text color="gray">]</Text>
        <Text color="cyan"> {progress}%</Text>
        <Text color="gray"> {completed}/{total}</Text>
        {props.busy ? <Text color="greenBright" bold> ●</Text> : null}
      </Box>
      <Box marginTop={1} flexDirection="column">
        {props.execution.steps.slice(0, 6).map((step) => (
          <Text key={`${props.execution?.runId}-${step.id}`} color={stepStatusColor(step.status)}>
            {stepStatusGlyph(step.status)} <Text color={step.status === "planned" ? "yellowBright" : "gray"}>{step.agentName || step.name}</Text>
          </Text>
        ))}
      </Box>
    </Box>
  );
}

function CommandsOverlay(props: { session: SessionState }) {
  return (
    <Box flexDirection="column">
      <Text color="gray">{"Fluxo principal: provider -> model -> brief -> Enter"}</Text>
      <Box marginTop={1} flexDirection="column">
        {[
          "/compozy | /idea | /prd | /techspec | /tasks",
          "/execute | /review | /fix | /verify",
          "/provider list | /provider next | /provider claude",
          "/model list | /model next | /model sonnet | /model auto",
          "/squad list | /squad show | /squad create meu-squad Nome",
          "/squad next | /squad prev | /squad software-factory",
          "/build | /plan | /review | /autonomy",
          "/doctor | /history | /clear | /exit",
        ].map((line) => <Text key={line} color="gray">{line}</Text>)}
      </Box>
      <Box marginTop={1} flexDirection="column">
        <Text color="yellowBright">Atalhos</Text>
        <Text color="gray">Ctrl+P/Ctrl+G commands · Ctrl+Y session · Ctrl+R run</Text>
        <Text color="gray">Ctrl+J squad menu · Ctrl+K stage menu</Text>
        <Text color="gray">Use /provider e /model para configurar IA</Text>
        <Text color="gray">Tab build/plan · Up/Down historico · Esc fecha overlay</Text>
      </Box>
      <Text color="gray">Sessao atual: {props.session.squad} · {props.session.provider} · {props.session.model || "auto"}</Text>
    </Box>
  );
}

function SessionOverlay(props: {
  session: SessionState;
  squads: ReturnType<typeof listAvailableSquadSummaries>;
  providersData: Awaited<ReturnType<typeof runProvidersCommand>> | null;
  modelsData: Awaited<ReturnType<typeof runModelsCommand>> | null;
}) {
  return (
    <Box flexDirection="column">
      <SidebarSession state={props.session} />
      <Box marginTop={1} flexDirection="column">
        <Text color="yellowBright">Squads</Text>
        {getSquadQuickPicks(props.session.squad, props.squads).map((item) => (
          <Text key={item.command}>
            <Text color={item.active ? "magentaBright" : "cyan"}>{item.command}</Text>
            <Text color="gray">  {item.label}</Text>
          </Text>
        ))}
      </Box>
      <Box marginTop={1}>
        <ProviderModelQuickPicker session={props.session} providersData={props.providersData} modelsData={props.modelsData} />
      </Box>
    </Box>
  );
}

function SidebarSession({ state }: { state: SessionState }) {
  const rows = [
    ["Squad", state.squad],
    ["Provider", state.provider],
    ["Model", state.model || "auto"],
    ["Stage", state.stage],
    ["Mode", state.mode],
    ["Workflow Mode", state.orchestrationMode],
    ["Workflow", state.workflowName || "auto"],
    ["Effort", state.effort],
    ["Run Mode", state.dryRun ? "dry-run" : "live"],
    ["Skills", formatSkillSummary(state.focusSkills)],
  ] as const;

  return (
    <Box flexDirection="column">
      {rows.map(([label, value]) => (
        <Text key={label}><Text color="gray">{label}</Text><Text color="gray"> · </Text><Text>{value}</Text></Text>
      ))}
    </Box>
  );
}

function SidePanelView(props: {
  panel: SidePanel;
  squads: ReturnType<typeof listAvailableSquadSummaries>;
  currentSquad: string;
  providersData: Awaited<ReturnType<typeof runProvidersCommand>> | null;
  workflows: Awaited<ReturnType<typeof listWorkflowSummaries>>;
  recentRuns: Awaited<ReturnType<typeof listRecentRuns>>;
  skills: string[];
}) {
  const header = PANEL_ORDER.map((panel) => (panel === props.panel ? `[${panel}]` : panel)).join(" ");

  return (
    <Box flexDirection="column">
      <Text color="magentaBright">{header}</Text>
      <Box marginTop={1} flexDirection="column">
        {props.panel === "providers" && props.providersData && props.providersData.providers.map((provider) => (
          <Text key={provider.provider}>
            <Text color={provider.ready ? "green" : "red"}>{provider.ready ? "●" : "○"}</Text>
            <Text> {provider.provider}</Text>
            <Text color="gray"> [{provider.kind}] {provider.activeModel || "auto"}</Text>
          </Text>
        ))}
        {props.panel === "squads" && (props.squads.length > 0 ? props.squads.map((squad, index) => (
          <Text key={squad.code}>
            <Text color={squad.code === props.currentSquad ? "green" : "gray"}>{squad.code === props.currentSquad ? "●" : "○"}</Text>
            <Text> {index + 1}. {squad.icon} {squad.code}</Text>
            <Text color="gray"> {squad.name}</Text>
          </Text>
        )) : <Text color="gray">Nenhum squad encontrado.</Text>)}
        {props.panel === "workflows" && (props.workflows.length > 0 ? props.workflows.slice(0, 12).map((workflow) => (
          <Text key={workflow.workflowName}>{workflow.workflowName} <Text color="gray">{workflow.currentStage}</Text></Text>
        )) : <Text color="gray">Nenhum workflow ainda.</Text>)}
        {props.panel === "runs" && (props.recentRuns.length > 0 ? props.recentRuns.slice(0, 10).map((run) => (
          <Text key={run.runId}>{run.workflowName} <Text color="gray">{run.stage} {run.provider}</Text></Text>
        )) : <Text color="gray">Nenhum run ainda.</Text>)}
        {props.panel === "skills" && (props.skills.length > 0 ? props.skills.map((skill) => <Text key={skill}>{skill}</Text>) : <Text color="gray">Nenhuma skill no squad.</Text>)}
      </Box>
    </Box>
  );
}

function ConsoleApp({ workspaceDir, preferredSquad }: { workspaceDir: string; preferredSquad?: string }) {
  const { exit } = useApp();
  const [session, setSession] = useState<SessionState | null>(null);
  const [providersData, setProvidersData] = useState<Awaited<ReturnType<typeof runProvidersCommand>> | null>(null);
  const [modelsData, setModelsData] = useState<Awaited<ReturnType<typeof runModelsCommand>> | null>(null);
  const [workflows, setWorkflows] = useState<Awaited<ReturnType<typeof listWorkflowSummaries>>>([]);
  const [recentRuns, setRecentRuns] = useState<Awaited<ReturnType<typeof listRecentRuns>>>([]);
  const [overlay, setOverlay] = useState<OverlayMode>("none");
  const [inputValue, setInputValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ConsoleMessage[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [squadRevision, setSquadRevision] = useState(0);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const nextId = useRef(1);
  const availableSquads = useMemo(() => listAvailableSquadSummaries(workspaceDir), [squadRevision, workspaceDir]);
  const track = session ? resolveTrack(session) : "build";
  const suggestions = session ? getInputSuggestions(inputValue, session, availableSquads, providersData, modelsData) : [];
  const completionHint = inputValue.trim().startsWith("/") ? suggestions[0]?.command : undefined;
  const promptRecipes = session ? getPromptRecipes(track, session.squad) : [];
  const latestMessage = messages[messages.length - 1] || null;
  const primaryExecution = useMemo(() => findPrimaryExecution(workflows, recentRuns), [recentRuns, workflows]);
  const skills = useMemo(() => {
    if (!session) {
      return [] as string[];
    }

    try {
      return extractWorkspaceSquadSkills(workspaceDir, session.squad);
    } catch {
      return [] as string[];
    }
  }, [session, workspaceDir]);

  const appendMessage = useCallback((kind: MessageKind, title: string, body: string) => {
    setMessages((current) => [...current.slice(-24), { id: nextId.current++, kind, title, body, createdAt: new Date().toISOString() }]);
  }, []);

  const reloadSurfaceData = useCallback(async () => {
    const [providers, models, workflowList, runList] = await Promise.all([
      runProvidersCommand(workspaceDir),
      runModelsCommand(workspaceDir),
      listWorkflowSummaries(workspaceDir),
      listRecentRuns(workspaceDir),
    ]);
    setProvidersData(providers);
    setModelsData(models);
    setWorkflows(workflowList);
    setRecentRuns(runList);
  }, [workspaceDir]);

  useEffect(() => {
    void (async () => {
      const initialSession = await buildInitialState(workspaceDir, { preferredSquad });
      setSession(initialSession);
      await persistState(initialSession);
      await reloadSurfaceData();
      })();
    }, [preferredSquad, reloadSurfaceData, workspaceDir]);

  useEffect(() => {
    output.write("\x1b[2J\x1b[H");
  }, [overlay]);

  const updateSession = useCallback(async (updater: (current: SessionState) => SessionState, message?: string) => {
    if (!session) return;
    const next = updater(session);
    setSession(next);
    await persistState(next);
    if (message) {
      appendMessage("system", "Sessao atualizada", message);
    }
  }, [appendMessage, session]);

  const openPicker = useCallback((kind: PickerKind) => {
    if (!session) return;
    setPicker(createPickerState(kind, session, availableSquads, providersData, modelsData));
    setOverlay("picker");
  }, [availableSquads, modelsData, providersData, session]);

  const applyPickerSelection = useCallback(async () => {
    if (!session || !picker) return;
    const filteredOptions = getFilteredPickerOptions(picker);
    const selected = filteredOptions[Math.min(picker.cursor, Math.max(0, filteredOptions.length - 1))];
    if (!selected) return;

    if (picker.kind === "squad") {
      await updateSession((current) => ({ ...current, squad: selected.value }));
    } else if (picker.kind === "provider") {
      await updateSession((current) => ({ ...current, provider: selected.value as ProviderName, model: undefined }));
    } else if (picker.kind === "model") {
      await updateSession((current) => ({ ...current, model: selected.value === "auto" ? undefined : selected.value }));
    } else if (picker.kind === "stage") {
      const stage = selected.value as RunStage;
      await updateSession((current) => ({ ...current, stage, mode: stageToMode(stage) }));
    } else if (picker.kind === "mode") {
      const mode = selected.value as RunMode;
      await updateSession((current) => ({ ...current, mode, stage: modeToStage(mode, current.stage) }));
    } else if (picker.kind === "effort") {
      await updateSession((current) => ({ ...current, effort: selected.value as EffortLevel }));
    }

    setPicker(null);
    setOverlay("none");
  }, [picker, session, updateSession]);

  const runWorkflow = useCallback(async (brief: string, override?: { mode?: RunMode; stage?: RunStage; focusSkills?: string[]; workflowName?: string }) => {
    if (!session) return;

    const normalizedBrief = brief.trim();
    if (!normalizedBrief) {
      appendMessage("error", "Brief obrigatorio", "Digite um brief ou use um slash command completo.");
      return;
    }

    setBusy(true);
    appendMessage("user", (override?.workflowName ?? session.workflowName) || "novo workflow", normalizedBrief);

    try {
      const shouldDecorate = session.orchestrationMode === "compozy" && !override;
      const nextFocusSkills = override?.focusSkills || (shouldDecorate ? getCompozyFocusSkills(session.focusSkills) : session.focusSkills);
      const result = await runSoftwareFactoryCommand({
        name: override?.workflowName ?? session.workflowName,
        squad: session.squad,
        brief: shouldDecorate ? decorateCompozyBrief(normalizedBrief) : normalizedBrief,
        workspaceDir: session.workspaceDir,
        mode: override?.mode || session.mode,
        stage: override?.stage || session.stage,
        effort: session.effort,
        model: session.model,
        provider: session.provider,
        dryRun: session.dryRun,
        focusSkills: nextFocusSkills,
      });
      appendMessage("result", `Run ${result.runId}`, formatJson(result));
      await reloadSurfaceData();
    } catch (error) {
      appendMessage("error", "Execucao falhou", error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }, [appendMessage, reloadSurfaceData, session]);

  const handleSlashCommand = useCallback(async (value: string) => {
    if (!session) return;
    const command = parseSlashCommand(value);

    if (command.name === "help" || command.name === "commands") {
      setOverlay("commands");
      return;
    }

    if (command.name === "status" || command.name === "session") {
      setOverlay("session");
      return;
    }

    if (command.name === "dashboard" || command.name === "run") {
      setOverlay("run");
      return;
    }

    if (command.name === "compozy") {
      if (command.argText.toLowerCase() === "off") {
        await updateSession((current) => ({ ...current, orchestrationMode: "default" }));
        return;
      }

      const nextSession = {
        ...session,
        orchestrationMode: "compozy" as const,
        mode: "full-run" as RunMode,
        stage: "full-run" as RunStage,
        workflowName: session.workflowName || "compozy",
        focusSkills: getCompozyFocusSkills(session.focusSkills),
      };
      setSession(nextSession);
      await persistState(nextSession);

      if (command.argText) {
        await runWorkflow(decorateCompozyBrief(command.argText), {
          mode: "full-run",
          stage: "full-run",
          focusSkills: nextSession.focusSkills,
          workflowName: nextSession.workflowName,
        });
        return;
      }

      appendMessage("system", "Compozy ligado", `${formatOrchestrationCommands()}\n\n${formatCompozyOrchestrationForTerminal()}\n\nA partir de agora, briefs diretos usam o workflow Compozy automaticamente. Use /compozy off para desligar.`);
      return;
    }

    const orchestrationCommand = getOrchestrationCommand(command.name);
    if (orchestrationCommand) {
      const nextSession = { ...session, mode: orchestrationCommand.mode, stage: orchestrationCommand.stage };
      if (!command.argText) {
        setSession(nextSession);
        await persistState(nextSession);
        return;
      }

      await runWorkflow(`${orchestrationCommand.promptPrefix}\n\nBrief:\n${command.argText}`, {
        mode: orchestrationCommand.mode,
        stage: orchestrationCommand.stage,
      });
      return;
    }

    if (command.name === "build" || command.name === "plan" || command.name === "review" || command.name === "autonomy") {
      const nextTrack = command.name as ConsoleTrack;
      if (!command.argText) {
        const nextSession = applyTrack(session, nextTrack);
        setSession(nextSession);
        await persistState(nextSession);
        return;
      }

      await runWorkflow(command.argText, { mode: applyTrack(session, nextTrack).mode, stage: applyTrack(session, nextTrack).stage });
      return;
    }

    if (command.name === "squad") {
      const [squadAction = "", ...squadRestParts] = command.argText.trim().split(/\s+/);
      const squadRest = squadRestParts.join(" ").trim();

      if (!squadAction || squadAction === "list" || squadAction === "ls") {
        openPicker("squad");
        return;
      }

      if (squadAction === "show" || squadAction === "view" || squadAction === "current") {
        const targetSquad = squadRest || session.squad;
        const detail = runShowSquadCommand(workspaceDir, targetSquad);
        appendMessage("system", `Squad ${detail.code}`, formatSquadDetailForTerminal(detail));
        return;
      }

      if (squadAction === "create" || squadAction === "new") {
        const { code, name } = parseSquadCreateArgs(squadRest);
        if (!code) {
          appendMessage("error", "Codigo obrigatorio", "Use /squad create meu-squad Nome do Squad.");
          return;
        }

        const result = await runCreateSquadCommand({
          workspaceDir,
          code,
          name,
          description: `Squad ${name} criado pela console do SquadsCli.`,
        });
        setSquadRevision((current) => current + 1);
        await updateSession((current) => ({ ...current, squad: result.code }), `Squad criado e selecionado: ${result.code}.\n\n${result.nextCommands.join("\n")}`);
        return;
      }

      const selection = resolveSquadInput(command.argText, session.squad, availableSquads);

      if (selection.action === "list") {
        appendMessage("system", "Squads", `${formatSquadListForTerminal(availableSquads, session.squad)}\n\nUse /squad <numero|codigo|next|prev>.`);
        return;
      }

      const nextSquad = selection.action === "select" ? selection.squad : undefined;
      if (!nextSquad) {
        appendMessage("error", "Squad invalido", `${formatSquadList(availableSquads, session.squad)}\n\nUse /squad <numero|codigo|next|prev>.`);
        return;
      }

      if (nextSquad === session.squad) {
        return;
      }

      await updateSession((current) => ({ ...current, squad: nextSquad }));
      return;
    }

    if (command.name === "squads") {
      openPicker("squad");
      return;
    }

    if (command.name === "providers") {
      openPicker("provider");
      return;
    }

    if (command.name === "models") {
      openPicker("model");
      return;
    }

    if (command.name === "workflows") {
      appendMessage("system", "Workflows", workflows.length ? formatJson(workflows) : "Nenhum workflow ainda.");
      return;
    }

    if (command.name === "history") {
      setOverlay("run");
      return;
    }

    if (command.name === "skills") {
      const action = command.argText.split(" ")[0]?.toLowerCase() || "";
      const payload = command.argText.replace(/^\S+\s*/, "").trim();

      if (!action) {
        appendMessage("system", "Skills", `Squad:\n${skills.join("\n") || "none"}\n\nFocus:\n${session.focusSkills.join("\n") || "none"}`);
        return;
      }

      if (action === "clear") {
        await updateSession((current) => ({ ...current, focusSkills: [] }));
        return;
      }

      if (action === "set") {
        const nextSkills = parseSkillSelection(payload);
        await updateSession((current) => ({ ...current, focusSkills: nextSkills }));
        return;
      }

      appendMessage("error", "Comando invalido", "Use /skills, /skills set a,b ou /skills clear.");
      return;
    }

    if (command.name === "provider" || command.name === "p") {
      const providers = providersData?.providers || [];
      const selection = resolveProviderInput(command.argText, session.provider, providers);

      if (selection.action === "list") {
        openPicker("provider");
        return;
      }

      const nextProvider = selection.action === "select" ? selection.provider : undefined;
      if (!nextProvider) {
        appendMessage("error", "Provider invalido", providersData ? `${formatProviderList(providers, session.provider)}\n\nUse /provider <numero|nome|next|prev>.` : "Providers indisponiveis.");
        return;
      }

      if (nextProvider === session.provider) {
        return;
      }

      await updateSession((current) => ({ ...current, provider: nextProvider, model: undefined }));
      return;
    }

    if (command.name === "model" || command.name === "m") {
      const choices = modelsData ? getModelChoices(modelsData.providers, session.provider) : ["auto"];
      const selection = resolveModelInput(command.argText, session.model, choices);

      if (selection.action === "list") {
        openPicker("model");
        return;
      }

      const nextModel = selection.action === "select" ? selection.model : undefined;
      if (!nextModel) {
        appendMessage("error", "Model invalido", `${formatModelList(session.provider, choices, session.model)}\n\nUse /model <numero|nome|next|prev|auto>.`);
        return;
      }

      await updateSession((current) => ({ ...current, model: nextModel === "auto" ? undefined : nextModel }));
      return;
    }

    if (command.name === "workflow") {
      const nextWorkflow = !command.argText || command.argText === "auto" ? undefined : command.argText;
      await updateSession((current) => ({ ...current, workflowName: nextWorkflow }));
      return;
    }

    if (command.name === "effort") {
      if (!command.argText) {
        openPicker("effort");
        return;
      }

      const effort = command.argText as EffortLevel;
      if (!EFFORT_VALUES.includes(effort)) {
        appendMessage("error", "Effort invalido", EFFORT_VALUES.join(", "));
        return;
      }
      await updateSession((current) => ({ ...current, effort }));
      return;
    }

    if (command.name === "mode") {
      if (!command.argText) {
        openPicker("mode");
        return;
      }

      const mode = command.argText as RunMode;
      if (!MODE_VALUES.includes(mode)) {
        appendMessage("error", "Mode invalido", MODE_VALUES.join(", "));
        return;
      }
      await updateSession((current) => ({ ...current, mode, stage: mode === "review" ? "review" : mode === "autonomy" ? "autonomy" : current.stage === "review" || current.stage === "autonomy" ? "full-run" : current.stage }));
      return;
    }

    if (command.name === "stage") {
      if (!command.argText) {
        openPicker("stage");
        return;
      }

      const stage = command.argText as RunStage;
      if (!STAGE_VALUES.includes(stage)) {
        appendMessage("error", "Stage invalido", STAGE_VALUES.join(", "));
        return;
      }
      await updateSession((current) => ({ ...current, stage, mode: stage === "review" ? "review" : stage === "autonomy" ? "autonomy" : "full-run" }));
      return;
    }

    if (command.name === "dry-run") {
      const enabled = command.argText.toLowerCase();
      if (enabled !== "on" && enabled !== "off") {
        appendMessage("error", "Uso invalido", "Use /dry-run on ou /dry-run off.");
        return;
      }
      await updateSession((current) => ({ ...current, dryRun: enabled === "on" }));
      return;
    }

    if (command.name === "doctor") {
      const result = await runDoctorCommand(workspaceDir, session.provider);
      appendMessage("system", `Doctor ${session.provider}`, formatJson(result));
      return;
    }

    if (command.name === "reset") {
      const initial = await buildInitialState(workspaceDir, { ignorePersisted: true });
      setSession(initial);
      await persistState(initial);
      appendMessage("system", "Sessao resetada", formatJson(initial));
      return;
    }

    if (command.name === "clear") {
      setMessages([]);
      appendMessage("system", "Tela limpa", "Historico visual limpo. A sessao foi preservada.");
      return;
    }

    if (command.name === "exit" || command.name === "quit") {
      exit();
      return;
    }

    if (command.name in STAGE_PRESETS) {
      const preset = STAGE_PRESETS[command.name];
      if (!command.argText) {
        await updateSession((current) => ({ ...current, mode: preset.mode, stage: preset.stage }));
        return;
      }
      await runWorkflow(command.argText, preset);
      return;
    }

    appendMessage("error", "Comando desconhecido", `/${command.name}`);
  }, [appendMessage, availableSquads, exit, modelsData, openPicker, providersData, recentRuns, reloadSurfaceData, runWorkflow, session, skills, updateSession, workflows, workspaceDir]);

  const submit = useCallback(async () => {
    const value = inputValue.trim();
    if (!value || busy) {
      return;
    }

    setHistory((current) => [...current.slice(-39), value]);
    setHistoryIndex(-1);
    setInputValue("");

    if (value.startsWith("/")) {
      const command = parseSlashCommand(value);
      setBusy(true);
      try {
        await handleSlashCommand(value);
        setOverlay((current) => current === "none" && shouldShowCommandResult(command) ? "message" : current);
      } catch (error) {
        appendMessage("error", "Falha no comando", error instanceof Error ? error.message : String(error));
        setOverlay("message");
      } finally {
        setBusy(false);
      }
      return;
    }

    await runWorkflow(value);
  }, [appendMessage, busy, handleSlashCommand, inputValue, runWorkflow]);

  useInput((value, key) => {
    if (key.escape) {
      if (overlay !== "none") {
        setPicker(null);
        setOverlay("none");
        return;
      }
      setInputValue("");
      return;
    }

    if (overlay === "picker" && picker) {
      if (key.upArrow || key.leftArrow) {
        setPicker((current) => current && getFilteredPickerOptions(current).length > 0 ? { ...current, cursor: Math.max(0, current.cursor - 1) } : current);
        return;
      }

      if (key.downArrow || key.rightArrow) {
        setPicker((current) => {
          if (!current) return current;
          const maxCursor = Math.max(0, getFilteredPickerOptions(current).length - 1);
          return { ...current, cursor: Math.min(maxCursor, current.cursor + 1) };
        });
        return;
      }

      if (key.return) {
        void applyPickerSelection();
        return;
      }

      if (key.backspace || key.delete) {
        setPicker((current) => current ? { ...current, query: current.query.slice(0, -1), cursor: 0 } : current);
        return;
      }

      if (!key.ctrl && value && value.length === 1 && /[\w\s.-]/.test(value)) {
        setPicker((current) => current ? { ...current, query: `${current.query}${value}`, cursor: 0 } : current);
        return;
      }

      return;
    }

    if (overlay !== "none") {
      return;
    }

    if (key.ctrl && value === "g") {
      setOverlay((current) => current === "commands" ? "none" : "commands");
      return;
    }

    if (key.ctrl && value === "y") {
      setOverlay((current) => current === "session" ? "none" : "session");
      return;
    }

    if (key.ctrl && value === "r") {
      setOverlay((current) => current === "run" ? "none" : "run");
      return;
    }

    if (busy) {
      return;
    }

    if (key.tab) {
      if (inputValue.trim().startsWith("/") && suggestions.length > 0) {
        setInputValue(completeInputFromSuggestion(inputValue, suggestions));
        return;
      }

      if (session) {
        void updateSession(
          (current) => togglePrimaryTrack(current),
        );
      }
      return;
    }

    if (key.ctrl && value === "l") {
      setMessages([]);
      return;
    }

    if (session && key.ctrl && value === "j") {
      openPicker("squad");
      return;
    }

    if (session && key.ctrl && value === "k") {
      openPicker("stage");
      return;
    }

    if (key.ctrl && value === "p") {
      setOverlay((current) => current === "commands" ? "none" : "commands");
      return;
    }

    if (session && modelsData && key.ctrl && value === "o") {
      openPicker("model");
      return;
    }

    if (key.upArrow) {
      setHistoryIndex((current) => {
        const next = current === -1 ? history.length - 1 : Math.max(0, current - 1);
        if (next >= 0 && history[next]) {
          setInputValue(history[next]);
        }
        return next;
      });
      return;
    }

    if (key.downArrow) {
      setHistoryIndex((current) => {
        if (current === -1) {
          return current;
        }
        const next = current + 1;
        if (next >= history.length) {
          setInputValue("");
          return -1;
        }
        setInputValue(history[next]);
        return next;
      });
    }
  }, { isActive: true });

  if (!session) {
    return (
      <Box flexDirection="column">
        <Text color="cyan" bold>squadscli console</Text>
        <Text color="gray">Carregando sessao...</Text>
      </Box>
    );
  }

  const currentModel = formatCurrentModel(session, modelsData);
  const providerReady = providersData?.providers.find((provider) => provider.provider === session.provider)?.ready ?? false;
  const mcpSummary = formatMcpSummary(skills);
  const modalContext = { session, track, model: currentModel, providerReady, mcpSummary, busy };

  if (overlay === "commands") {
    return (
      <ModalScreen title="Commands" subtitle="guia rapido" {...modalContext}>
        <CommandsOverlay session={session} />
      </ModalScreen>
    );
  }

  if (overlay === "session") {
    return (
      <ModalScreen title="Session" subtitle={`${session.squad} · ${session.provider} · ${currentModel}`} {...modalContext}>
        <SessionOverlay session={session} squads={availableSquads} providersData={providersData} modelsData={modelsData} />
      </ModalScreen>
    );
  }

  if (overlay === "run") {
    return (
      <ModalScreen title="Run" subtitle={busy ? "executando" : "monitor"} {...modalContext}>
        <RunMonitorView execution={primaryExecution} busy={busy} />
      </ModalScreen>
    );
  }

  if (overlay === "picker") {
    return (
      <ModalScreen title={picker?.title || "Select"} subtitle={picker?.subtitle} {...modalContext}>
        {picker ? <PickerOverlay picker={picker} /> : <Text color="gray">Menu indisponivel.</Text>}
      </ModalScreen>
    );
  }

  if (overlay === "message") {
    const messageTitle = latestMessage?.title || "SquadsCli";
    const messageSubtitle = latestMessage ? `${latestMessage.kind} · ${formatClock(latestMessage.createdAt)}` : undefined;
    return (
      <ModalScreen title={messageTitle} subtitle={messageSubtitle} {...modalContext}>
        {latestMessage
          ? <Text color={latestMessage.kind === "error" ? "red" : "gray"}>{truncateLines(latestMessage.body, latestMessage.kind === "result" ? 12 : 16)}</Text>
          : <Text color="gray">Nenhum resultado ainda.</Text>}
      </ModalScreen>
    );
  }

  return (
    <MinimalPromptView
      session={session}
      inputValue={inputValue}
      onInputChange={setInputValue}
      onSubmit={submit}
      completionHint={completionHint}
      messages={messages}
      busy={busy}
      track={track}
      model={currentModel}
      providerReady={providerReady}
      mcpSummary={mcpSummary}
    />
  );
}

async function runConsoleFallback(workspaceDir: string, preferredSquad?: string) {
  const state = await buildInitialState(workspaceDir, { preferredSquad });
  output.write("squadscli console\n");
  output.write("Esta interface moderna precisa de um terminal TTY interativo.\n");
  output.write(`Workspace: ${workspaceDir}\n`);
  output.write(`Squad: ${state.squad}\n`);
  output.write(`Provider: ${state.provider}\n`);
  output.write("Abra em um terminal real e rode: squadscli console\n");
}

export async function runConsoleCommand(workspaceDir: string, preferredSquad?: string) {
  if (!input.isTTY || !output.isTTY) {
    await runConsoleFallback(workspaceDir, preferredSquad);
    return;
  }

  const app = render(<ConsoleApp workspaceDir={workspaceDir} preferredSquad={preferredSquad} />, {
    stdin: input,
    stdout: output,
    exitOnCtrlC: true,
  });
  await app.waitUntilExit();
}
