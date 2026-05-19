const storageKeys = ["squadscli-desktop-session-history", "software-factory-desktop-session-history"];
const layoutStorageKey = "squadscli-desktop-layout";

const launcherOverlay = document.getElementById("launcher-overlay");
const launcherChooseFolder = document.getElementById("launcher-choose-folder");
const launcherClearHistory = document.getElementById("launcher-clear-history");
const launcherRecents = document.getElementById("launcher-recents");
const appShell = document.querySelector(".app-shell");
const contextColumn = document.querySelector(".context-column");
const workspaceName = document.getElementById("workspace-name");
const workspacePath = document.getElementById("workspace-path");
const readyCount = document.getElementById("ready-count");
const defaultProvider = document.getElementById("default-provider");
const workflowCount = document.getElementById("workflow-count");
const runCount = document.getElementById("run-count");
const providerSelect = document.getElementById("provider-select");
const modelSelect = document.getElementById("model-select");
const squadSelect = document.getElementById("squad-select");
const stageSelect = document.getElementById("stage-select");
const effortSelect = document.getElementById("effort-select");
const workflowInput = document.getElementById("workflow-input");
const skillsInput = document.getElementById("skills-input");
const dryRunInput = document.getElementById("dry-run-input");
const chooseFolderButton = document.getElementById("choose-folder");
const refreshWorkspaceButton = document.getElementById("refresh-workspace");
const runDoctorButton = document.getElementById("run-doctor");
const runButton = document.getElementById("run-button");
const briefInput = document.getElementById("brief-input");
const briefMeter = document.getElementById("brief-meter");
const feed = document.getElementById("feed");
const clearFeedButton = document.getElementById("clear-feed");
const statusBadge = document.getElementById("status-badge");
const viewContent = document.getElementById("view-content");
const viewTitle = document.getElementById("view-title");
const viewKicker = document.getElementById("view-kicker");
const threadTitle = document.getElementById("thread-title");
const navButtons = Array.from(document.querySelectorAll(".nav-pill"));
const sidebarSessions = document.getElementById("sidebar-sessions");
const inspectorProviders = document.getElementById("inspector-providers");
const inspectorWorkflows = document.getElementById("inspector-workflows");
const inspectorMemory = document.getElementById("inspector-memory");
const currentRoute = document.getElementById("current-route");
const dryRunCard = document.getElementById("dry-run-card");
const routeButtons = Array.from(document.querySelectorAll(".route-card"));
const focusChatButton = document.getElementById("focus-chat");
const toggleLeftPanelButton = document.getElementById("toggle-left-panel");
const toggleRightPanelButton = document.getElementById("toggle-right-panel");
const collapseLeftRailButton = document.getElementById("collapse-left-rail");
const collapseRightInspectorButton = document.getElementById("collapse-right-inspector");
const providerButton = document.getElementById("provider-button");
const modelButton = document.getElementById("model-button");
const effortButton = document.getElementById("effort-button");
const settingsButton = document.getElementById("settings-button");
const providerAlert = document.querySelector(".provider-alert");
const providerReadiness = document.getElementById("provider-readiness");
const modelReadiness = document.getElementById("model-readiness");
const modalBackdrop = document.getElementById("modal-backdrop");
const providerModal = document.getElementById("provider-modal");
const modelModal = document.getElementById("model-modal");
const providerSearch = document.getElementById("provider-search");
const modelSearch = document.getElementById("model-search");
const providerList = document.getElementById("provider-list");
const modelList = document.getElementById("model-list");
const connectProviderFromModels = document.getElementById("connect-provider-from-models");

let snapshot = null;
let currentView = "home";
let sessionHistory = loadSessionHistory();
let isRunning = false;
let layoutState = loadLayoutState();
const desktopApi = window.softwareFactoryDesktop;

function loadLayoutState() {
  try {
    const value = JSON.parse(localStorage.getItem(layoutStorageKey) || "{}");
    return {
      leftCollapsed: Boolean(value.leftCollapsed),
      rightCollapsed: Boolean(value.rightCollapsed),
      focus: Boolean(value.focus),
    };
  } catch {
    return { leftCollapsed: false, rightCollapsed: false, focus: false };
  }
}

function persistLayoutState() {
  localStorage.setItem(layoutStorageKey, JSON.stringify(layoutState));
}

function applyLayoutState() {
  appShell.classList.toggle("left-collapsed", layoutState.leftCollapsed && !layoutState.focus);
  appShell.classList.toggle("right-collapsed", layoutState.rightCollapsed && !layoutState.focus);
  appShell.classList.toggle("focus-chat", layoutState.focus);
  toggleLeftPanelButton.classList.toggle("active", layoutState.leftCollapsed && !layoutState.focus);
  toggleRightPanelButton.classList.toggle("active", layoutState.rightCollapsed && !layoutState.focus);
  focusChatButton.classList.toggle("active", layoutState.focus);
  toggleLeftPanelButton.textContent = layoutState.leftCollapsed && !layoutState.focus ? "Show rail" : "Hide rail";
  toggleRightPanelButton.textContent = layoutState.rightCollapsed && !layoutState.focus ? "Show inspector" : "Hide inspector";
  focusChatButton.textContent = layoutState.focus ? "Exit focus" : "Focus";
  collapseLeftRailButton.textContent = layoutState.leftCollapsed && !layoutState.focus ? "Show rail" : "Collapse rail";
  collapseRightInspectorButton.textContent = layoutState.rightCollapsed && !layoutState.focus ? "Show" : "Collapse";
}

function updateLayoutState(updater) {
  layoutState = updater(layoutState);
  persistLayoutState();
  applyLayoutState();
}

function loadSessionHistory() {
  for (const key of storageKeys) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(value)) {
        return value;
      }
    } catch {
    }
  }

  return [];
}

function persistSessionHistory() {
  localStorage.setItem(storageKeys[0], JSON.stringify(sessionHistory.slice(0, 24)));
  renderLauncherRecents();
}

function recordSession(entry) {
  sessionHistory = [entry, ...sessionHistory.filter((item) => item.id !== entry.id)].slice(0, 24);
  persistSessionHistory();
  if (snapshot) {
    renderSidebar();
    renderInspector();
    renderView();
  }
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (typeof text === "string") element.textContent = text;
  return element;
}

function renderLauncherRecents() {
  if (!launcherRecents) return;
  launcherRecents.innerHTML = "";

  if (!sessionHistory.length) {
    launcherRecents.appendChild(createElement("div", "launcher-empty", "No recent workspaces yet."));
    return;
  }

  const seen = new Set();
  sessionHistory
    .filter((entry) => {
      if (!entry.workspace || seen.has(entry.workspace)) return false;
      seen.add(entry.workspace);
      return true;
    })
    .slice(0, 3)
    .forEach((entry) => {
      const button = createElement("button", "launcher-recent", "");
      button.type = "button";
      const meta = createElement("span", "", entry.workspace);
      const badge = createElement("strong", "", entry.provider ? `${entry.provider} ready` : "recent");
      button.appendChild(meta);
      button.appendChild(createElement("small", "", `Last opened: ${compactDate(entry.timestamp) || "recently"}`));
      button.appendChild(badge);
      button.addEventListener("click", async () => {
        await refreshSnapshot(() => window.softwareFactoryDesktop.refreshWorkspace(entry.workspace));
      });
      launcherRecents.appendChild(button);
    });
}

function setLauncherVisible(visible) {
  launcherOverlay.hidden = !visible;
}

function appendFeed(kind, title, body) {
  const article = createElement("article", `feed-card ${kind}`);
  article.appendChild(createElement("h3", "", title));
  appendFeedBody(article, body);
  feed.appendChild(article);
  article.scrollIntoView({ block: "end" });
}

function appendFeedBody(article, body) {
  if (!body || typeof body !== "object") {
    article.appendChild(createElement("pre", "", typeof body === "string" ? body : String(body)));
    return;
  }

  const summary = summarizeFeedObject(body);
  if (summary.length > 0) {
    const summaryGrid = createElement("div", "feed-summary");
    summary.forEach(([label, value]) => {
      const item = createElement("div", "feed-summary-item");
      item.appendChild(createElement("span", "", label));
      item.appendChild(createElement("strong", "", value));
      summaryGrid.appendChild(item);
    });
    article.appendChild(summaryGrid);
  }

  const details = createElement("details", "feed-details");
  details.appendChild(createElement("summary", "", "Ver JSON completo"));
  details.appendChild(createElement("pre", "", JSON.stringify(body, null, 2)));
  article.appendChild(details);
}

function summarizeFeedObject(body) {
  const entries = [];
  if (body.workflowName) entries.push(["workflow", String(body.workflowName)]);
  if (body.stage) entries.push(["stage", String(body.stage)]);
  if (body.provider) entries.push(["provider", String(body.provider)]);
  if (body.model !== undefined) entries.push(["model", body.model ? String(body.model) : "auto"]);
  if (body.runId) entries.push(["run", String(body.runId)]);
  if (body.promptPath) entries.push(["prompt", String(body.promptPath)]);
  if (body.responsePath) entries.push(["response", String(body.responsePath)]);
  if (body.execution?.status) entries.push(["status", String(body.execution.status)]);
  if (body.providerReady !== undefined) entries.push(["ready", body.providerReady ? "sim" : "nao"]);
  return entries.slice(0, 8);
}

function setStatus(label, kind) {
  statusBadge.textContent = label;
  statusBadge.className = `status-dot ${kind}`;
  updateComposerChrome();
}

function parseSkillInput(value) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function compactDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function summarizeExecution(execution) {
  if (!execution) return "sem plano persistido";
  const handoffs = execution.steps.filter((step) => step.handoffTo).length;
  return `${execution.status} · ${execution.steps.length} steps · ${handoffs} handoffs`;
}

function summarizeNextAction(execution, fallback = "sem proximo passo") {
  return execution?.nextAction || fallback;
}

function getComposerState() {
  return {
    squad: squadSelect.value,
    provider: providerSelect.value,
    model: modelSelect.value,
    stage: stageSelect.value,
    effort: effortSelect.value,
    workflowName: workflowInput.value.trim(),
    dryRun: dryRunInput.checked,
    focusSkills: parseSkillInput(skillsInput.value),
    brief: briefInput.value,
  };
}

function getProviderMeta(providerName) {
  return snapshot?.providers.find((provider) => provider.provider === providerName) || null;
}

function getModelBlock(providerName) {
  return snapshot?.models.find((provider) => provider.provider === providerName) || snapshot?.models[0] || null;
}

function formatCommandBinary(commandBinary) {
  if (!commandBinary) return "n/a";
  if (typeof commandBinary === "string") return commandBinary;
  if (commandBinary.resolvedPath) return commandBinary.resolvedPath;
  if (commandBinary.binary) return `${commandBinary.binary} (${commandBinary.available ? "found" : "missing"})`;
  return "runtime";
}

function updateQuickConfig() {
  const provider = providerSelect.value || snapshot?.defaultProvider || "auto";
  const providerMeta = getProviderMeta(provider);
  const modelBlock = getModelBlock(provider);
  const model = modelSelect.value || "auto";
  providerReadiness.textContent = providerMeta
    ? `${providerMeta.ready ? "Conectado" : "Precisa configurar"} · ${formatCommandBinary(providerMeta.commandBinary) || providerMeta.kind || "runtime"}`
    : "Provider ainda nao carregado";
  modelReadiness.textContent = model === "auto"
    ? `auto usa ${modelBlock?.activeModel || "o padrão do provider"}`
    : `${provider} vai executar com ${model}`;
  effortButton.textContent = `Effort: ${effortSelect.value || snapshot?.defaultEffort || "balanced"}`;
  providerButton?.classList.toggle("not-ready", Boolean(providerMeta && !providerMeta.ready));
  providerButton?.classList.toggle("ready", Boolean(providerMeta?.ready));
  providerAlert?.classList.toggle("ready", Boolean(providerMeta?.ready));
  modelButton?.classList.toggle("auto", !modelSelect.value);
}

function stageLabel(stage) {
  if (stage === "full-run") return "Build";
  if (stage === "prd") return "Plan";
  if (stage === "techspec") return "Tech Spec";
  if (stage === "tasks") return "Tasks";
  if (stage === "review") return "Review";
  return "Autonomy";
}

function getStageDescription(stage) {
  if (stage === "full-run") return "implementacao e qualidade em uma rodada";
  if (stage === "prd") return "clareza de produto antes de codar";
  if (stage === "techspec") return "contratos e arquitetura";
  if (stage === "tasks") return "tarefas pequenas e executaveis";
  if (stage === "review") return "risco, regressao e lacunas";
  return "memoria, handoff e proximo ciclo";
}

function updateComposerChrome() {
  if (!providerSelect || !stageSelect || !runButton) return;

  const model = modelSelect.value || "auto";
  const workflow = workflowInput.value.trim() || "auto";
  const mode = dryRunInput.checked ? "dry-run" : "live";
  currentRoute.textContent = `${stageLabel(stageSelect.value)} · ${squadSelect.value || "squad"} · ${providerSelect.value || "provider"} · ${model} · workflow ${workflow} · ${mode}`;
  currentRoute.dataset.mode = mode;
  dryRunCard.classList.toggle("active", dryRunInput.checked);
  routeButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.stage === stageSelect.value);
  });
  briefMeter.textContent = `${briefInput.value.trim().length} caracteres`;
  runButton.disabled = isRunning;
  runButton.textContent = isRunning
    ? "Executando..."
    : dryRunInput.checked
      ? "Validar preview"
      : `Rodar ${stageLabel(stageSelect.value)}`;
  updateQuickConfig();
}

function setStage(stage) {
  stageSelect.value = stage;
  appendFeed("system", "Rota selecionada", `${stageLabel(stage)}: ${getStageDescription(stage)}.`);
  updateComposerChrome();
  void persistComposerState();
}

function setRunning(nextRunning) {
  isRunning = nextRunning;
  updateComposerChrome();
}

async function persistComposerState() {
  try {
    await window.softwareFactoryDesktop.saveSession(getComposerState());
  } catch {
  }
}

function createStreamCard(title, subtitle, meta, action) {
  const button = createElement("button", "stream-card");
  button.type = "button";
  button.appendChild(createElement("strong", "", title));
  button.appendChild(createElement("span", "", subtitle || ""));
  button.appendChild(createElement("small", "", meta || ""));
  if (action) button.addEventListener("click", action);
  return button;
}

function createSidebarItem(title, meta, action, active = false) {
  const button = createElement("button", `sidebar-item${active ? " active" : ""}`);
  button.type = "button";
  button.appendChild(createElement("strong", "", title));
  button.appendChild(createElement("span", "", meta));
  if (action) button.addEventListener("click", action);
  return button;
}

function createInspectorCard(title, subtitle, meta, action) {
  const card = createElement("button", "inspector-card");
  card.type = "button";
  card.appendChild(createElement("strong", "", title));
  card.appendChild(createElement("span", "", subtitle || ""));
  card.appendChild(createElement("small", "", meta || ""));
  if (action) card.addEventListener("click", action);
  return card;
}

function createActionButton(label, className, action) {
  const button = createElement("button", className, label);
  button.type = "button";
  if (action) button.addEventListener("click", action);
  return button;
}

function createMetaPair(label, value) {
  const item = createElement("div", "modal-meta-item");
  item.appendChild(createElement("span", "", label));
  item.appendChild(createElement("strong", "", value || "-"));
  return item;
}

function providerStatusLabel(provider) {
  return provider.ready ? "ready" : "needs setup";
}

function closeModal() {
  modalBackdrop.hidden = true;
  providerModal.hidden = true;
  modelModal.hidden = true;
}

function openModal(kind) {
  if (!snapshot) return;
  modalBackdrop.hidden = false;
  providerModal.hidden = kind !== "provider";
  modelModal.hidden = kind !== "model";

  if (kind === "provider") {
    renderProviderModal();
    providerSearch.focus();
  } else {
    renderModelModal();
    modelSearch.focus();
  }
}

function renderProviderModal() {
  if (!snapshot) return;
  providerList.innerHTML = "";
  const query = providerSearch.value.trim().toLowerCase();
  const providers = snapshot.providers.filter((provider) => {
    const text = [provider.provider, provider.description, provider.kind, formatCommandBinary(provider.commandBinary), provider.activeModel]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return !query || text.includes(query);
  });

  if (!providers.length) {
    providerList.appendChild(createElement("div", "stream-empty", "Nenhum provider encontrado."));
    return;
  }

  providers.forEach((provider) => {
    const row = createElement("button", `modal-row provider-row${provider.provider === providerSelect.value ? " active" : ""}`);
    row.type = "button";
    const head = createElement("div", "modal-row-head");
    head.appendChild(createElement("strong", "", provider.provider));
    head.appendChild(createElement("span", `status-pill ${provider.ready ? "ready" : "warn"}`, providerStatusLabel(provider)));
    row.appendChild(head);
    row.appendChild(createElement("p", "modal-row-copy", provider.description || "Provider configurado no registry local."));
    const meta = createElement("div", "modal-meta-grid");
    meta.appendChild(createMetaPair("modelo ativo", provider.activeModel || "provider-default"));
    meta.appendChild(createMetaPair("tipo", provider.kind));
    meta.appendChild(createMetaPair("binario", formatCommandBinary(provider.commandBinary)));
    meta.appendChild(createMetaPair("status", provider.ready ? "pronto para rodar" : "configure credenciais/binario"));
    row.appendChild(meta);
    row.addEventListener("click", () => selectProvider(provider.provider, { close: true }));
    providerList.appendChild(row);
  });
}

function modelValuesFor(block) {
  const values = [{ value: "", label: "auto", tone: "Provider default" }];
  const seen = new Set([""]);
  [block?.activeModel, ...(block?.suggestedModels || [])].filter(Boolean).forEach((model) => {
    if (seen.has(model)) return;
    seen.add(model);
    values.push({ value: model, label: model, tone: model === block?.activeModel ? "Modelo ativo" : "Modelo sugerido" });
  });
  return values;
}

function renderModelModal() {
  if (!snapshot) return;
  modelList.innerHTML = "";
  const query = modelSearch.value.trim().toLowerCase();
  let rendered = 0;

  snapshot.models.forEach((block) => {
    const providerMeta = getProviderMeta(block.provider);
    const group = createElement("section", `model-group${block.provider === providerSelect.value ? " active" : ""}`);
    const header = createElement("div", "model-group-header");
    header.appendChild(createElement("strong", "", block.provider));
    header.appendChild(createElement("span", `status-pill ${providerMeta?.ready ? "ready" : "warn"}`, providerMeta?.ready ? "ready" : "needs setup"));
    group.appendChild(header);

    const rows = modelValuesFor(block).filter((item) => {
      const text = [item.label, item.tone, block.provider, block.kind, block.notes]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return !query || text.includes(query);
    });

    rows.forEach((item) => {
      const active = block.provider === providerSelect.value && item.value === modelSelect.value;
      const row = createElement("button", `modal-row model-row${active ? " active" : ""}`);
      row.type = "button";
      const head = createElement("div", "modal-row-head");
      head.appendChild(createElement("strong", "", item.label));
      head.appendChild(createElement("span", "status-pill neutral", item.tone));
      row.appendChild(head);
      row.appendChild(createElement("p", "modal-row-copy", item.value ? `${block.provider} · ${block.kind}` : `Usar o modelo padrao de ${block.provider}`));
      row.appendChild(createElement("small", "modal-note", block.notes || "Modelo disponível para esta execução."));
      row.addEventListener("click", () => selectModel(item.value, block.provider, { close: true }));
      group.appendChild(row);
      rendered += 1;
    });

    if (rows.length || !query) modelList.appendChild(group);
  });

  if (!rendered) {
    modelList.appendChild(createElement("div", "stream-empty", "Nenhum modelo encontrado."));
  }
}

function selectProvider(providerName, options = {}) {
  if (!Array.from(providerSelect.options).some((option) => option.value === providerName)) return;
  providerSelect.value = providerName;
  renderModels("");
  updateComposerChrome();
  renderInspector();
  if (!options.silent) appendFeed("system", "Provider selecionado", providerName);
  void persistComposerState();
  renderProviderModal();
  renderModelModal();
  if (currentView === "providers") renderView();
  if (options.close) closeModal();
}

function selectModel(modelName, providerName, options = {}) {
  if (providerName && providerSelect.value !== providerName) {
    providerSelect.value = providerName;
  }
  renderModels(modelName);
  if (Array.from(modelSelect.options).some((option) => option.value === modelName)) {
    modelSelect.value = modelName;
  }
  updateComposerChrome();
  if (!options.silent) appendFeed("system", "Modelo selecionado", modelName || `auto (${providerSelect.value})`);
  void persistComposerState();
  renderProviderModal();
  renderModelModal();
  if (currentView === "providers") renderView();
  if (options.close) closeModal();
}

function cycleEffort() {
  const values = Array.from(effortSelect.options).map((option) => option.value);
  const currentIndex = Math.max(0, values.indexOf(effortSelect.value));
  effortSelect.value = values[(currentIndex + 1) % values.length] || effortSelect.value;
  updateComposerChrome();
  appendFeed("system", "Esforço selecionado", effortSelect.value);
  void persistComposerState();
}

function setComposerFromRun(run) {
  if (run.squad && Array.from(squadSelect.options).some((option) => option.value === run.squad)) {
    squadSelect.value = run.squad;
  }
  providerSelect.value = run.provider || snapshot.defaultProvider;
  renderModels(run.model || "");
  modelSelect.value = run.model || "";
  stageSelect.value = run.stage || "full-run";
  effortSelect.value = run.effort || snapshot.defaultEffort;
  workflowInput.value = run.workflowName || "";
  skillsInput.value = Array.isArray(run.focusSkills) ? run.focusSkills.join(", ") : "";
  dryRunInput.checked = Boolean(run.dryRun);
  briefInput.value = typeof run.brief === "string" ? run.brief : "";
  updateComposerChrome();
  void persistComposerState();
}

function renderSidebar() {
  sidebarSessions.innerHTML = "";

  if (!sessionHistory.length) {
    sidebarSessions.appendChild(createElement("div", "sidebar-empty", "Nenhuma sessão local ainda."));
    return;
  }

  sessionHistory.slice(0, 8).forEach((entry) => {
    sidebarSessions.appendChild(
      createSidebarItem(
        entry.workflowName || "nova sessão",
        `${entry.provider} · ${entry.stage} · ${compactDate(entry.timestamp)}`,
        () => {
          setComposerFromRun(entry);
          appendFeed("system", "Sessão restaurada", entry.workflowName || "nova sessão");
        },
      ),
    );
  });
}

function renderInspector() {
  inspectorProviders.innerHTML = "";
  inspectorWorkflows.innerHTML = "";
  inspectorMemory.innerHTML = "";

  snapshot.providers.slice(0, 4).forEach((provider) => {
    inspectorProviders.appendChild(
      createInspectorCard(
        provider.provider,
        provider.ready ? "ready" : "not ready",
        provider.activeModel || provider.kind,
        () => {
          selectProvider(provider.provider);
        },
      ),
    );
  });

  if (!snapshot.workflows.length) {
    inspectorWorkflows.appendChild(createElement("div", "inspector-empty", "Nenhum workflow ainda."));
  } else {
    snapshot.workflows.slice(0, 5).forEach((workflow) => {
      inspectorWorkflows.appendChild(
        createInspectorCard(
          workflow.workflowName,
          `stage ${workflow.currentStage}`,
          summarizeNextAction(workflow.execution, compactDate(workflow.updatedAt)),
          () => {
            workflowInput.value = workflow.workflowName;
            stageSelect.value = workflow.currentStage;
            appendFeed("system", "Workflow carregado", workflow.workflowName);
            void persistComposerState();
          },
        ),
      );
    });
  }

  const memorySource = snapshot.workflows.find((workflow) => workflow.execution?.taskMemoryExcerpt || workflow.execution?.sharedMemoryExcerpt);
  if (!memorySource) {
    inspectorMemory.appendChild(createElement("div", "inspector-empty", "Sem memória consolidada ainda."));
  } else {
    inspectorMemory.appendChild(
      createInspectorCard(
        memorySource.workflowName,
        summarizeExecution(memorySource.execution),
        memorySource.execution?.taskMemoryExcerpt || memorySource.execution?.sharedMemoryExcerpt || "",
        () => {
          workflowInput.value = memorySource.workflowName;
          appendFeed("system", "Memory + handoffs", memorySource.execution?.taskMemoryExcerpt || memorySource.execution?.sharedMemoryExcerpt || "");
          void persistComposerState();
        },
      ),
    );
  }
}

function renderHomeView() {
  const wrapper = createElement("div", "stream-stack");

  const intro = createElement("section", "stream-block intro-block");
  intro.appendChild(createElement("p", "mini-label", "start here"));
  intro.appendChild(createElement("h3", "", "Ajuste o contexto e rode sem disputar atenção com o resto da interface"));
  intro.appendChild(createElement("p", "block-copy", "O comando principal fica no centro. Sessões, runs e memória continuam disponíveis, mas agora como apoio de contexto em vez de ruído visual."));
  wrapper.appendChild(intro);

  const providers = createElement("div", "stream-grid two");
  const readyProviders = snapshot.providers.filter((provider) => provider.ready).slice(0, 2);
  if (!readyProviders.length) {
    providers.appendChild(createElement("div", "stream-empty", "Nenhum provider pronto neste workspace."));
  } else {
    readyProviders.forEach((provider) => {
      providers.appendChild(
        createStreamCard(
          provider.provider,
          provider.description,
          provider.activeModel || provider.kind,
          () => {
            selectProvider(provider.provider);
          },
        ),
      );
    });
  }
  wrapper.appendChild(providers);

  const flows = createElement("section", "stream-block");
  const flowsHeader = createElement("div", "section-inline");
  flowsHeader.appendChild(createElement("h3", "", "Continuar um fluxo"));
  flowsHeader.appendChild(createElement("span", "mini-note", "atalhos prontos"));
  flows.appendChild(flowsHeader);
  const flowGrid = createElement("div", "stream-grid two");
  const workflowItems = snapshot.workflows.slice(0, 4);
  if (!workflowItems.length) {
    flowGrid.appendChild(createElement("div", "stream-empty", "Nenhum workflow salvo ainda."));
  } else {
    workflowItems.forEach((workflow) => {
      flowGrid.appendChild(
        createStreamCard(
          workflow.workflowName,
          `stage ${workflow.currentStage}`,
          `${summarizeNextAction(workflow.execution, compactDate(workflow.updatedAt))}${workflow.updatedAt ? `\n${compactDate(workflow.updatedAt)}` : ""}`,
          () => {
            workflowInput.value = workflow.workflowName;
            stageSelect.value = workflow.currentStage;
            appendFeed("system", "Workflow selecionado", workflow.workflowName);
            void persistComposerState();
          },
        ),
      );
    });
  }
  flows.appendChild(flowGrid);
  wrapper.appendChild(flows);

  return wrapper;
}

function renderProvidersView() {
  const wrapper = createElement("div", "provider-config-screen");
  const currentProvider = getProviderMeta(providerSelect.value);
  const currentModelBlock = getModelBlock(providerSelect.value);

  const hero = createElement("section", "provider-hero");
  const copy = createElement("div", "provider-hero-copy");
  copy.appendChild(createElement("p", "mini-label", "AI configuration"));
  copy.appendChild(createElement("h3", "", "Conector de provider e seletor de modelos"));
  copy.appendChild(createElement("p", "block-copy", "Tudo que decide qual IA roda a próxima execução fica aqui: provider conectado, modelo ativo, binário detectado e override por execução."));
  hero.appendChild(copy);
  const heroActions = createElement("div", "provider-hero-actions");
  heroActions.appendChild(createActionButton("Connect provider", "config-action primary", () => openModal("provider")));
  heroActions.appendChild(createActionButton("Browse models", "config-action", () => openModal("model")));
  hero.appendChild(heroActions);
  wrapper.appendChild(hero);

  const statusGrid = createElement("div", "provider-status-grid");
  statusGrid.appendChild(createMetaPair("provider atual", providerSelect.value || "auto"));
  statusGrid.appendChild(createMetaPair("status", currentProvider?.ready ? "conectado" : "precisa configurar"));
  statusGrid.appendChild(createMetaPair("modelo selecionado", modelSelect.value || currentModelBlock?.activeModel || "auto"));
  statusGrid.appendChild(createMetaPair("binario", formatCommandBinary(currentProvider?.commandBinary) || currentProvider?.kind || "n/a"));
  wrapper.appendChild(statusGrid);

  const grid = createElement("div", "provider-connect-grid");
  snapshot.providers.forEach((provider) => {
    const card = createElement("section", `provider-connect-card${provider.provider === providerSelect.value ? " active" : ""}${provider.ready ? " ready" : " warn"}`);
    const header = createElement("div", "provider-card-head");
    header.appendChild(createElement("strong", "", provider.provider));
    header.appendChild(createElement("span", `status-pill ${provider.ready ? "ready" : "warn"}`, providerStatusLabel(provider)));
    card.appendChild(header);
    card.appendChild(createElement("p", "provider-copy", provider.description || "Provider disponível no registry local."));
    const meta = createElement("div", "provider-card-meta");
    meta.appendChild(createMetaPair("modelo ativo", provider.activeModel || "provider-default"));
    meta.appendChild(createMetaPair("tipo", provider.kind));
    meta.appendChild(createMetaPair("binario", formatCommandBinary(provider.commandBinary)));
    card.appendChild(meta);
    const actions = createElement("div", "provider-card-actions");
    actions.appendChild(createActionButton(provider.provider === providerSelect.value ? "Selecionado" : "Usar provider", "ghost tiny", () => selectProvider(provider.provider)));
    actions.appendChild(createActionButton("Modelos", "ghost tiny", () => { selectProvider(provider.provider, { silent: true }); openModal("model"); }));
    card.appendChild(actions);
    grid.appendChild(card);
  });
  wrapper.appendChild(grid);

  const models = createElement("section", "model-config-block");
  const modelHeader = createElement("div", "section-inline");
  modelHeader.appendChild(createElement("h3", "", `Modelos de ${providerSelect.value || "provider"}`));
  modelHeader.appendChild(createActionButton("Abrir seletor", "ghost tiny", () => openModal("model")));
  models.appendChild(modelHeader);
  const modelGrid = createElement("div", "model-option-grid");
  modelValuesFor(currentModelBlock).forEach((item) => {
    const active = item.value === modelSelect.value;
    const row = createElement("button", `model-option${active ? " active" : ""}`);
    row.type = "button";
    row.appendChild(createElement("strong", "", item.label));
    row.appendChild(createElement("span", "", item.tone));
    row.addEventListener("click", () => selectModel(item.value, providerSelect.value));
    modelGrid.appendChild(row);
  });
  models.appendChild(modelGrid);
  wrapper.appendChild(models);
  return wrapper;
}

function renderWorkflowsView() {
  const grid = createElement("div", "stream-grid two");
  if (!snapshot.workflows.length) {
    grid.appendChild(createElement("div", "stream-empty", "Nenhum workflow encontrado neste workspace."));
    return grid;
  }
  snapshot.workflows.forEach((workflow) => {
    grid.appendChild(
      createStreamCard(
        workflow.workflowName,
        `stage ${workflow.currentStage}`,
        `${summarizeExecution(workflow.execution)}\n${summarizeNextAction(workflow.execution, "abrir workflow")}`,
        () => {
          workflowInput.value = workflow.workflowName;
          stageSelect.value = workflow.currentStage;
          appendFeed("system", "Workflow carregado", workflow.workflowName);
          void persistComposerState();
        },
      ),
    );
  });
  return grid;
}

function renderRunsView() {
  const grid = createElement("div", "stream-grid two");
  if (!snapshot.recentRuns.length) {
    grid.appendChild(createElement("div", "stream-empty", "Nenhum run recente neste workspace."));
    return grid;
  }
  snapshot.recentRuns.forEach((run) => {
    grid.appendChild(
      createStreamCard(
        run.workflowName,
        `${run.stage} · ${run.provider}`,
        `${summarizeExecution(run.execution)}\n${compactDate(run.updatedAt)}`,
        () => {
          setComposerFromRun(run);
          appendFeed("system", "Run carregado no composer", run.runId || run.workflowName);
        },
      ),
    );
  });
  return grid;
}

function renderMemoryView() {
  const grid = createElement("div", "stream-grid two");
  const items = snapshot.workflows.filter((workflow) => workflow.execution?.sharedMemoryExcerpt || workflow.execution?.taskMemoryExcerpt);
  if (!items.length) {
    grid.appendChild(createElement("div", "stream-empty", "Nenhuma memória consolidada ainda nos workflows."));
    return grid;
  }
  items.forEach((workflow) => {
    const excerpt = workflow.execution?.taskMemoryExcerpt || workflow.execution?.sharedMemoryExcerpt || "";
    grid.appendChild(
      createStreamCard(
        workflow.workflowName,
        workflow.execution?.nextAction || "memória do workflow",
        `${summarizeExecution(workflow.execution)}\n${excerpt}`,
        () => {
          workflowInput.value = workflow.workflowName;
          appendFeed("system", "Memória do workflow", excerpt);
          void persistComposerState();
        },
      ),
    );
  });
  return grid;
}

function renderSessionsView() {
  const grid = createElement("div", "stream-grid two");
  if (!sessionHistory.length) {
    grid.appendChild(createElement("div", "stream-empty", "Nenhuma sessão local ainda. Rode algo para começar."));
    return grid;
  }
  sessionHistory.forEach((entry) => {
    grid.appendChild(
      createStreamCard(
        entry.workflowName || "nova sessão",
        `${entry.stage} · ${entry.provider}`,
        `${entry.workspace}\n${compactDate(entry.timestamp)}`,
        () => {
          setComposerFromRun(entry);
          appendFeed("system", "Sessão restaurada", entry.workflowName || "nova sessão");
        },
      ),
    );
  });
  return grid;
}

function renderView() {
  if (!snapshot) return;
  viewContent.innerHTML = "";

  const views = {
    home: { kicker: "home", title: "Visão geral", thread: "Painel mais calmo para abrir, configurar e executar", node: renderHomeView() },
    providers: { kicker: "providers", title: "Providers disponíveis", thread: "Escolha quem executa a rodada", node: renderProvidersView() },
    workflows: { kicker: "workflows", title: "Workflows salvos", thread: "Retome uma linha de execução sem reconfigurar tudo", node: renderWorkflowsView() },
    runs: { kicker: "runs", title: "Runs do workspace", thread: "Resultados recentes e restauração rápida", node: renderRunsView() },
    memory: { kicker: "memory", title: "Memória e handoffs", thread: "Contexto durável e próximo passo condensado", node: renderMemoryView() },
    sessions: { kicker: "sessions", title: "Histórico local de sessões", thread: "Recupere o composer com um clique", node: renderSessionsView() },
  };

  const selected = views[currentView] || views.home;
  viewKicker.textContent = selected.kicker;
  viewTitle.textContent = selected.title;
  threadTitle.textContent = selected.thread;
  viewContent.appendChild(selected.node);

  navButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.view === currentView);
  });
  contextColumn.classList.toggle("detail-mode", currentView !== "home");
  appShell.classList.toggle("detail-context", currentView !== "home");
}

function renderProviders() {
  providerSelect.innerHTML = "";
  snapshot.providers.forEach((provider) => {
    const option = createElement("option", "", `${provider.provider}${provider.ready ? "" : " (not ready)"}`);
    option.value = provider.provider;
    providerSelect.appendChild(option);
  });
  const target = snapshot.session?.provider || snapshot.defaultProvider;
  providerSelect.value = snapshot.providers.some((provider) => provider.provider === target) ? target : snapshot.defaultProvider;
}

function renderSquads() {
  squadSelect.innerHTML = "";
  const squads = Array.isArray(snapshot.squads) ? snapshot.squads : [];

  squads.forEach((squad) => {
    const option = createElement("option", "", `${squad.icon || "🧩"} ${squad.code}`);
    option.value = squad.code;
    squadSelect.appendChild(option);
  });

  const target = snapshot.session?.squad || squads.find((item) => item.code === "software-factory")?.code || squads[0]?.code || "software-factory";
  if (Array.from(squadSelect.options).some((option) => option.value === target)) {
    squadSelect.value = target;
  }
}

function renderModels(preferredModel = modelSelect.value || snapshot?.session?.model || "") {
  modelSelect.innerHTML = "";
  const providerBlock = getModelBlock(providerSelect.value);
  const auto = createElement("option", "", "auto");
  auto.value = "";
  modelSelect.appendChild(auto);
  const values = new Set([providerBlock?.activeModel, ...(providerBlock?.suggestedModels || [])].filter(Boolean));
  values.forEach((model) => {
    const option = createElement("option", "", model);
    option.value = model;
    modelSelect.appendChild(option);
  });
  modelSelect.value = Array.from(modelSelect.options).some((option) => option.value === preferredModel) ? preferredModel : "";
  updateComposerChrome();
  if (!modelModal.hidden) renderModelModal();
}

function applySnapshot(nextSnapshot) {
  snapshot = nextSnapshot;
  setLauncherVisible(false);
  workspaceName.textContent = nextSnapshot.workspace.split(/[\\/]/).filter(Boolean).pop() || nextSnapshot.workspace;
  workspacePath.textContent = nextSnapshot.workspace;
  readyCount.textContent = String(nextSnapshot.providers.filter((provider) => provider.ready).length);
  defaultProvider.textContent = `default ${nextSnapshot.defaultProvider}`;
  workflowCount.textContent = String(nextSnapshot.workflows.length);
  runCount.textContent = String(nextSnapshot.recentRuns.length + sessionHistory.length);
  effortSelect.value = nextSnapshot.session?.effort || nextSnapshot.defaultEffort;
  renderSquads();
  renderProviders();
  renderModels(nextSnapshot.session?.model || "");
  stageSelect.value = nextSnapshot.session?.stage || "full-run";
  workflowInput.value = nextSnapshot.session?.workflowName || "";
  skillsInput.value = Array.isArray(nextSnapshot.session?.focusSkills) ? nextSnapshot.session.focusSkills.join(", ") : "";
  dryRunInput.checked = Boolean(nextSnapshot.session?.dryRun);
  briefInput.value = nextSnapshot.session?.brief || "";
  updateComposerChrome();
  renderSidebar();
  renderInspector();
  renderView();
}

async function refreshSnapshot(loader) {
  setStatus("loading", "loading");
  try {
    const nextSnapshot = await loader();
    if (nextSnapshot) {
      applySnapshot(nextSnapshot);
      setStatus("ready", "idle");
    }
  } catch (error) {
    appendFeed("error", "Falha ao carregar workspace", error instanceof Error ? error.message : String(error));
    setStatus("error", "error");
    if (!snapshot) setLauncherVisible(true);
  }
}

navButtons.forEach((button) => {
  button.addEventListener("click", () => {
    currentView = button.dataset.view;
    renderView();
  });
});

toggleLeftPanelButton.addEventListener("click", () => {
  updateLayoutState((current) => ({ ...current, focus: false, leftCollapsed: !current.leftCollapsed }));
});

collapseLeftRailButton.addEventListener("click", () => {
  updateLayoutState((current) => ({ ...current, focus: false, leftCollapsed: !current.leftCollapsed }));
});

toggleRightPanelButton.addEventListener("click", () => {
  updateLayoutState((current) => ({ ...current, focus: false, rightCollapsed: !current.rightCollapsed }));
});

collapseRightInspectorButton.addEventListener("click", () => {
  updateLayoutState((current) => ({ ...current, focus: false, rightCollapsed: !current.rightCollapsed }));
});

focusChatButton.addEventListener("click", () => {
  updateLayoutState((current) => ({ ...current, focus: !current.focus }));
});

routeButtons.forEach((button) => {
  button.addEventListener("click", () => setStage(button.dataset.stage));
});

clearFeedButton.addEventListener("click", () => {
  feed.innerHTML = "";
  appendFeed("system", "Thread limpa", "A sessao e o workspace foram preservados.");
});

providerButton.addEventListener("click", () => openModal("provider"));
modelButton.addEventListener("click", () => openModal("model"));
settingsButton.addEventListener("click", () => { currentView = "providers"; renderView(); openModal("provider"); });
effortButton.addEventListener("click", cycleEffort);
connectProviderFromModels.addEventListener("click", () => openModal("provider"));
providerSearch.addEventListener("input", renderProviderModal);
modelSearch.addEventListener("input", renderModelModal);
modalBackdrop.addEventListener("click", (event) => {
  if (event.target === modalBackdrop) closeModal();
});
document.querySelectorAll("[data-close-modal]").forEach((button) => {
  button.addEventListener("click", closeModal);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !modalBackdrop.hidden) closeModal();
});

providerSelect.addEventListener("change", () => { renderModels(""); void persistComposerState(); renderInspector(); updateComposerChrome(); });
squadSelect.addEventListener("change", () => { void persistComposerState(); updateComposerChrome(); });
modelSelect.addEventListener("change", () => { void persistComposerState(); updateComposerChrome(); });
stageSelect.addEventListener("change", () => { void persistComposerState(); updateComposerChrome(); });
effortSelect.addEventListener("change", () => { void persistComposerState(); updateComposerChrome(); });
workflowInput.addEventListener("input", () => { void persistComposerState(); updateComposerChrome(); });
skillsInput.addEventListener("input", () => { void persistComposerState(); });
dryRunInput.addEventListener("change", () => { void persistComposerState(); updateComposerChrome(); });
briefInput.addEventListener("input", () => { void persistComposerState(); updateComposerChrome(); });
briefInput.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    runButton.click();
  }
});

chooseFolderButton.addEventListener("click", async () => {
  await refreshSnapshot(() => window.softwareFactoryDesktop.chooseFolder());
});

launcherChooseFolder.addEventListener("click", async () => {
  await refreshSnapshot(() => window.softwareFactoryDesktop.chooseFolder());
});

launcherClearHistory.addEventListener("click", () => {
  sessionHistory = [];
  storageKeys.forEach((key) => localStorage.removeItem(key));
  renderLauncherRecents();
});

refreshWorkspaceButton.addEventListener("click", async () => {
  if (!snapshot) return;
  await refreshSnapshot(() => window.softwareFactoryDesktop.refreshWorkspace(snapshot.workspace));
});

runDoctorButton.addEventListener("click", async () => {
  if (!snapshot) return;
  setStatus("doctor", "loading");
  try {
    const result = await window.softwareFactoryDesktop.doctor({ workspace: snapshot.workspace, provider: providerSelect.value });
    appendFeed("system", `Doctor ${providerSelect.value}`, result);
    recordSession({
      id: `doctor-${Date.now()}`,
      timestamp: new Date().toISOString(),
      workspace: snapshot.workspace,
      squad: squadSelect.value,
      provider: providerSelect.value,
      stage: "doctor",
      workflowName: workflowInput.value.trim(),
      model: modelSelect.value,
      effort: effortSelect.value,
      brief: briefInput.value.trim(),
      focusSkills: parseSkillInput(skillsInput.value),
      dryRun: dryRunInput.checked,
    });
    await persistComposerState();
    setStatus("ready", "idle");
    renderSidebar();
  } catch (error) {
    appendFeed("error", "Doctor falhou", error instanceof Error ? error.message : String(error));
    setStatus("error", "error");
  }
});

runButton.addEventListener("click", async () => {
  if (!snapshot) return;
  const brief = briefInput.value.trim();
  if (!brief) {
    appendFeed("error", "Brief obrigatorio", "Digite o objetivo da rodada antes de executar.");
    return;
  }

  setRunning(true);
  setStatus("running", "active");
  appendFeed("user", workflowInput.value || "execução", brief);

  const stage = stageSelect.value;
  const mode = stage === "review" ? "review" : stage === "autonomy" ? "autonomy" : "full-run";
  const focusSkills = parseSkillInput(skillsInput.value);

  try {
    const result = await window.softwareFactoryDesktop.run({
      workspace: snapshot.workspace,
      squad: squadSelect.value,
      provider: providerSelect.value,
      model: modelSelect.value,
      stage,
      mode,
      effort: effortSelect.value,
      workflowName: workflowInput.value.trim(),
      dryRun: dryRunInput.checked,
      brief,
      focusSkills,
    });

    appendFeed("result", `Run ${result.runId}`, result);
    recordSession({
      id: result.runId || `run-${Date.now()}`,
      timestamp: new Date().toISOString(),
      workspace: snapshot.workspace,
      squad: squadSelect.value,
      provider: providerSelect.value,
      stage,
      workflowName: workflowInput.value.trim(),
      model: modelSelect.value,
      effort: effortSelect.value,
      brief,
      focusSkills,
      dryRun: dryRunInput.checked,
    });
    await persistComposerState();
    briefInput.value = "";
    await refreshSnapshot(() => window.softwareFactoryDesktop.refreshWorkspace(snapshot.workspace));
    setStatus("ready", "idle");
  } catch (error) {
    appendFeed("error", "Execução falhou", error instanceof Error ? error.message : String(error));
    setStatus("error", "error");
  } finally {
    setRunning(false);
  }
});

if (!desktopApi) {
  appendFeed("error", "Bridge do desktop indisponivel", "A API preload do Electron nao foi carregada. Reinicie o app ou reinstale o launcher.");
  setStatus("bridge-error", "error");
  throw new Error("softwareFactoryDesktop bridge unavailable");
}

applyLayoutState();
renderLauncherRecents();
appendFeed("system", "SquadsCli Desktop", "Carregando workspace e preparando a shell visual de execução.");
await refreshSnapshot(() => desktopApi.getBootstrap());
