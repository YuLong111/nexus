# Implementation report

## NTF-001 · Nexus M5.2

Task ID — NTF-001

### Pre-implementation audit

| Area | M5.1 finding |
| --- | --- |
| Existing | The server stores Chat and Workspace histories, a single shared opt-in memory field and tone, and inherited project instructions. Group context uses excerpts from recent turns. |
| Partial | Plan sign-in retains opaque registrations for multiple accounts with one active grant. GPT and Gemini are fixed participant slots. The Gemini slot can be simulated. The existing app permits separately billed keys, including automatic selection of a Gemini environment key. |
| Missing | Reusable agents, scoped and individually assigned memory, separate personality presets, account-specific agent restrictions, file management and external task discovery. |
| Provider dependent | Sign-in grants inference only. It does not import ChatGPT history, personality or memory. External tasks require a separate supported read interface. The installed CLI has no cloud subcommand. |

### Implementation and scope

The user requested this successor to M5.1 directly. The unrelated primes brief below is unchanged. I copied the available backlog into the locally ignored `codex_feedback/nexus_technical_feedback_001.md` and recorded the user's clarification of #004. The original material ended before the file section.

| Area | Files and outcome |
| --- | --- |
| #001 Task monitoring | `nexus/monitor.mjs`, `server.mjs`, `public/tasks.js` list Nexus work and optionally poll the 50 most recent matching local Codex threads. Explicit selection returns limited latest-turn events and changed paths. Live status and the last recorded result are distinct. External actions never resume or interrupt tasks. |
| #002 Chat | `public/index.html`, `app.js`, `chat.js`, `library.js`, `ui.js`, `messages.js`, `next.css` add bubbles, timestamps, dates, identity, themes, density, reactions, message menus, selection and confirmed deletion, quote links, forwarding and retry drafts, pins, bookmarks, unread indicators, search, basic Markdown, code and table display. An in-flight new chat no longer steals selection after a switch. |
| #003 Profiles and groups | `studio.mjs`, `group.mjs`, `store.mjs`, `public/studio.js`, `public/routing.js` implement reusable agents, styles and scoped, expiring or temporary notes. Explicit grants govern per-agent retrieval. Replies influenced by notes stay out of automatic shared context. Group membership, order, mute, observers, multi-mentions, review, supervisor, execution limits and group cancellation are available. State versions 1 and 2 migrate to version 3 on save. |
| #003 Authentication and reliability | `plan.mjs`, `providers.mjs`, `protocol.mjs`, `redact.mjs`, `server.mjs` remove API-key inference and ambient key selection. Workspace verifies ChatGPT authentication. Multiple explicitly authorized ChatGPT registrations can be connected and assigned. Per-discussion grants do not switch mid-turn. Reported usage exhaustion pauses that registration. Streaming progress resets the idle deadline. Missing completion stays visibly incomplete, partial text is retained and continuing requires an explicit send. Full-state stream updates are batched during generation. |
| #004 Local files | `public/documents.js`, `public/files.js` provide browser-mediated files and directories, local creation, editing, Save as, download, selection-to-draft, code block and conversation export and a file-generation draft. No general path, shell, or model-controlled file API. Browser handles stay in the tab. |
| Tests and instructions | `test/group_tests.mjs`, `test/library_tests.mjs`, `test/plan_tests.mjs`, `test/next_tests.mjs`, `test/run_tests.mjs` cover the revised account and transport boundaries and new features. `nexus/README.md` describes the controls, limitations and launchers. |

### Verification

- Checked `coordination/current_task.md` and `git status --short` before editing. No package installation, commits, unrelated coordination edits or changes under `others/`.
- Bundled Node v24.22.1 ran `node nexus/test/run_tests.mjs` with 41 passing checks. These include simulated grants for two registrations, one signed out during an active request in the cancellation test, missing-account rejection, quota handling, idle and stalled streams, redaction, authorization and privacy, persistence, task scoping, and conflict-aware local file saves. A temporary Markdown export matched the expected bytes on disk.
- Ran `node --check` over all JS and MJS files, the PowerShell parser on `nexus/start.ps1`, and `git diff --no-index --check` over 41 non-private Nexus files. All passed. Git printed line-ending notices.
- Ran `powershell -File nexus/start.ps1 -Fake -Port 0 -Temporary` and `powershell -File nexus/start.ps1 -Port 0 -Temporary`. Inspected desktop and 390 × 844 phone layouts, private note assignment, simulated replies, custom member setup, dual simulated mentions, Markdown export preview, editing and adding text to a draft. No provider inference, real login or Windows tool launch. Both temporary servers were stopped and their listeners were absent. File hash comparison confirmed the existing Nexus data files were unchanged.
- Read-only Node checks of the installed Codex app-server verified ChatGPT authentication mode, 50 local thread summaries and a latest-turn status. No thread was started or resumed. Only counts, flags and status categories were retained. The [Codex app-server documentation](https://developers.openai.com/codex/app-server) describes the protocol.

### Limitations

- Live multi-account sign-in and inference were tested with synthetic grants only. ChatGPT grants must be renewed after restarting Nexus. A provider's remaining allowance, account-specific tier and credit-sharing controls cannot be independently verified here. Keep app credit access off in [Usage settings](https://chatgpt.com/settings/usage) per [OpenAI plan sharing guidance](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites). Gemini stays simulated in Chat and manual in Workspace.
- Local monitoring cannot guarantee the status of a different process. Cloud, web, GitHub, cross-machine account aggregation, remote control, raw logs, patch review and progress percentages are unavailable. Notifications are in-tab.
- The browser session expired during the download-event check. No matching sample was confirmed in the standard download location. Native picker permissions, real folder selection and browser-managed downloads remain unverified. Write logic was exercised with handle doubles and a temporary disk adapter. Native directory writes require compatible browser support. Editing is limited to UTF-8 text/code up to 2 MB. Binary preview/download support is limited. No rich document authoring or automatic model access to files.
- Edits, regeneration and continuation prepare new drafts. Replies link to the original turn. Markdown is a safe subset. No full thread tree or stored media gallery. All tabs share a local readable library. Memory controls limit prompt construction, not access by the local user. Historical text and manual quotes can still contain sensitive information. Groups allow up to eight members and two rounds.
- The legacy 90-second deadline is a plausible explanation for the original interruption. No original session trace was examined. Independent review remains with Gemini.

### Previous trial

Task ID — TASK-20261229-001

## Changes by file

- `test/primes_under_100.py` checks divisors through the integer square root and prints the primes on one line under the main guard.
- `coordination/implementation_report.md` records the implementation and verification.

## Checks

| Criterion | Command or method | Result and evidence |
| --- | --- | --- |
| Placement and dependencies | Inspected `test/primes_under_100.py` | Only imports `isqrt` from the standard library module `math`. |
| Interpreter | `py -0p` and `py -3 test/primes_under_100.py` | The launcher found no registered Python. Located the existing Codex runtime under `$HOME\.cache\codex-runtimes` and confirmed Python 3.12.14 with `& $python --version`. |
| Output | `& $python -B test/primes_under_100.py` | Exit code 0. PowerShell string comparison matched all 25 expected values exactly. |
| Scope | `git status --short` and `git status --short -uall` | Only the pre-existing task brief change, this report and the new script appeared. |
| Whitespace | `git diff --check -- coordination/implementation_report.md` | Passed. |

Expected and observed output

```text
2 3 5 7 11 13 17 19 23 29 31 37 41 43 47 53 59 61 67 71 73 79 83 89 97
```

## Limitations and open questions

Runtime verification used the bundled interpreter directly. No installations were needed. No open questions.

---

## Nexus handoff

Task ID — NEXUS-BRIEF-001

Created `coordination/nexus_brief.md` for Gemini's reassessment and prompt drafting. Appended this entry while preserving the trial report above.

Checks passed with PowerShell `Get-Content` and string assertions for priorities, milestone and handoff instructions, `git diff --no-index --check -- /dev/null coordination/nexus_brief.md` for whitespace, and `git status --short -uall` for scope. Documentation only. Provider connectivity, costs and Windows actions remain untested.

## Live Agent Monitor requirement

Task ID — NEXUS-BRIEF-002

Updated `coordination/nexus_brief.md` with M1 monitoring, M2 Gemini coverage and acceptance checks. Directed Gemini to the existing M0 report. Documentation only. No runtime UI exists yet.

Checks passed with PowerShell content assertions, `Test-Path` for the M0 link, `git diff --check` for this report, `git diff --no-index --check` for the untracked brief and `git status --short -uall` for scope.
