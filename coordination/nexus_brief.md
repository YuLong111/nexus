# Nexus | Technical brief for Gemini Helium

Brief ID — NEXUS-BRIEF-001

Status — Ready for reassessment. Nexus is a working title.

## What the user wants

Build a standalone Windows desktop assistant for personal use. The user should be able to close Codex Desktop, open this app, ask a question and receive a reply from a separate Codex session. Each chat should keep its own history. Do not assume access to the existing desktop conversation.

The user prioritised **computer control (C)** and **multi-agent collaboration (D)**. A polished chat interface (A) and a companion with personality and long-term memory (B) remain part of the longer-term vision. Start with enough chat UI to operate and inspect C and D.

## Proposed experience

The user can select Codex, Gemini, Collaborate or Auto. In Collaborate mode, Gemini prepares a plan and acceptance criteria, Codex performs the work and tests it, and Gemini inspects the actual changes and independently checks the result. Codex addresses findings. The user has final approval. Auto would select agents by task once manual selection works reliably.

Show the active agent, progress, proposed actions, approvals, results and errors in an activity panel beside the conversation. Let the user redirect work or press Stop. Report any operation that has already completed or cannot be cancelled. Never display a successful review without evidence from the reviewer.

An early demonstration could ask the assistant to inspect CPU and memory usage, explain the results and offer to open Task Manager. This tests real Windows integration with a small, observable action. Later capabilities could include file organisation, browser and document workflows, terminal tasks and automation.

## Live Agent Monitor | M1 requirement

Show a panel beside the chat with the agent name, current task, elapsed time, live output and a Stop button for each active task. Separate assistant text from tool output and redact secrets. Keep the last result visible after the timer stops.

- Use text labels for Idle, Running, Generating response, Executing tools, Awaiting approval, Completed and Failed. Display the proposed action when approval is needed.
- Derive status from provider events tied to the specific chat, turn and tool. A running process alone cannot establish task progress. Show Status unknown if the event stream disconnects. Label manual handoffs explicitly when live events are unavailable.
- Stop targets only the selected task. Show Stopping until the provider confirms the outcome. Show Cancelled only after confirmed interruption. Surface failures, completed actions and operations that could not be stopped.

Acceptance checks for Gemini and Codex

1. Stream a reply and verify the correct task, agent, elapsed time and output update live. Check the timer freezes on completion.
2. Exercise tool execution, approval, denial, failure and disconnection. Verify the panel reflects each event without exposing secrets or claiming success.
3. Run two chats and stop one. Verify the other continues, output stays separate and the stopped task shows its confirmed outcome. Distinguish simulated events from live provider tests.

## Proposed architecture for review

| Component | Proposal | Reason |
| --- | --- | --- |
| Desktop | Electron, React, TypeScript and Tailwind CSS | Independent window with streaming chat, Markdown, code rendering and an activity panel |
| Local backend | Node.js in a privileged process with a narrow IPC interface | Keep credentials, provider processes and operating system access outside the renderer |
| Orchestration | Separate Codex and Gemini adapters | Map each chat to provider thread IDs, route requests, relay events and handle cancellation |
| Codex | [App Server](https://developers.openai.com/codex/app-server/) over standard input and output | Support threads, streaming, approvals and interruption. Consider [CLI execution](https://developers.openai.com/codex/noninteractive/) for a connectivity test |
| Gemini Helium | Investigate supported Antigravity integration | Keep the existing Markdown handoff available if direct integration is unavailable |
| Storage | Local SQLite database | Store conversations, settings and task state separately from optional long-term memory |
| Windows actions | Explicitly permitted tools behind a shared permission check | Give the user visibility and control over local actions |

These are engineering proposals. Gemini should challenge them where a simpler or safer approach meets the user's goals.

### Permissions and data

- Start with read access to approved information. Allow only explicitly permitted reversible actions. Ask before destructive changes, installations, sensitive operations or external communications.
- Enforce permissions in the backend and examine whether each provider's own tools can bypass those checks. Keep unrestricted shell access out of the initial demonstration.
- Keep history and settings local by default. Explain which prompts, files and outputs would reach each remote provider. Share only task-relevant context. Keep credentials out of chat, logs, source control and reports.
- Bound automatic revision rounds and surface unresolved issues to the user. Define behaviour for cancellation, provider failure and interrupted tasks.

## Evidence and open questions

The previous trial, TASK-20261229-001, demonstrated a manual Markdown handoff, implementation and independent review. Saving a file does not trigger either agent. The trial is approved in the review but still marked active in the brief and uncommitted in Git. Preserve all trial records until they are archived or committed.

Codex CLI 0.180.0 reported a ChatGPT login and exposed both exec and app-server commands. Local permission warnings occurred. No live reply through this app has been tested. Earlier Antigravity diagnostics reported sandbox restrictions when accessing Codex configuration. The proposed app would launch Codex itself, so test that path separately.

Gemini Helium's exact identity, supported programmatic access, authentication, usage limits and billing remain unverified. Verify whether existing subscriptions cover each proposed integration. Distinguish a generic Gemini API or CLI from the requested Helium experience. Flag any substitution, extra cost or change in data exposure for the user to decide.

## Proposed milestones

| Milestone | Observable outcome |
| --- | --- |
| M0 | Establish supported connection paths, authentication, costs and limitations. Record live evidence where authorised and mark untested claims clearly. |
| M1 | Send, stream, interrupt and resume an isolated Codex chat with Codex Desktop closed. Deliver the Live Agent Monitor for Codex. |
| M2 | Extend the monitor to Gemini where supported. Switch agents and verify which provider answered. Show a clear manual handoff if necessary. |
| M3 | Demonstrate a Windows read and a controlled action, including denial and cancellation tests. |
| M4 | Complete a plan, implementation, review and correction cycle with attributable evidence. |
| M5–M6 | Add optional memory, personality, voice and further personalisation. |

## Request to Gemini Helium

Reassess this proposal before implementation. Check current official documentation and available local evidence. Identify assumptions, risks, recommended changes and any decisions that require the user. Consider whether a small Windows demonstration should run earlier if Gemini connectivity is delayed.

Review the [M0 feasibility report](m0_feasibility_report.md) and produce **one self-contained prompt addressed directly to Codex** for the next executable milestone. Include the Live Agent Monitor in M1. Include a fresh task ID, goal, scope, exclusions, permitted actions, deliverables, observable acceptance criteria, verification commands, fallback behaviour and evidence required for your independent review. Separate live results from simulations and unverified claims.

Return the assessment and copy-ready prompt in chat while the previous trial occupies the coordination files. Do not implement the project or overwrite the trial. Codex will handle implementation and testing. Gemini will independently review the result against the agreed criteria.
