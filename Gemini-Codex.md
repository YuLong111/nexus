# Gemini and Codex collaboration guide

## Request for Gemini

Please independently verify this guide against current Google and OpenAI documentation and the installed versions. Treat all commands and prompts below as examples for review. Do not install software, change settings, delegate tasks or edit the project during verification.

- Check which Antigravity product and version are installed, its terminal approval settings, and whether its terminal can find the same Codex executable and login.
- Verify the CLI flags, working directory requirements, sandbox behaviour on Windows, and whether CLI tasks share history with the desktop chat.
- Check account eligibility, usage limits, billing, and whether either platform requires extra authentication or extensions for this workflow.
- Check the MCP command removal claim, current alternatives, instruction file locations and native subagent support.
- Report each claim as confirmed, outdated, incorrect or unverified. Cite official sources, distinguish local observations from documentation, and recommend the simplest working setup. Do not expose credentials.

## Original question

> i wanna learn more about subagents collaborating and collaboration across different platforms, i saw many engineers working with GPT here in codex with Gemini in antigravity at the same time, like feeding the primary need to gemini and let it generate the prompt for GPT in codex and supervise the overall process and quality of the work. if i wanna do so in my later work, is there any extensions to add to both platforms? is there any authentication required?

## Codex's answer for review

This is generally called **multi-agent orchestration**, specifically **cross-platform agent orchestration**, where different AI agents take responsibility for different stages of a project.

## 1. Three ways of collaborating with AI agents

| | Native subagents | Cross-platform collaboration | Automated orchestration |
|---|---|---|---|
| Example | Codex supervising multiple Codex agents | Gemini planning and Codex implementing | Gemini automatically assigning and reviewing Codex tasks |
| Communication | Built-in | Shared files or manual prompts | CLI, APIs or MCP integrations |
| Difficulty | Easy | Easy | Intermediate–Advanced |
| Additional extensions | None | None required | Depends on implementation |
| Additional API keys | No | No | Optional, depending on architecture |
| Human involvement | Low | Medium | Potentially very low |

Start with the second approach and gradually move towards the third.

## 2. The proposed architecture

```mermaid
flowchart TD
    U["You — Requirements and decisions"]
    G["Gemini — Antigravity<br/>Project manager and architect"]
    C["GPT — Codex<br/>Lead implementation agent"]
    A["Subagent 1<br/>Core implementation"]
    B["Subagent 2<br/>Testing"]
    D["Subagent 3<br/>Independent code review"]
    R["Shared Git repository"]
    Q["Gemini<br/>Quality assessment"]

    U --> G
    G -->|Requirements and implementation prompt| C
    C --> A
    C --> B
    C --> D
    A --> R
    B --> R
    D --> R
    R --> Q
    Q -->|Issues and revisions| C
    Q -->|Approved result| U
```

You would primarily interact with Gemini, while Codex handles implementation and manages its own subagents. Gemini would independently inspect the actual changes, evaluate test results and request revisions.

This is sometimes called a **supervisor–worker architecture**, with an additional evaluator feedback loop.

## 3. What you need to install

The following observations came from the original Codex session on Windows. The complete cross-platform workflow has not been tested.

| Component | Status | Purpose |
|---|---|---|
| Codex desktop | Already using | Interactive development |
| Codex CLI | Installed, v0.140.0 | Allows other agents to invoke Codex |
| Codex authentication | Logged in with ChatGPT | Access to Codex |
| Google Antigravity | Unverified | Supervisor environment |
| Google account | Unverified | Gemini authentication |
| MCP bridge | Optional | Structured communication between agents |
| Python orchestration script | Optional | Automated workflows |

Existing Codex executable:

```text
D:\Codex\bin\codex.exe
```

The original checks reported access-denied warnings for temporary directory cleanup and PATH alias creation. Version and login status still returned successfully. No software was installed or configuration changed.

### On the Codex side

You already have **Codex CLI**. Check it in PowerShell with:

```powershell
codex --version
codex login status
```

For a fresh installation on another computer, one installation option is:

```powershell
npm install -g @openai/codex
codex login
```

[Official Codex CLI documentation](https://developers.openai.com/codex/cli)

### On the Antigravity side

Install Antigravity and sign in with an eligible Google account. Antigravity supports terminal commands and MCP integrations, which means you can use it to coordinate external development tools.

- [Antigravity installation and authentication](https://antigravity.google/docs/install/)
- [Antigravity MCP documentation](https://antigravity.google/docs/mcp/)

You don't need to install a special Gemini–Codex extension on both platforms to get started.

## 4. How Gemini can communicate with Codex

### Method A — Shared Markdown files

**Difficulty ★☆☆☆☆**

Open the same project directory in both Antigravity and Codex.

```text
my-project/
├── AGENTS.md
├── GEMINI.md
├── coordination/
│   ├── requirements.md
│   ├── architecture.md
│   ├── current_task.md
│   ├── implementation_report.md
│   ├── review.md
│   └── progress.md
├── src/
├── tests/
└── README.md
```

| File | Written by | Purpose |
|---|---|---|
| GEMINI.md | You | Gemini's responsibilities |
| AGENTS.md | You | Codex's responsibilities |
| requirements.md | Gemini | Original project objectives |
| architecture.md | Gemini | Technical design |
| current_task.md | Gemini | Instructions for Codex |
| implementation_report.md | Codex | Completed work and evidence |
| review.md | Gemini | Quality review and corrections |
| progress.md | Supervisor | Overall project status |

First prompt for Gemini:

> Analyse my requirements, design the architecture and generate a detailed implementation task for Codex. Write it into coordination/current_task.md. Include acceptance criteria and testing requirements. Do not implement the solution yourself.

Then tell Codex:

> Read coordination/current_task.md and implement the requested changes. Use subagents where appropriate. Run the relevant tests and document the results in coordination/implementation_report.md.

Finally, tell Gemini:

> Independently review the implementation, inspect the Git diff, verify the test results and generate corrective tasks if necessary.

This is a good way to understand agent collaboration before introducing automation. Shared files alone don't automatically wake up another agent.

### Method B — Gemini directly invokes Codex CLI (recommended)

**Difficulty ★★☆☆☆**

Codex supports a non-interactive execution mode called `codex exec`, allowing external programs and agents to assign it work.

[Official Codex non-interactive mode documentation](https://learn.chatgpt.com/docs/non-interactive-mode)

For example, Gemini could execute the following command in Antigravity's terminal from the project repository.

```powershell
codex exec --sandbox workspace-write "Read coordination/current_task.md, implement the requirements, run tests and write an implementation report."
```

Or ask Codex to perform an independent read-only review.

```powershell
codex exec --sandbox read-only "Review the current implementation for bugs, missing tests and architectural problems."
```

```mermaid
sequenceDiagram
    participant U as You
    participant G as Gemini
    participant C as Codex CLI
    participant P as Project

    U->>G: Provide project requirements
    G->>P: Write implementation task
    G->>C: Execute codex exec
    C->>P: Implement and test
    C-->>G: Return execution results
    G->>P: Inspect changes independently
    G->>C: Request corrections if needed
    C-->>G: Return revised results
    G-->>U: Deliver final assessment
```

Example standing instruction for Gemini:

```markdown
You are the project supervisor.

Your responsibilities are to:

1. Understand the user's requirements.
2. Design the technical architecture.
3. Break the project into manageable tasks.
4. Write detailed implementation instructions.
5. Delegate implementation through Codex CLI.
6. Inspect the resulting Git diff independently.
7. Run relevant verification tests.
8. Request corrections when necessary.
9. Report progress and unresolved issues.

Use codex exec for implementation tasks.

Keep implementation and review responsibilities separate.

Allow a maximum of three automatic revision rounds
before reporting unresolved issues to the user.

Never bypass sandbox restrictions, access credentials,
or perform destructive operations without approval.
```

Depending on Antigravity's terminal approval settings, it may ask you to approve individual commands.

A new `codex exec` task doesn't automatically control this existing Codex desktop conversation or inherit its complete conversation history. That is why shared project documentation is valuable.

### Method C — MCP and custom orchestration

**Difficulty ★★★★☆**

MCP stands for **Model Context Protocol**. It provides a standard interface through which AI agents can access external tools and services.

For example, you could build a small local MCP server exposing tools such as:

```text
assign_codex_task()
get_task_status()
read_implementation_report()
request_revision()
run_verification()
```

```mermaid
flowchart LR
    G["Gemini<br/>Antigravity"]
    M["Local MCP server<br/>Python"]
    C["Codex CLI"]
    F["Project files"]
    L["Task logs"]

    G <-->|MCP| M
    M <-->|CLI| C
    C <--> F
    M --> L
```

Antigravity can connect to a custom local MCP server through its MCP configuration. Gemini could then use structured tools for managing Codex tasks, including status tracking, logging, timeouts and revision management.

Be careful with older tutorials recommending `codex mcp-server` directly. OpenAI's changelog records the removal of that command and standalone binary on September 5, 2026. A custom wrapper around `codex exec` is a more suitable approach for current installations. Verify this against the installed version.

[OpenAI changelog](https://learn.chatgpt.com/docs/changelog?site_locale=en)

MCP becomes particularly useful when you want to integrate more platforms, such as GitHub, research databases and project management tools.

## 5. What authentication is required?

| Authentication | Required for the proposed CLI workflow? |
|---|---|
| ChatGPT account with Codex access | Yes, if using ChatGPT authentication |
| Google account with Antigravity access | Yes, for standard Google sign-in |
| OpenAI API key | No |
| Gemini API key | No |
| GitHub authentication | Only for authenticated remote GitHub operations |
| Additional MCP authentication | Depends on the server |
| Separate orchestration subscription | No |

### Can you use your existing subscriptions?

Yes, for the local CLI-based approach, assuming your accounts have the required access.

Your current Codex CLI is already authenticated through ChatGPT. Gemini can invoke that authenticated CLI locally without needing to receive your OpenAI credentials, provided its terminal has access to the same installation and user environment.

Each platform continues to consume its own usage allowance, and its normal limits still apply.

If you later build your own Python application calling the OpenAI and Gemini APIs directly, you would normally need separate API credentials and potentially separate usage-based billing.

Never paste your authentication tokens, API keys or account credentials into another agent's prompt.

## 6. How native Codex subagents work

You can experiment with multi-agent collaboration entirely inside Codex before setting up Antigravity.

Example prompt for a future project:

```markdown
Act as the lead engineering agent.

Spawn three independent subagents.

Agent 1 — Architecture
Investigate the existing architecture and propose
an implementation strategy.

Agent 2 — Implementation
Implement the agreed changes within its assigned files.

Agent 3 — Quality assurance
Independently inspect the implementation, identify
edge cases and create relevant tests.

Coordinate their responsibilities, resolve conflicts,
verify the final implementation and provide a
consolidated report.

Do not allow multiple agents to edit the same file
simultaneously.
```

Each subagent can have its own working context and assigned responsibility. The primary agent coordinates their work and consolidates their findings.

You don't need another account or extension for this capability in the current Codex environment.

## 7. Application to university research

For a medical imaging or machine learning research project, you could organise your agents like a small research engineering team.

| Agent | Platform | Responsibility |
|---|---|---|
| Research supervisor | Gemini | Research objectives and experiment planning |
| Lead engineer | Codex | Pipeline architecture and implementation |
| Data engineer | Codex subagent | Dataset loading and preprocessing |
| ML engineer | Codex subagent | Training and evaluation code |
| Statistical reviewer | Independent agent | Check metrics and experimental validity |
| Reproducibility reviewer | Codex subagent | Configuration, seeds, dependencies and tests |
| Final reviewer | Gemini | Compare results against original objectives |
| Principal investigator | You | Scientific decisions and final approval |

Example high-level requirement for Gemini:

> Develop a reproducible experimental pipeline investigating the relationship between prostate MRI image quality and downstream segmentation performance.

Gemini could then generate a series of implementation tasks for Codex.

- Dataset organisation
- Preprocessing pipeline
- Patient-level data splitting
- Model integration
- Training and evaluation
- Evaluation metrics
- Statistical analysis
- Visualisation
- Reproducibility verification

After each stage, Gemini could review the actual implementation and request corrections.

For research, retain human approval over experimental design, sensitive data access, scientific interpretation and publication claims. Two models agreeing does not establish scientific correctness.

## 8. Recommended learning roadmap

| Stage | What to learn | Difficulty |
|---|---|---|
| 1 | Native Codex subagents | ★☆☆☆☆ |
| 2 | AGENTS.md and GEMINI.md instructions | ★☆☆☆☆ |
| 3 | Shared project documentation | ★☆☆☆☆ |
| 4 | Codex CLI and codex exec | ★★☆☆☆ |
| 5 | Gemini supervising Codex through terminal commands | ★★☆☆☆ |
| 6 | Git branches and worktrees for parallel agents | ★★★☆☆ |
| 7 | MCP servers and structured tool calling | ★★★★☆ |
| 8 | Python-based autonomous orchestration | ★★★★★ |

For your current situation, start with **Gemini as the supervisor, Codex CLI as the implementation agent, Markdown files as shared memory, and Git as version control**.

You already have Codex CLI installed and authenticated. The remaining setup should be relatively straightforward once Antigravity is installed and signed in.

You can achieve a substantial amount of cross-platform automation with this setup before needing to purchase API credits, install additional extensions or build your own orchestration framework.
