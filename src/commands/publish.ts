import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

function resolveExecutable(command: string) {
  if (process.platform === "win32" && command === "npm") {
    return "npm";
  }

  return command;
}

function runCommand(
  command: string,
  args: string[],
  options: string | { cwd: string; extraEnv?: Record<string, string>; shell?: boolean },
) {
  return new Promise<string>((resolve, reject) => {
    const resolved = typeof options === "string" ? { cwd: options, extraEnv: {}, shell: false } : options;
    const child = spawn(resolveExecutable(command), args, {
      cwd: resolved.cwd,
      shell: resolved.shell ?? false,
      env: { ...process.env, ...resolved.extraEnv },
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `${command} falhou com codigo ${code}.`));
        return;
      }

      resolve(stdout.trim());
    });
  });
}

async function tryRunCommand(command: string, args: string[], cwd: string) {
  try {
    return await runCommand(command, args, cwd);
  } catch {
    return null;
  }
}

function parseGitStatus(status: string) {
  return status
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);
}

async function isGitRepository(projectDir: string) {
  return (await tryRunCommand("git", ["rev-parse", "--is-inside-work-tree"], projectDir)) === "true";
}

async function hasGitHead(projectDir: string) {
  return Boolean(await tryRunCommand("git", ["rev-parse", "--verify", "HEAD"], projectDir));
}

async function getGitStatus(projectDir: string) {
  return parseGitStatus(await runCommand("git", ["status", "--porcelain"], projectDir));
}

async function ensureOriginRemote(projectDir: string, repoSlug: string) {
  const expectedHttps = `https://github.com/${repoSlug}.git`;
  const expectedSsh = `git@github.com:${repoSlug}.git`;
  const current = await tryRunCommand("git", ["remote", "get-url", "origin"], projectDir);

  if (!current) {
    await runCommand("git", ["remote", "add", "origin", expectedHttps], projectDir);
    return;
  }

  if (current !== expectedHttps && current !== expectedSsh) {
    throw new Error(`Remote origin aponta para ${current}, esperado ${expectedHttps}. Ajuste o remote manualmente antes de publicar.`);
  }
}

export async function runPublishCommand(options: {
  projectDir: string;
  owner?: string;
  repo: string;
  description: string;
  githubPackages?: boolean;
  githubPackagesTokenEnv?: string;
  yes?: boolean;
  commit?: boolean;
  commitMessage?: string;
  includeUntracked?: boolean;
}) {
  const projectDir = path.resolve(options.projectDir);
  const owner = options.owner || (await runCommand("gh", ["api", "user", "--jq", ".login"], projectDir));
  const repoSlug = `${owner}/${options.repo}`;
  const isRepoBeforePublish = await isGitRepository(projectDir);
  const hasHeadBeforePublish = isRepoBeforePublish ? await hasGitHead(projectDir) : false;
  const pendingChanges = isRepoBeforePublish ? await getGitStatus(projectDir) : [];
  let repoExists = true;

  try {
    await fs.access(projectDir);
  } catch {
    throw new Error(`Diretorio de projeto nao encontrado: ${projectDir}`);
  }

  try {
    await runCommand("gh", ["repo", "view", repoSlug], projectDir);
  } catch {
    repoExists = false;
  }

  const plannedActions = [
    ...(!isRepoBeforePublish ? ["git init"] : []),
    ...(pendingChanges.length > 0
      ? options.commit
        ? [options.includeUntracked ? "git add -A" : "git add -u", "git commit"]
        : ["bloquear push ate a working tree estar limpa"]
      : []),
    ...(!repoExists ? ["gh repo create"] : []),
    ...(hasHeadBeforePublish ? [] : ["validar commit HEAD antes do push"]),
    "git remote origin verificado",
    "git push -u origin HEAD",
    ...(options.githubPackages ? ["npm publish --registry https://npm.pkg.github.com"] : []),
  ];

  if (!options.yes) {
    return {
      repoSlug,
      url: `https://github.com/${repoSlug}`,
      dryRun: true,
      gitInitialized: isRepoBeforePublish,
      hasGitHead: hasHeadBeforePublish,
      repoExists,
      pendingChanges,
      plannedActions,
      packagePublished: false,
      packagePublishError: null,
      confirmationRequired: "Reexecute com --yes para criar repo/push/publicar. Use --commit para criar commit e --include-untracked se quiser incluir arquivos novos.",
    };
  }

  if (!isRepoBeforePublish) {
    await runCommand("git", ["init"], projectDir);
  }

  if (options.commit) {
    await runCommand("git", ["add", options.includeUntracked ? "-A" : "-u"], projectDir);

    try {
      await runCommand("git", ["commit", "-m", options.commitMessage || "chore: update software factory cli"], projectDir);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      if (!message.includes("nothing to commit")) {
        throw error;
      }
    }
  }

  const statusBeforePush = await getGitStatus(projectDir);
  if (statusBeforePush.length > 0) {
    throw new Error(
      [
        "Working tree possui mudancas nao commitadas. Publique apenas um estado limpo ou use --commit.",
        ...statusBeforePush.map((line) => `  ${line}`),
      ].join("\n"),
    );
  }

  if (!(await hasGitHead(projectDir))) {
    throw new Error("Nenhum commit encontrado para publicar. Crie um commit antes ou use --commit com alteracoes rastreaveis.");
  }

  if (!repoExists) {
    await runCommand(
      "gh",
      ["repo", "create", repoSlug, "--private", "--description", options.description],
      projectDir,
    );
  }

  await ensureOriginRemote(projectDir, repoSlug);
  await runCommand("git", ["push", "-u", "origin", "HEAD"], projectDir);

  let packagePublished = false;
  let packagePublishError: string | null = null;

  if (options.githubPackages) {
    try {
      const tokenEnvName = options.githubPackagesTokenEnv || "GITHUB_PACKAGES_TOKEN";
      const tokenFromEnv = process.env[tokenEnvName]?.trim();
      const token = tokenFromEnv || (await runCommand("gh", ["auth", "token"], projectDir)).trim();

      if (!token) {
        throw new Error(
          `Nenhum token disponivel para GitHub Packages. Defina ${tokenEnvName} com escopo write:packages ou autentique o gh com token equivalente.`,
        );
      }

      await runCommand("npm", ["publish", "--registry", "https://npm.pkg.github.com"], projectDirWithEnv(projectDir, {
        NODE_AUTH_TOKEN: token,
      }, true));
      packagePublished = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      packagePublishError = message.includes("403") || message.includes("ENEEDAUTH") || message.includes("need auth")
        ? `${message}\nDica: use um token dedicado em GITHUB_PACKAGES_TOKEN com escopo write:packages e, se necessario, repo.`
        : message;
    }
  }

  return {
    repoSlug,
    url: `https://github.com/${repoSlug}`,
    dryRun: false,
    gitInitialized: true,
    hasGitHead: true,
    repoExists: true,
    pendingChanges: [],
    plannedActions,
    packagePublished,
    packagePublishError,
  };
}

function projectDirWithEnv(cwd: string, extraEnv: Record<string, string>, shell = false) {
  return { cwd, extraEnv, shell };
}
