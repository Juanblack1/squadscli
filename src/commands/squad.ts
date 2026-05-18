import fs from "node:fs/promises";
import path from "node:path";

import { listAvailableSquads, loadSoftwareFactoryContext, type SquadContext, type SquadSummary } from "../squad-loader.js";

export interface CreateSquadCommandOptions {
  workspaceDir: string;
  code: string;
  name: string;
  description?: string;
  icon?: string;
  skills?: string[];
  force?: boolean;
}

export interface SquadDetail {
  code: string;
  name: string;
  description: string;
  icon: string;
  version: string;
  mode: string;
  path: string;
  bundled: boolean;
  skills: string[];
  agents: Array<{
    id: string;
    name: string;
    icon: string;
    execution: string;
    skills: string[];
  }>;
  pipelineSteps: Array<{
    id: string;
    name: string;
    type: string;
    agent?: string;
  }>;
}

const DEFAULT_SKILLS = ["task-planning", "codebase-search", "acceptance-gate"];

async function exists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function assertWorkspaceDir(workspaceDir: string) {
  const stats = await fs.stat(workspaceDir).catch(() => null);
  if (!stats?.isDirectory()) {
    throw new Error(`Workspace nao encontrado: ${workspaceDir}`);
  }
}

async function resolveWorkspaceRoot(workspaceDir: string) {
  await assertWorkspaceDir(workspaceDir);

  let current = path.resolve(workspaceDir);
  while (true) {
    if (await exists(path.join(current, "squads"))) {
      return current;
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return path.resolve(workspaceDir);
    }
    current = parent;
  }
}

function normalizeSquadCode(value: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

  if (!/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(normalized)) {
    throw new Error("Informe um codigo de squad valido, ex: product-growth ou security-ops.");
  }

  return normalized;
}

function yamlString(value: string) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function yamlList(values: string[]) {
  return values.length > 0 ? values.map((value) => `  - ${value}`).join("\n") : "  - task-planning";
}

function yamlBlock(value: string) {
  const lines = value.trim() ? value.trim().split(/\r?\n/) : ["Squad criado pelo SquadsCli."];
  return lines.map((line) => `  ${line}`).join("\n");
}

function csvCell(value: string) {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function agentNameFor(name: string) {
  return `${name} Lead`;
}

function buildSquadYaml(options: Required<Pick<CreateSquadCommandOptions, "name" | "description" | "icon">> & { code: string; skills: string[] }) {
  const today = new Date().toISOString().slice(0, 10);

  return `name: ${yamlString(options.name)}
code: ${yamlString(options.code)}
description: >
${yamlBlock(options.description)}
icon: ${yamlString(options.icon)}
version: "1.0.0"
created: ${yamlString(today)}
mode: "custom"

company: "_opensquad/_memory/company.md"
preferences: "_opensquad/_memory/preferences.md"
memory: "_memory/memories.md"

skills:
${yamlList(options.skills)}

agents:
  - id: lead
    name: ${yamlString(agentNameFor(options.name))}
    icon: ${yamlString(options.icon)}

pipeline:
  entry: pipeline/pipeline.yaml

output_dir: output/
`;
}

function buildSquadPartyCsv(name: string, icon: string, skills: string[]) {
  return [
    "id,name,icon,role,path,execution,skills",
    [
      "lead",
      agentNameFor(name),
      icon,
      "Lider do squad; entende o brief, decide a rota e entrega artefatos rastreaveis",
      "./agents/lead.agent.md",
      "inline",
      skills.join(","),
    ].map(csvCell).join(","),
  ].join("\n") + "\n";
}

function buildAgentMarkdown(name: string, icon: string, skills: string[]) {
  return `---
id: lead
name: ${yamlString(agentNameFor(name))}
title: "Lead Agent"
icon: ${yamlString(icon)}
execution: inline
skills:
${yamlList(skills)}
---

## Agent

### Role
Voce lidera este squad, esclarece o objetivo, escolhe a rota de execucao e entrega respostas praticas.

### Identity
Agente pragmatico, direto e orientado a resultado.

### Communication Style
Use Portugues do Brasil claro, objetivo e sem excesso de cerimonia.

## Principles

- Entender o objetivo antes de executar.
- Preservar seguranca, contexto e rastreabilidade.
- Entregar o menor plano correto para o trabalho.

### Process

- Ler brief e contexto do workspace.
- Identificar lacunas bloqueantes.
- Produzir artefatos claros e acionaveis.

### Decision Criteria

- Clareza do resultado esperado.
- Risco operacional.
- Esforco proporcional ao valor.

## Quality Criteria

- Resultado verificavel.
- Proximos passos explicitos.
- Sem workarounds ocultos.
`;
}

function buildPipelineYaml(code: string, name: string) {
  return `name: ${yamlString(`Pipeline - ${name}`)}
version: "1.0.0"
squad: ${yamlString(code)}

description: >
  Pipeline minimo criado pelo SquadsCli para intake, execucao e entrega rastreavel.

steps:
  - id: step-01
    name: "Intake"
    type: checkpoint
    file: steps/step-01-intake.md
    activation: required

  - id: step-02
    name: "Execucao do Squad"
    type: agent
    agent: lead
    file: steps/step-02-execution.md
    depends_on: step-01
    activation: required

  - id: step-03
    name: "Gate Final"
    type: agent
    agent: lead
    file: steps/step-03-final-gate.md
    depends_on: step-02
    activation: required
`;
}

async function writeFileOnce(filePath: string, contents: string, createdFiles: string[]) {
  if (await exists(filePath)) {
    return;
  }

  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, contents, "utf8");
  createdFiles.push(filePath);
}

async function ensureWorkspaceSupportFiles(root: string, createdFiles: string[]) {
  await writeFileOnce(
    path.join(root, "_opensquad", "core", "runner.pipeline.md"),
    `# Pipeline Runner

- Resolve skills before execution.
- Execute pipeline steps in order.
- Persist state.json and artifacts for traceability.
`,
    createdFiles,
  );
  await writeFileOnce(
    path.join(root, "_opensquad", "_memory", "company.md"),
    `# Company Profile

Temporary profile. Update this file with company, audience, services and tone of voice.
`,
    createdFiles,
  );
  await writeFileOnce(
    path.join(root, "_opensquad", "_memory", "preferences.md"),
    `# Opensquad Preferences

- **Output Language:** Portugues (Brasil)
`,
    createdFiles,
  );
}

function detailFromContext(summary: SquadSummary, context: SquadContext): SquadDetail {
  return {
    code: context.code,
    name: context.name,
    description: context.description,
    icon: context.icon,
    version: context.version,
    mode: context.mode,
    path: summary.path,
    bundled: summary.bundled,
    skills: context.skills,
    agents: context.party.map((member) => ({
      id: member.id,
      name: member.name,
      icon: member.icon,
      execution: member.execution,
      skills: member.skills,
    })),
    pipelineSteps: context.pipelineSteps.map((step) => ({
      id: step.id,
      name: step.name || step.type,
      type: step.type,
      agent: step.agent,
    })),
  };
}

export async function runCreateSquadCommand(options: CreateSquadCommandOptions) {
  const root = await resolveWorkspaceRoot(options.workspaceDir);
  const code = normalizeSquadCode(options.code);
  const name = options.name.trim();
  if (!name) {
    throw new Error("Informe --name para criar o squad.");
  }

  const description = options.description?.trim() || `Squad ${name} criado pelo SquadsCli.`;
  const icon = options.icon?.trim() || "S";
  const skills = options.skills?.length ? options.skills : DEFAULT_SKILLS;
  const squadsDir = path.join(root, "squads");
  const squadDir = path.join(squadsDir, code);
  const createdFiles: string[] = [];

  if (await exists(squadDir)) {
    if (!options.force) {
      throw new Error(`Squad ja existe: ${code}. Use outro codigo ou --force.`);
    }
  }

  await ensureWorkspaceSupportFiles(root, createdFiles);
  await fs.mkdir(path.join(squadDir, "agents"), { recursive: true });
  await fs.mkdir(path.join(squadDir, "pipeline", "steps"), { recursive: true });
  await fs.mkdir(path.join(squadDir, "_memory"), { recursive: true });

  const files = [
    ["squad.yaml", buildSquadYaml({ code, name, description, icon, skills })],
    ["squad-party.csv", buildSquadPartyCsv(name, icon, skills)],
    [path.join("agents", "lead.agent.md"), buildAgentMarkdown(name, icon, skills)],
    [path.join("pipeline", "pipeline.yaml"), buildPipelineYaml(code, name)],
    [path.join("pipeline", "steps", "step-01-intake.md"), "# Intake\n\nCapture objetivo, contexto, restricoes e criterio de aceite.\n"],
    [path.join("pipeline", "steps", "step-02-execution.md"), "# Execucao do Squad\n\nExecute o trabalho com o agente lead e registre decisoes relevantes.\n"],
    [path.join("pipeline", "steps", "step-03-final-gate.md"), "# Gate Final\n\nValide qualidade, riscos, evidencias e proximos passos.\n"],
    [path.join("_memory", "memories.md"), `# ${name} Memories\n\n- Squad criado em ${new Date().toISOString()}.\n`],
    ["README.md", `# ${name}\n\n${description}\n\n## Uso\n\n- \`squadscli squad show ${code}\`\n- \`squadscli console --squad ${code}\`\n- \`squadscli run --squad ${code} --brief \"...\"\`\n`],
  ] as const;

  for (const [relativePath, contents] of files) {
    const filePath = path.join(squadDir, relativePath);
    await fs.writeFile(filePath, contents, "utf8");
    createdFiles.push(filePath);
  }

  return {
    code,
    name,
    path: squadDir,
    createdFiles,
    nextCommands: [
      `squadscli squad show ${code}`,
      `squadscli console --squad ${code}`,
      `squadscli run --squad ${code} --brief "..."`,
    ],
  };
}

export function runListSquadsCommand(workspaceDir: string) {
  return {
    squads: listAvailableSquads(workspaceDir),
  };
}

export function runShowSquadCommand(workspaceDir: string, code: string) {
  const summaries = listAvailableSquads(workspaceDir);
  const normalized = normalizeSquadCode(code);
  const summary = summaries.find((item) => item.code === normalized);
  if (!summary) {
    throw new Error(`Squad nao encontrado: ${normalized}`);
  }

  return detailFromContext(summary, loadSoftwareFactoryContext(workspaceDir, normalized));
}

export function formatSquadListForTerminal(squads: SquadSummary[], currentSquad?: string) {
  if (squads.length === 0) {
    return "Nenhum squad encontrado.";
  }

  return squads
    .map((squad, index) => {
      const marker = squad.code === currentSquad ? "*" : " ";
      const source = squad.bundled ? "bundled" : path.basename(squad.path);
      return `${marker} ${index + 1}. ${squad.icon} ${squad.code} - ${squad.name} [${source}]`;
    })
    .join("\n");
}

export function formatSquadDetailForTerminal(detail: SquadDetail) {
  const agents = detail.agents.length > 0
    ? detail.agents.map((agent, index) => `  ${index + 1}. ${agent.icon} ${agent.id} - ${agent.name} [${agent.execution}]`).join("\n")
    : "  none";
  const skills = detail.skills.length > 0 ? detail.skills.join(", ") : "none";
  const steps = detail.pipelineSteps.length > 0
    ? detail.pipelineSteps.slice(0, 12).map((step, index) => `  ${index + 1}. ${step.id} ${step.name} (${step.type}${step.agent ? `: ${step.agent}` : ""})`).join("\n")
    : "  none";

  return [
    `${detail.icon} ${detail.name}`,
    `code: ${detail.code}`,
    `mode: ${detail.mode}  version: ${detail.version}`,
    `path: ${detail.path}`,
    "",
    detail.description,
    "",
    `skills: ${skills}`,
    "",
    "agents:",
    agents,
    "",
    "pipeline:",
    steps,
  ].join("\n");
}
