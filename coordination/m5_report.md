Task ID — TASK-20261231-M5-001

# Nexus prototype through M5

**STATIC_LOCAL** The user requested continuation through M5 with the earlier working criteria while Antigravity is unavailable. This report follows the previous Nexus prompt’s instruction to preserve the existing coordination files. The earlier active trial in `current_task.md` and its implementation report remain intact. This is the implementation team's evidence. Independent Gemini review remains open.

## 30-second user try-it checklist

1. **MANUAL_USER_TEST** Double-click `nexus/Try Nexus Demo.cmd` and look for **Simulated**. Choose **Debate a trade-off** and send. Verify two replies per model. Try `@Gemini` for just the next turn.
2. **MANUAL_USER_TEST** Use **…** to move a chat into Trash and restore it. Create a project, add a folder, and open a new conversation there. Use **Personalization** to set a style and opt into memory if desired.
3. **MANUAL_USER_TEST** Switch to **Workspace → Collaborate** for the guided example in [the quickstart](../nexus/README.md). Use **My own input** while Gemini is unavailable. Check the decision screen before downloading any record.
4. **MANUAL_USER_TEST** Press Ctrl+C to stop. For real connections launch `nexus/Start Nexus.cmd`. Workspace uses the installed Codex CLI. In Chat, open **Connect models** to configure provider keys for this session. Each send can make one to four API calls depending on style. The recipient preview shows the plan.

## Scope and implementation

| Evidence | Files under `nexus/` | Result |
| --- | --- | --- |
| STATIC_LOCAL | `library.mjs`, `store.mjs`, `server.mjs` | Separate Chat and Workspace history, shared projects, nested folders, inherited instructions, pin, rename, move, archive, recoverable Trash, restore and isolated branches. Existing v1 data loads as Workspace and upgrades on the next saved change. Same-directory writes check for stale data. |
| STATIC_LOCAL | `public/index.html`, `public/app.js`, `public/library.js`, `public/library.css`, `public/styles.css`, `public/mark.svg` | Page navigation, project tree, conversation menus, search, drag and drop, keyboard shortcut, mobile sidebar, Markdown and JSON downloads. |
| STATIC_LOCAL | `group.mjs`, `providers.mjs`, `public/chat.js`, `public/chat.css` | Independent text Chat. GPT or Gemini alone, parallel, sequential, discussion, debate and consensus with bounded rounds, one-turn mentions, streaming, Stop, explicit call counts and setup checks. Chat-only tone and opt-in user-written memory. |
| STATIC_LOCAL | `protocol.mjs`, `public/collaborate.js`, `public/collaborate.css` | A single guided Workspace cycle for text deliverables. The operator supplies or pastes a plan and review. Two explicit sends request a Codex draft and correction. Findings require evidence. Reviewer source is recorded. A human can save the decision as a local text file. |
| STATIC_LOCAL | `redact.mjs`, `tools.mjs`, `protocol.mjs`, `server.mjs` | Common credential masking, removal of the three Chat key variables from child environments, loopback-only API, strict request shapes, correlated Windows approvals and a latest-snapshot queue for slow event readers. No generic shell, file or URL execution endpoint. |
| STATIC_LOCAL | `Try Nexus Demo.cmd`, `README.md`, `test/*.mjs` | One-click simulated launch, documentation, regression suite and scripted welcome exercise. Existing normal launcher and PowerShell switches remain available. |

## Subagent Cross-Examination Summary

**STATIC_LOCAL** Four specialist subagents contributed across overlapping passes, with at most three active alongside the lead. The lead integrated the code, wrote the Chat UI, personalization and additional tests, checked both launch modes and resolved findings.

| Role | Contribution and challenge | Resolution |
| --- | --- | --- |
| Library | Built organization, persistence and migrations. Cross-checked the provider code and detected masking of setup errors. | Reworded setup errors while retaining masking. Tested migration, stale writes, nested instructions and recovery. |
| Navigation | Built the sidebar, conversation actions and guided Workspace cycle. Checked the interface contract for user-authored versus pasted replies and stage recovery. | Added source attribution to requests, persistence, transcript, monitor and exports. Kept each provider send explicit. |
| Group | Built provider adapters and discussion logic. Challenged the Workspace branch retry and a project deletion race during chat creation. | Reset a rejected first thread binding, preserved the recap for retry and validated project membership immediately before insertion. |
| Security and verification | Checked routing, handoff draft isolation and event delivery. Identified one-off mention carryover, shared branch draft identifiers and slow-reader disconnects. | Separated selected and effective recipients, regenerated the branch tip identifier and coalesced snapshots. Verified recipient restoration after reload and a history over 1 MB. |

**SIMULATED_TEST** The final implementation-team checks passed across the original nine M1 groups and the additional tests below. Negative cases include unexpected command data, wrong or replayed approval IDs, denied and cancelled launches, incomplete streams, missing keys, provider failure, interrupted turns and corrupted saves. No real Task Manager launch was performed.

**UNVERIFIED / BLOCKED** No claim of independent Gemini review or live group-provider success is made. The tests used mocks for the new API integrations. The user’s next trial can proceed with the local simulator or real Workspace Codex.

## Offline regression evidence

**SIMULATED_TEST** Exit 0. All 1 groups passed. The test runner uses temporary directories and synthetic fixtures. Exact output follows.

```powershell
& "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" nexus/test/run_tests.mjs
```

```text
PASS Loopback, origin guard, handshake and Idle
PASS Running, streaming deltas, live elapsed time and frozen Completed result
PASS Resume, history, early turn/started and stale turn, item and approval rejection
PASS Command, file and permissions approvals, denials and stale approval IDs
PASS Failed result preserves output, error and elapsed time
PASS Every SSE frame masks synthetic tokens, split keys, Bearer, email, password and cookies
PASS Concurrent chat and tool isolation, scoped Stop, Stopping and confirmed Cancelled
PASS Interrupt acknowledgement and inProgress cannot override a completed turn
PASS Provider exit shows Status unknown, preserves the other chat and allows a fresh chat
PASS HTTP host, origin, CSP, static files, strict tool names and request fields
PASS Agent switching, original attribution, private manual brief and timestamped pasted reply
PASS CIM metrics, tool-only output, redacted errors, invalid readings and cancellation
PASS Task Manager requires matching chat, turn and approval, with Deny and Stop before launch
PASS Single-use launch approval, dispatch race, Stop after launch and spawn failure
PASS Redacted SSE and restart storage, frozen results, expired approvals and corrupt-state fallback
PASS Legacy migration, nested projects, inherited instructions, pinning and redacted saved titles
PASS Independent branch, Archive, Trash, restore, non-destructive folder removal and busy guards
PASS Chat branch keeps its project, mode and both replies across restart
PASS Four attributed Workspace steps, manual source checks, replay denial and restored evidence
PASS Fresh branch retry preserves the Codex recap after a rejected first turn
PASS Stale writers and unreadable history cannot overwrite prior saved data
PASS A slow event reader receives the final group result with over 1 MB of history
PASS Provider preflight, fixed endpoints, fragmented SSE, private settings and independent parallel replies
PASS Single-provider mentions, shared follow-up context, sequential turns, bounded discussion, debate and consensus
PASS Partial failure isolation, interrupted streams, correlated abort and frozen Stop with no further rounds
PASS Chat-only API, local reply persistence and no restored provider credentials
PASS Opt-in Chat memory, reply style, clearing notes and Workspace isolation
```

## Live evidence

**LIVE_VERIFIED** The signed-in Codex CLI answered read-only prompts in separate threads. Stop received a provider interruption event. Explicit resume worked in the same server lifetime. Exit 0. The trace records event names only.

```powershell
& "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" nexus/test/run_tests.mjs --live
```

```text
PASS A: Completed, exact reply, 7 deltas, frozen 2293 ms
PASS B: Completed, exact reply, 3 deltas, frozen 1717 ms
PASS Distinct threads and isolated output
PASS B interrupt confirmed by turn/completed interrupted
PASS resume A: Completed, exact reply, 7 deltas, frozen 1548 ms
Trace: initialize > initialize:response > initialized > thread/start > configWarning > remoteControl/status/changed > thread/start:response > thread/started > warning > mcpServer/startupStatus/updated > mcpServer/startupStatus/updated > turn/start > turn/start:response > mcpServer/startupStatus/updated > thread/status/changed > turn/started > account/updated > mcpServer/startupStatus/updated > item/started > item/completed > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed > thread/start > thread/start:response > thread/started > warning > mcpServer/startupStatus/updated > mcpServer/startupStatus/updated > mcpServer/startupStatus/updated > turn/start > turn/start:response > thread/status/changed > turn/started > item/started > item/completed > mcpServer/startupStatus/updated > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed > turn/start > turn/start:response > turn/interrupt > thread/status/changed > turn/started > item/started > item/completed > turn/interrupt:response > thread/status/changed > turn/completed:interrupted > thread/resume > deprecationNotice > thread/resume:response > thread/tokenUsage/updated > thread/goal/cleared > turn/start > turn/start:response > thread/status/changed > turn/started > item/started > item/completed > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed
```

**LIVE_VERIFIED** The live two-request cycle exercised a deliberately incomplete welcome note and a revised note on the same Codex thread. The test supplied a local plan and scripted feedback, then checked the actual returned text and all four saved turn views in memory. Exit 0.

```powershell
& "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" nexus/test/run_tests.mjs --cycle
```

```text
PASS Local plan attributed to user, live Codex draft contains the expected one-sentence fixture
PASS Local review brief contains both plan and actual draft, scripted finding attached as user input
PASS Same Codex thread returns exact two-sentence revision, four attributed steps retained
Trace: initialize > initialize:response > initialized > thread/start > configWarning > remoteControl/status/changed > thread/start:response > turn/start > thread/started > warning > mcpServer/startupStatus/updated > mcpServer/startupStatus/updated > turn/start:response > mcpServer/startupStatus/updated > thread/status/changed > turn/started > mcpServer/startupStatus/updated > account/updated > item/started > item/completed > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed > turn/start > turn/start:response > thread/status/changed > turn/started > item/started > item/completed > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed
```

**LIVE_VERIFIED** The read-only Windows CIM action through the shared tool gate exited 0. Exact output follows.

```powershell
& "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" --input-type=module -e "import {createToolTurn} from './nexus/tools.mjs'; const t=createToolTurn('inspect_system_health',()=>{if(!t.active){const s=t.snapshot();console.log(s.tools||s.error);if(s.status!=='Completed')process.exitCode=1;}});t.start();"
```

```text
CPU load: 26.0%
RAM used: 9.98 GiB
RAM free: 5.65 GiB
RAM total: 15.63 GiB
Sampled: 2026-12-31T19:10:33.440Z
```

## Launcher and browser checks

**LIVE_VERIFIED** Both launch modes bound to IPv4 loopback. The first command ran twice during development and printed ports 64904 and 60149. The second printed port 62903. The temporary sessions skipped the user's stored chats. Each foreground process was deliberately interrupted with Ctrl+C after inspection, resulting in PowerShell exit 1.

```powershell
powershell -File nexus/start.ps1 -Fake -Port 0 -Temporary
powershell -File nexus/start.ps1 -Port 0 -Temporary
```

**SIMULATED_TEST** The desktop browser trial created a project and nested folder, sent a two-round debate, branched the conversation, moved it to Trash and restored it. Mobile checks at 390 × 844 covered page switching, composing and Workspace. The second trial selected GPT, sent an `@everyone` message and verified GPT remained selected after reload. It enabled temporary memory and completed the manual welcome exercise through the decision screen. Both manual contributions appeared as the user's own notes. The browser reported no console warnings or errors during the final checks.

**LIVE_VERIFIED** The real-mode browser displayed separate GPT and Gemini connection fields and a no-key status for each. No credentials were entered and no Chat request was submitted. The launcher URLs were opened directly for testing.

**LIVE_VERIFIED** Host credential-presence and process checks exited 0. Only boolean flags and counts were returned.

```powershell
foreach ($n in 'OPENAI_API_KEY','GEMINI_API_KEY','GOOGLE_API_KEY') { "$n available=" + [bool][Environment]::GetEnvironmentVariable($n) }; $nexus = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'nexus[/\\](server|test[/\\]run_tests)\.mjs|test[/\\]fake_app_server\.mjs' }; "Nexus Node processes: $(@($nexus).Count)"; "Listeners on 64904, 60149 and 62903: $(@(Get-NetTCPConnection -LocalPort 64904,60149,62903 -State Listen -ErrorAction SilentlyContinue).Count)"
```

```text
OPENAI_API_KEY available=False
GEMINI_API_KEY available=False
GOOGLE_API_KEY available=False
Nexus Node processes: 0
Listeners on 64904, 60149 and 62903: 0
```

## Limits and data handling

- **UNVERIFIED / BLOCKED** The new GPT and Gemini APIs require credentials unavailable here. Model access, quota, billing and real streaming remain unverified. [OpenAI API billing is separate from ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform). See [Gemini API billing](https://ai.google.dev/gemini-api/docs/billing). The Google API is a separate integration from Antigravity or Helium.
- **STATIC_LOCAL** Chat shares bounded recent history, including earlier solo messages and other participants' replies, with the selected recipients. Project instructions and enabled preferences accompany requests. No Chat tools are defined. Stopping local streams cannot recall provider work. Settings overrides live in server memory. Environment defaults persist outside Nexus.
- **STATIC_LOCAL** History and user-entered memory are plaintext on this machine. Secret masking is best effort. Trash is reversible. Local processes can read or control this server, including its configured connections. Use a trusted machine and one server per mode. The stale-write check is not a multi-process lock.
- **STATIC_LOCAL** Workspace Codex uses read-only settings and disables the main tool paths. CLI warning, deprecation and MCP startup events appear in the trace. Their payloads were not retained. The test cannot establish the absence of every host integration. Workspace produces text and code in replies. No automatic file changes, automatic Helium reviewer, voice mode or autonomous agent selection were added.
- **UNVERIFIED / BLOCKED** A run with Desktop closed, live Codex thread availability across process restart, and direct Gemini Helium connectivity remain unchecked. The independent review is left to Gemini when available.
- **MANUAL_USER_TEST** The final file download, double-click browser auto-open and real Task Manager launch are user-facing checks. The decision is stored in the downloaded record only. Approve the Windows action only if the actual window is wanted.

## Static checks and hygiene

**STATIC_LOCAL** Syntax checks and dependency inventory exited 0. No packages, login changes, global configuration changes, commits or pushes were made.

```powershell
$node = "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"; & $node --version; Get-ChildItem -Path nexus -Recurse -File -Include *.mjs,*.js | Sort-Object FullName | ForEach-Object { & $node --check $_.FullName; if ($LASTEXITCODE -ne 0) { throw $_.Name }; "OK $($_.Name)" }; $errors = $null; $tokens = $null; $null = [Management.Automation.Language.Parser]::ParseFile((Resolve-Path nexus/start.ps1).Path, [ref]$tokens, [ref]$errors); if ($errors.Count) { throw $errors[0].Message }; 'OK start.ps1'; "node_modules count: $(@(Get-ChildItem -Path nexus -Recurse -Force -Directory -Filter node_modules).Count)"
```

```text
v24.22.1
OK group.mjs
OK library.mjs
OK protocol.mjs
OK providers.mjs
OK app.js
OK chat.js
OK collaborate.js
OK library.js
OK redact.mjs
OK server.mjs
OK store.mjs
OK fake_app_server.mjs
OK group_tests.mjs
OK library_tests.mjs
OK prototype_tests.mjs
OK run_tests.mjs
OK tools.mjs
OK start.ps1
node_modules count: 0
```

**STATIC_LOCAL** Before and after hash inventories matched for 18 pre-existing repository files in the protected scope and the existing normal Nexus history. The hash command exited 0. Hash values are omitted to avoid publishing fingerprints of private data. The `others/` directory was left alone.

```powershell
Get-ChildItem -LiteralPath coordination,test,gemini_prompt,gemini_feedback,codex_feedback,AGENTS.md,GEMINI.md,README.md,Gemini-Codex.md,.gitignore,.gitattributes -File -Recurse -Force | Where-Object Name -ne 'm5_report.md' | Sort-Object FullName | Get-FileHash | Select-Object -ExpandProperty Hash; Get-FileHash -LiteralPath nexus/data/state.json | Select-Object -ExpandProperty Hash
```

**STATIC_LOCAL** `git diff --check` exited 0. The per-file check exited 0 for 28 Nexus files. Git printed line-ending conversion notices for LF files and no whitespace errors.

```powershell
$files = Get-ChildItem -Path nexus -File -Recurse | Where-Object { $_.Directory.Name -ne 'data' -or $_.Name -eq '.gitignore' }; foreach ($file in $files) { $out = git diff --no-index --check -- /dev/null $file.FullName; if ($out -or $LASTEXITCODE -gt 1) { throw "$($file.Name) $out" } }; "Whitespace OK: $($files.Count) Nexus files"
```

**STATIC_LOCAL** The initial working tree already contained earlier trial edits and untracked Nexus work. The final inventory follows. Exit 0.

```powershell
git status --short -uall
```

```text
 M coordination/current_task.md
 M coordination/implementation_report.md
 M coordination/review.md
?? coordination/m0_feasibility_report.md
?? coordination/m1_report.md
?? coordination/m2m3_report.md
?? coordination/m5_report.md
?? coordination/nexus_brief.md
?? gemini_prompt/TASK-20261231-M1-001_prompt.md
?? gemini_prompt/TASK-20261231-M2M3-001_prompt.md
?? nexus/README.md
?? "nexus/Start Nexus.cmd"
?? "nexus/Try Nexus Demo.cmd"
?? nexus/data/.gitignore
?? nexus/group.mjs
?? nexus/library.mjs
?? nexus/protocol.mjs
?? nexus/providers.mjs
?? nexus/public/app.js
?? nexus/public/chat.css
?? nexus/public/chat.js
?? nexus/public/collaborate.css
?? nexus/public/collaborate.js
?? nexus/public/index.html
?? nexus/public/library.css
?? nexus/public/library.js
?? nexus/public/mark.svg
?? nexus/public/styles.css
?? nexus/redact.mjs
?? nexus/server.mjs
?? nexus/start.ps1
?? nexus/store.mjs
?? nexus/test/fake_app_server.mjs
?? nexus/test/group_tests.mjs
?? nexus/test/library_tests.mjs
?? nexus/test/prototype_tests.mjs
?? nexus/test/run_tests.mjs
?? nexus/tools.mjs
?? test/primes_under_100.py
```

**STATIC_LOCAL** `git diff --no-index --check -- /dev/null coordination/m5_report.md` returns 1 for the new file with no whitespace errors.
