# PRD: SquadsCli Visual Screens

## 1. Introduction / Overview

SquadsCli is an agent-squad orchestration product for terminal, desktop, HTTP API, MCP clients, and a future richer visual cockpit. It turns a workspace into an AI delivery operating system: the user selects a squad, selects the provider/model, gives a prompt, and SquadsCli coordinates agents, workflow stages, artifacts, memory, reviews, and verification.

This PRD defines how SquadsCli should be represented in visual screens. The goal is to guide the creation of desktop/web interfaces that make the CLI power understandable, visible, and usable without requiring the user to memorize commands.

The visual product must feel like an agent-native workbench similar in clarity to OpenCode/Codex: prompt-first, provider/model explicit, artifact-driven, and always showing what will run next.

## 2. Product Definition

SquadsCli is a multi-agent execution layer with these core concepts:

- Squad: a named group of agents, skills, workflow instructions, and memory.
- Provider: the AI runtime used to execute prompts, such as OpenCode, Codex, Claude, OpenAI-compatible, or Gemini.
- Model: the selected model or provider default used by the next execution.
- Workflow: a named delivery thread, such as onboarding, checkout, dashboard, or bugfix.
- Stage: the current delivery phase: `full-run`, `prd`, `techspec`, `tasks`, `review`, or `autonomy`.
- Artifact: generated files such as PRD, Tech Spec, Tasks, Review, prompt, response, and run metadata.
- Memory: persistent context and learnings from previous runs.
- Run: one execution of a prompt through a squad/provider/model/stage combination.
- MCP: a machine-readable interface so external agent clients can call SquadsCli tools.

## 3. Goals

- Make provider and model selection obvious before every run.
- Make the prompt the central interaction, not a hidden form field.
- Let users understand the active squad, stage, provider, model, workflow, memory, and run mode at a glance.
- Let users create visual screens from a natural-language brief using a squad workflow.
- Make generated artifacts inspectable and reusable.
- Support both technical users who like CLI precision and non-technical users who need clear visual controls.
- Keep the interface safe: show dry-run/live mode, workspace, provider readiness, and output paths before execution.

## 4. Non-Goals

- This PRD does not define a full no-code website builder.
- This PRD does not replace the CLI; it creates visual surfaces over the same runtime.
- This PRD does not require real-time collaborative editing.
- This PRD does not require visual drag-and-drop layout editing in the first version.
- This PRD does not define billing, team permissions, or cloud-hosted account management.
- This PRD does not require generating production frontend code without review artifacts.

## 5. Target Users

- Founder / product owner: wants to describe a product screen and get a structured plan, UX direction, and implementation artifacts.
- Developer: wants to run squads with explicit provider/model/stage controls and inspect generated artifacts.
- Designer / UX reviewer: wants to see visual screen proposals, prompts, reviews, and iteration history.
- AI power user: wants a desktop app similar to OpenCode, with prompt-first flow and strong context visibility.
- Automation user: wants to connect SquadsCli to MCP/API flows while still having visual inspection.

## 6. Core Visual Experience

The default visual interface should have three zones:

- Left session rail: workspace identity, navigation, recent sessions, and quick actions.
- Center prompt workspace: AI connection, prompt composer, stage presets, execution controls, and chat/run output.
- Right context panel: selected view details, artifacts, providers, workflows, memory, runs, and inspector content.

The center must remain the primary surface. Side panels support context but must not compete with the prompt.

## 7. Visual Screens Required

### Screen 1: Workspace Launcher

Purpose: let the user open a workspace safely.

Required elements:

- Workspace folder picker.
- Last opened workspaces.
- Status if workspace has SquadsCli config.
- Button to create or initialize missing config.
- Short explanation: "Choose a workspace where squads, artifacts, and memory will live."

### Screen 2: Main Prompt Workspace

Purpose: run a squad from a natural-language prompt.

Required elements:

- Current workspace name/path.
- Active squad.
- Active provider.
- Active model.
- Active stage.
- Dry-run/live mode.
- Prompt textarea.
- Stage preset buttons: Build, Plan, Spec, Tasks, Review, Auto.
- Run button.
- Recent output thread with user prompts, system messages, errors, and run results.
- Clear visible keyboard shortcut hint for submit.

### Screen 3: AI Configuration Panel

Purpose: make provider/model connection impossible to miss.

Required elements:

- Large Provider select.
- Large Model select.
- Effort select.
- Provider readiness text.
- Current provider binary/command status.
- Button: Connect provider.
- Button: Browse models.
- If provider is not ready, show what is missing: binary, API key, env var, or command template.

### Screen 4: Provider Connector Modal

Purpose: select and diagnose available providers.

Required elements:

- Search providers.
- Provider list grouped or sorted by ready/not ready.
- For each provider: name, description, status, active model, kind, command binary.
- Action to select provider.
- Action to run doctor for that provider.
- Clear warning for not-ready providers.

### Screen 5: Model Selector Modal

Purpose: choose the exact model for the next run.

Required elements:

- Search models.
- Models grouped by provider.
- Auto/default option.
- Active model badge.
- Suggested models.
- Selecting a model from another provider also switches the provider.

### Screen 6: Squads View

Purpose: show and manage available squads.

Required elements:

- List of squads with code, name, icon, description, and skills.
- Active squad indicator.
- View details action.
- Create squad action.
- Show agents and pipeline for a squad.
- Explain what a squad controls: agents, skills, memory, pipeline, output behavior.

### Screen 7: Workflows View

Purpose: continue existing delivery threads.

Required elements:

- List workflows by name.
- Current stage.
- Last updated time.
- Next action.
- Status summary.
- Click to load workflow into composer.
- Artifact shortcuts for PRD, Tech Spec, Tasks, Review.

### Screen 8: Runs View

Purpose: inspect execution history.

Required elements:

- Run list with run id, workflow, stage, provider, model, status, timestamp.
- Click to restore run settings into composer.
- Link to prompt and response artifacts.
- Error display when a run failed.

### Screen 9: Artifact Viewer

Purpose: inspect generated files without leaving the app.

Required elements:

- Artifact type tabs: PRD, Tech Spec, Tasks, Review, Prompt, Response, Memory.
- Markdown rendering.
- Raw file path.
- Copy content action.
- Open file action.
- Regenerate/re-run from artifact context.

### Screen 10: Visual Screen Creation Flow

Purpose: use SquadsCli to create visual UI screens from a prompt.

Required elements:

- Brief field: what screen should be created.
- Product context field: target user, product, goal.
- Visual intent selector: dashboard, landing page, app shell, form, onboarding, settings, data view, marketing section.
- Design constraints: brand colors, accessibility, responsive targets, existing design system.
- Output target: PRD only, wireframe spec, implementation tasks, frontend code, review.
- Required stage path: PRD -> Tech Spec -> Tasks -> Build -> Review.
- Artifact preview after each stage.

## 8. User Stories

### US-001: Open Workspace

**Description:** As a user, I want to select a workspace visually so that SquadsCli runs in the correct project folder.

**Acceptance Criteria:**

- [ ] User can open a folder picker.
- [ ] Selected workspace path is visible in the UI.
- [ ] Last workspace is restored on app reopen.
- [ ] If workspace loading fails, a clear error appears in the output thread.
- [ ] Typecheck passes.
- [ ] Verify in browser/Electron using desktop visual check.

### US-002: Select Provider Before Run

**Description:** As a user, I want provider selection visible before running a prompt so that I know which AI runtime will execute.

**Acceptance Criteria:**

- [ ] Main composer shows a Provider select without opening advanced settings.
- [ ] Selected provider persists across app reloads.
- [ ] Provider readiness is visible next to the control.
- [ ] Not-ready providers show a warning and still remain inspectable.
- [ ] Typecheck passes.
- [ ] Verify in browser/Electron using desktop visual check.

### US-003: Select Model Before Run

**Description:** As a user, I want to choose the model visually so that the next run uses the intended AI model.

**Acceptance Criteria:**

- [ ] Main composer shows a Model select without opening advanced settings.
- [ ] `auto` option is available and clearly explained.
- [ ] Suggested models appear for the active provider.
- [ ] Selected model is included in the run request.
- [ ] Typecheck passes.
- [ ] Verify in browser/Electron using desktop visual check.

### US-004: Browse Providers in a Connector Modal

**Description:** As a user, I want a provider connector modal so that I can see all available runtimes and diagnose setup issues.

**Acceptance Criteria:**

- [ ] Modal opens from a visible Connect provider button.
- [ ] Modal lists all providers from the backend snapshot.
- [ ] Each provider shows ready/not ready, active model, kind, and binary.
- [ ] User can search providers.
- [ ] Selecting a provider updates the composer.
- [ ] Typecheck passes.
- [ ] Verify in browser/Electron using desktop visual check.

### US-005: Browse Models by Provider

**Description:** As a user, I want a model browser grouped by provider so that I can intentionally choose the best model.

**Acceptance Criteria:**

- [ ] Modal opens from a visible Browse models button.
- [ ] Models are grouped by provider.
- [ ] Active provider group is visually highlighted.
- [ ] Selecting a model from a different provider switches provider and model together.
- [ ] Typecheck passes.
- [ ] Verify in browser/Electron using desktop visual check.

### US-006: Create a Visual Screen Brief

**Description:** As a product user, I want to describe a visual screen so that the squad can turn it into PRD, specs, tasks, and implementation output.

**Acceptance Criteria:**

- [ ] User can enter a screen brief in the prompt.
- [ ] User can select screen type or visual intent.
- [ ] Run creates or updates a workflow with artifacts.
- [ ] Output thread shows the generated artifact paths.
- [ ] Typecheck passes.
- [ ] Verify in browser/Electron using desktop visual check.

### US-007: Inspect Visual Artifacts

**Description:** As a developer/designer, I want generated artifacts visible in the app so that I can review the screen creation process.

**Acceptance Criteria:**

- [ ] Artifact viewer lists PRD, Tech Spec, Tasks, Review, Prompt, Response, and Memory when available.
- [ ] Markdown artifacts render in readable format.
- [ ] Raw path is visible for each artifact.
- [ ] User can copy content.
- [ ] Typecheck passes.
- [ ] Verify in browser/Electron using desktop visual check.

### US-008: Review and Iterate on a Screen

**Description:** As a user, I want to review generated screen output and request changes so that the visual result improves over iterations.

**Acceptance Criteria:**

- [ ] User can load a previous workflow/run into the composer.
- [ ] Prompt includes previous workflow context automatically.
- [ ] Review stage can be run from a visible preset.
- [ ] Fix stage or follow-up prompt creates a new run tied to the same workflow.
- [ ] Typecheck passes.
- [ ] Verify in browser/Electron using desktop visual check.

## 9. Functional Requirements

- FR-1: The system must show the active workspace in every primary visual surface.
- FR-2: The system must show active squad, provider, model, stage, workflow, effort, and dry-run/live mode before execution.
- FR-3: The system must provide first-class visible controls for provider and model selection in the composer.
- FR-4: The system must provide a provider connector modal with search and readiness metadata.
- FR-5: The system must provide a model selector modal grouped by provider.
- FR-6: The system must persist composer state across app restarts.
- FR-7: The system must allow a user to restore a previous run/session into the composer.
- FR-8: The system must allow users to browse workflows and load one into the composer.
- FR-9: The system must display run results in a chronological output thread.
- FR-10: The system must summarize run results with workflow, stage, provider, model, run id, prompt path, response path, and status when available.
- FR-11: The system must expose visual screen creation as a guided flow using the existing squad workflow stages.
- FR-12: The system must support dry-run mode for safe previews.
- FR-13: The system must show errors inline without losing composer state.
- FR-14: The system must support responsive desktop layouts and allow side panels to collapse.
- FR-15: The system must not allow hidden critical configuration for provider/model in advanced-only drawers.

## 10. Design Requirements

- DR-1: The visual language should be dark, focused, technical, and prompt-first.
- DR-2: The interface should feel like an agent-native IDE/workbench, not a generic SaaS dashboard.
- DR-3: Provider and model controls must be visually stronger than secondary settings.
- DR-4: Primary action must be obvious: write prompt, confirm AI config, run.
- DR-5: Side panels must be useful but visually quieter than the composer.
- DR-6: Status text must be plain and specific: `connected`, `needs setup`, `auto uses provider default`, `dry-run`, `live`.
- DR-7: Empty states must explain the next action.
- DR-8: Error states must be actionable.
- DR-9: The app must be usable at common desktop widths and degrade cleanly on narrow widths.

## 11. Technical Considerations

- The desktop app currently uses Electron with `apps/desktop/main.mjs`, `preload.cjs`, and renderer files under `apps/desktop/src/`.
- Backend data comes from existing command functions: providers, models, squads, workflows, recent runs, and config.
- The renderer must preserve current DOM IDs used by `app.js` when possible.
- Provider/model selection must write to the same session state used by CLI and desktop runs.
- Provider readiness should come from `runProvidersCommand`.
- Model lists should come from `runModelsCommand`.
- Visual screen creation should use existing run stages before introducing new runtime primitives.
- Browser/Electron visual verification is required for all UI stories.

## 12. Success Metrics

- User can identify active provider and model within 3 seconds of opening the app.
- User can change provider in 2 clicks or fewer.
- User can change model in 2 clicks or fewer when suggestions exist.
- User can start a visual screen creation workflow in under 60 seconds from app launch.
- Failed provider setup is understandable without reading logs.
- At least 90% of generated screen workflows produce inspectable artifacts with visible paths.
- No regression in CLI commands, build, or test suite.

## 13. Screen Creation Workflow Example

Input prompt:

```text
Crie uma tela de dashboard financeiro para pequenas empresas, com cards de KPIs, gráfico de fluxo de caixa, lista de transações recentes e área de alertas.
```

Expected visual workflow:

- User selects squad: `software-factory` or a design-focused squad.
- User selects provider: `opencode`, `codex`, `claude`, or another ready provider.
- User selects model: explicit model or `auto`.
- User selects stage: `prd` for requirements or `full-run` for end-to-end.
- SquadsCli generates artifacts.
- User opens artifact viewer.
- User runs `review` stage for quality and UX risks.
- User asks a follow-up prompt for changes.

## 14. Open Questions

- Should visual screen creation get its own stage, such as `screen`, or remain a `full-run` workflow with focused prompt instructions?
- Should SquadsCli integrate directly with Pencil/Figma-like design files, or only generate specs and frontend code first?
- Should generated screen previews run inside the desktop app, or open in an external browser/dev server?
- Should provider credentials be editable in the UI, or should the UI only diagnose env/config and point to docs?
- Should visual screen templates be squad-level assets under `squads/<code>/templates/`?

## 15. Implementation Notes For First Iteration

- Prioritize the desktop app before the web cockpit.
- Keep the center composer as the source of truth.
- Do not add a full design editor in iteration one.
- Build artifact viewing before attempting live preview generation.
- Keep provider/model UI explicit and visible at all times.
- Use existing runtime commands rather than adding a new execution engine.
