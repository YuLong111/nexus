Task ID — TASK-20261231-M2M3-001

# Nexus M2 + M3 · Tryable Windows prototype

**STATIC_LOCAL** This is the implementation record requested in the combined prompt. The M1 and earlier coordination records, including the trial implementation report, remain unchanged. Independent review is reserved for Gemini.

## 30-second user try-it checklist

**MANUAL_USER_TEST** From the repository root run `powershell -File nexus/start.ps1 -Open` or double-click `nexus/Start Nexus.cmd`. Keep the console open. The default address is `http://127.0.0.1:4317`. Use `-Port 0` for a free port.

1. **MANUAL_USER_TEST** Click **Check CPU & RAM**. Check for a timestamp and the Local Windows Tool label.
2. **MANUAL_USER_TEST** Choose **Open Task Manager**, then **Deny**. Try again with **Approve** only if you want the real window. Close it yourself afterwards.
3. **MANUAL_USER_TEST** Send Codex a short question. Switch to Gemini, create a brief, inspect the included context and copy it if appropriate. Attach a pasted review before starting another task in that chat.
4. **MANUAL_USER_TEST** Press Ctrl+C to stop. Relaunch to see saved results. Select Codex and resume its thread in the monitor to continue a previous live chat.

## Changes

| Evidence | Files under `nexus/` | Change |
| --- | --- | --- |
| STATIC_LOCAL | `server.mjs`, `protocol.mjs` | Strict per-route request fields, lazy live connection, separate selected agent and actual provider, redacted Markdown handoff, timestamped manual reply, routing and approval isolation. Streaming saves are coalesced. |
| STATIC_LOCAL | `store.mjs`, `data/.gitignore` | Atomic local JSON replacement, redacted allowlisted fields, inert restoration, no stored approvals, warnings on invalid data and failed saves. A new data-directory ignore rule protects runtime files. The root ignore file is unchanged. |
| STATIC_LOCAL | `tools.mjs` | Two fixed Windows actions, injected runners, CIM sample validation, single-use Task Manager gate and honest handling of Stop during and after dispatch. |
| STATIC_LOCAL | `public/index.html`, `public/app.js`, `public/styles.css` | Agent and tool controls, review form, labels, history, approval cards, desktop and mobile monitor. |
| STATIC_LOCAL | `start.ps1`, `Start Nexus.cmd`, `README.md` | Foreground launcher, optional browser open, double-click entry point, temporary sessions, practice instructions and data boundaries. |
| STATIC_LOCAL | `test/run_tests.mjs`, `test/prototype_tests.mjs` | Existing nine groups retained and six groups added. The original `test/fake_app_server.mjs` and `redact.mjs` were reused. |

## Offline suite

**SIMULATED_TEST** Exit 0, 15 of 15 groups passed. Tests used in-memory or disposable storage and fake or injected runners. Exact stdout follows.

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
```

## Host evidence

**LIVE_VERIFIED** Read-only Windows CIM through the shared tool gate. Final command exited 0. Exact output follows.

```powershell
& "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" --input-type=module -e "import {createToolTurn} from './nexus/tools.mjs'; const t=createToolTurn('inspect_system_health',()=>{if(!t.active){const s=t.snapshot();console.log(s.tools||s.error);if(s.status!=='Completed')process.exitCode=1;}});t.start();"
```

```text
CPU load: 15.0%
RAM used: 9.72 GiB
RAM free: 5.91 GiB
RAM total: 15.63 GiB
Sampled: 2026-12-31T18:41:13.583Z
```

**LIVE_VERIFIED** An earlier invocation exited 1 with `CIM: CPU load is unavailable.` The final implementation checks for null processor samples and falls back to the formatted Windows aggregate counter. Missing or invalid values still fail if no valid measurement is available. A genuine zero is accepted. The direct probe and browser read were separate samples.

**LIVE_VERIFIED** The live Codex regression command exited 0. It used the signed-in CLI, requested read-only replies, and checked two distinct threads, confirmed interruption and recall after explicit resume in the running server. Exact redacted output follows.

```powershell
& "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" nexus/test/run_tests.mjs --live
```

```text
PASS A: Completed, exact reply, 6 deltas, frozen 2199 ms
PASS B: Completed, exact reply, 3 deltas, frozen 2476 ms
PASS Distinct threads and isolated output
PASS B interrupt confirmed by turn/completed interrupted
PASS resume A: Completed, exact reply, 6 deltas, frozen 1316 ms
Trace: initialize > initialize:response > initialized > thread/start > configWarning > remoteControl/status/changed > thread/start:response > thread/started > warning > mcpServer/startupStatus/updated > mcpServer/startupStatus/updated > turn/start > turn/start:response > mcpServer/startupStatus/updated > thread/status/changed > turn/started > account/updated > mcpServer/startupStatus/updated > item/started > item/completed > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed > thread/start > thread/start:response > warning > thread/started > mcpServer/startupStatus/updated > mcpServer/startupStatus/updated > mcpServer/startupStatus/updated > turn/start > turn/start:response > thread/status/changed > turn/started > item/started > item/completed > mcpServer/startupStatus/updated > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed > turn/start > turn/start:response > thread/status/changed > turn/started > turn/interrupt > item/started > item/completed > turn/interrupt:response > thread/status/changed > turn/completed:interrupted > thread/resume > deprecationNotice > thread/resume:response > thread/tokenUsage/updated > thread/goal/cleared > turn/start > turn/start:response > thread/status/changed > turn/started > item/started > item/completed > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed
```

**STATIC_LOCAL** The adapter requests a read-only sandbox and no escalation in live mode, disables Codex shell, unified execution, computer use, plugins, memories and multi-agent features for its child, and declines unexpected live approval requests. Windows actions are independent of Codex. The live trace contains startup, warning and deprecation notices. Their payloads were not logged. The settings do not establish that every independently configured MCP integration is absent.

### Launcher and browser checks

**SIMULATED_TEST** The first launcher command below printed `http://127.0.0.1:4317`. In the browser at 1280 × 720 and 390 × 844, the simulated health result stayed in the tool lane. A manual brief included recent context, survived reload, copied successfully, and accepted an explicitly synthetic reply with timestamp. The simulated mobile approval showed the exact tool name. Stop after simulated approval preserved Completed and displayed “Already launched — cannot recall”. Switching back to Codex streamed a simulated reply. The console returned no errors or warnings.

**LIVE_VERIFIED** The second command printed `http://127.0.0.1:56188`. The live browser health read showed CPU 0.0%, RAM 10.14 GiB used, 5.49 GiB free and 15.63 GiB total at 2026-12-31T18:43:16.882Z. The Task Manager request waited for approval and was denied. No real launch was performed. The browser console returned no errors or warnings. Both foreground preview commands were intentionally stopped with Ctrl+C, with shell exit 1 on interruption. Browser tests opened the printed URLs directly.

```powershell
powershell -File nexus/start.ps1 -Fake -Temporary
powershell -File nexus/start.ps1 -Port 0 -Temporary
```

**LIVE_VERIFIED** Host cleanup check exited 0. Both counts were zero.

```powershell
$nexus = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'nexus[/\\](server|test[/\\]run_tests)\.mjs|test[/\\]fake_app_server\.mjs' }; "Nexus Node processes: $(@($nexus).Count)"; "Listeners on 4317 and 56188: $(@(Get-NetTCPConnection -LocalPort 4317,56188 -State Listen -ErrorAction SilentlyContinue).Count)"
```

## Subagent Cross-Examination Summary

**STATIC_LOCAL** Four subagents worked in overlapping waves. Routing implemented manual handoff and storage, Windows implemented the gate and CIM probe, frontend implemented the chat and monitor, and verification added API and persistence tests. The lead integrated the server, launchers, documentation and browser checks. A final read-only challenge covered all four roles after integration.

**SIMULATED_TEST** The reviewers exercised incorrect chat, turn and approval IDs, replay, extra fields, pending actions across restart, Stop before and during dispatch, failed launches and post-launch honesty. A single accepted action reached the injected runner once. Stored snapshots and SSE were checked with synthetic markers. The frontend and router agreed on selected agent versus original provider. Corrections included a duplicate SVG ID, composer resizing after switching agents, approval visibility and a warning before archiving an unanswered brief. The Windows checks prompted the CPU fallback. No outstanding blocking mismatch was identified within the tested scope.

## Limits

- **MANUAL_USER_TEST** Real Task Manager GUI launch, the double-click wrapper and automatic default-browser opening are left for interactive testing. Spawn confirmation only means launch started.
- **UNVERIFIED / BLOCKED** Codex Desktop independence was not tested with Desktop closed. The live resume test used the same server lifetime. Cross-restart history was verified with the simulator. Live Codex thread availability after restart depends on the CLI.
- **UNVERIFIED / BLOCKED** No direct Gemini Helium connectivity. The user controls external sharing. A pasted response is a manual record with no verification of authorship.
- **STATIC_LOCAL** Local programs can read and operate the loopback API. Approval correlation protects against mismatched and stale actions, not other software on a trusted host. Storage is plaintext. Pattern masking can miss secrets or alter benign content. Do not enter sensitive material. Separate normal and simulated saves are intended for one server per mode. A new task archives an unanswered brief.

## Syntax and scope

**STATIC_LOCAL** Bundled Node v24.22.1 and PowerShell syntax checks exited 0. No packages installed, no node_modules, no changes to PATH, login or global configuration, no commits or pushes. No excluded files were edited. The 17 ordered hashes outside Nexus in the comparison below matched the pre-build list. The ignored `others/` tree was left untouched. Runtime JSON files are ignored and were absent at handoff.

```powershell
$node = "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
& $node --version
OK app.js
OK fake_app_server.mjs
OK prototype_tests.mjs
OK run_tests.mjs
OK protocol.mjs
OK redact.mjs
OK server.mjs
OK store.mjs
OK tools.mjs
False
OK start.ps1
$errors = $null; $tokens = $null; $null = [Management.Automation.Language.Parser]::ParseFile((Resolve-Path nexus/start.ps1).Path, [ref]$tokens, [ref]$errors); if ($errors.Count) { throw $errors[0].Message }; 'OK start.ps1'
Get-ChildItem -LiteralPath coordination,test,gemini_prompt,gemini_feedback,codex_feedback,AGENTS.md,GEMINI.md,README.md,Gemini-Codex.md,.gitignore,.gitattributes -File -Recurse -Force | Where-Object Name -ne 'm2m3_report.md' | Sort-Object FullName | Get-FileHash | Select-Object -ExpandProperty Hash
git check-ignore nexus/data/state.json nexus/data/simulated.json
Get-ChildItem nexus/data -Force | Select-Object -ExpandProperty Name
```

**STATIC_LOCAL** Final Git status, exit 0. The three previously modified coordination files and untracked M1 files, trial and prompts predate this run.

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
?? coordination/nexus_brief.md
?? gemini_prompt/TASK-20261231-M1-001_prompt.md
?? gemini_prompt/TASK-20261231-M2M3-001_prompt.md
?? nexus/README.md
?? "nexus/Start Nexus.cmd"
?? nexus/data/.gitignore
?? nexus/protocol.mjs
?? nexus/public/app.js
?? nexus/public/index.html
?? nexus/public/styles.css
?? nexus/redact.mjs
?? nexus/server.mjs
?? nexus/start.ps1
?? nexus/store.mjs
?? nexus/test/fake_app_server.mjs
?? nexus/test/prototype_tests.mjs
?? nexus/test/run_tests.mjs
?? nexus/tools.mjs
?? test/primes_under_100.py
```

**STATIC_LOCAL** Whitespace check returned exit 1 for the new report compared with the null device. No whitespace diagnostics.

```powershell
git diff --no-index --check -- /dev/null coordination/m2m3_report.md
```
