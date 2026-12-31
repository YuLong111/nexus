Task ID — TASK-20261231-M1-001

# Nexus M1 · Codex stdio and Live Agent Monitor

## Scope

**STATIC_LOCAL** The M1 prompt in `gemini_prompt/` reserves the previous trial records, including `coordination/implementation_report.md`. This file is the separate implementation record for M1. The independent review is reserved for Gemini.

**STATIC_LOCAL** `nexus/server.mjs` serves the browser and routes chat actions. `protocol.mjs` handles stdio RPC and turn state. `redact.mjs` filters display text. `public/index.html`, `public/app.js` and `public/styles.css` provide the chat and monitor. `test/fake_app_server.mjs` is a scripted local peer. `test/run_tests.mjs` drives the checks. `nexus/README.md` covers startup, testing and privacy.

## Environment and protocol

**STATIC_LOCAL** From the repository root in PowerShell, the runtime and CLI identified themselves as `v24.22.1` and `codex-cli 0.180.0`. The retained M0 schema was in the host temp directory. The sandbox's own temp directory did not contain it. The correct directory contained 335 files totalling 4,324,425 bytes. The version and inventory commands exited 0.

```powershell
$node = "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
& $node --version
codex --version
$d = "$HOME\AppData\Local\Temp\nexus-m0-effa24ed5218a8"
Get-ChildItem -LiteralPath $d -Recurse -File | Measure-Object Length -Sum
```

**STATIC_LOCAL** The retained schema places initialization in `v1/`, turn and thread definitions in `v2/`, and approval request and response definitions at the top level. The field inventory below used those files (exit 0).

```powershell
Get-ChildItem -Path $d -Recurse -File |
  Where-Object BaseName -match '^(Initialize(Params|Response)|JSONRPC(Request|Response|Notification|Error)|Thread(Start|Resume)(Params|Response)|Turn((Started|Completed)Notification|(Start|Interrupt)(Params|Response))|Item(Started|Completed)Notification|AgentMessageDeltaNotification|CommandExecutionOutputDeltaNotification|(CommandExecution|FileChange|Permissions)RequestApproval(Params|Response)|ErrorNotification|ServerRequestResolvedNotification)$' |
  ForEach-Object { $s=Get-Content -LiteralPath $_.FullName -Raw | ConvertFrom-Json; "$($_.Directory.Name)/$($_.BaseName) [$($s.required)] $($s.properties.PSObject.Properties.Name)" };
foreach ($n in 'ClientRequest','ServerRequest','ClientNotification','ServerNotification') { $s=Get-Content "$d/$n.json" -Raw | ConvertFrom-Json; $s.oneOf |
  Where-Object {$_.properties.method.enum -match '^(initialize[d]?|turn/(start|started|completed|interrupt)|thread/(start|resume)|item/(started|completed|agentMessage/delta|commandExecution/outputDelta|.+/requestApproval)|error|serverRequest/resolved)$'} |
  ForEach-Object {"$n $($_.properties.method.enum) $($_.properties.params.'$ref') $($_.required)"} }
```

## Live verification

**LIVE_VERIFIED** One host PowerShell run of the bundled test driver exited 0. The driver used the Nexus HTTP API and observed SSE. The adapter spawned `codex app-server --listen stdio:// --disable multi_agent --disable multi_agent_v2 --disable memories --disable plugins` in `nexus/`. The prompts requested no tools or actions. Chat A returned a fresh random word. B had a different thread ID and returned only its own expected reply. The next turn on B was interrupted. A reproduced its earlier word after an explicit resume without the follow-up supplying it again. The driver compared final timers again after 100 ms. Exact redacted output follows. The trace keeps method names, response markers and terminal statuses only.

```powershell
& "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" nexus/test/run_tests.mjs --live
```

```text
PASS A: Completed, exact reply, 6 deltas, frozen 2653 ms
PASS B: Completed, exact reply, 3 deltas, frozen 1888 ms
PASS Distinct threads and isolated output
PASS B interrupt confirmed by turn/completed interrupted
PASS resume A: Completed, exact reply, 6 deltas, frozen 1346 ms
Trace: initialize > initialize:response > initialized > thread/start > configWarning > remoteControl/status/changed > thread/start:response > thread/started > warning > mcpServer/startupStatus/updated > mcpServer/startupStatus/updated > turn/start > turn/start:response > mcpServer/startupStatus/updated > thread/status/changed > turn/started > account/updated > mcpServer/startupStatus/updated > item/started > item/completed > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed > thread/start > thread/start:response > thread/started > warning > mcpServer/startupStatus/updated > mcpServer/startupStatus/updated > mcpServer/startupStatus/updated > turn/start > turn/start:response > thread/status/changed > turn/started > item/started > item/completed > mcpServer/startupStatus/updated > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed > turn/start > turn/start:response > thread/status/changed > turn/started > turn/interrupt > item/started > item/completed > turn/interrupt:response > thread/status/changed > turn/completed:interrupted > thread/resume > deprecationNotice > thread/resume:response > thread/tokenUsage/updated > thread/goal/cleared > turn/start > turn/start:response > thread/status/changed > turn/started > item/started > item/completed > item/started > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/agentMessage/delta > item/completed > thread/tokenUsage/updated > account/rateLimits/updated > thread/status/changed > turn/completed:completed
```

**LIVE_VERIFIED** Five host samples during this run each counted one Desktop process and one stdio server. The command exited 0. Desktop remained open. No process was closed to simulate independence.

```powershell
1..5 | ForEach-Object { $processes = Get-CimInstance Win32_Process -Filter "Name='codex.exe' OR Name='ChatGPT.exe'"; $processes | Group-Object -Property { if ($_.CommandLine -match 'app-server.+stdio://') {'stdio server'} elseif ($_.CommandLine -match 'app-server') {'other app server'} elseif ($_.CommandLine -match '--type=') {'app helper'} elseif ($_.ExecutablePath -match '\\app\\(Codex|ChatGPT).exe$') {'desktop'} elseif ($_.Name -ceq 'Codex.exe') {'possible desktop'} else {'other'} } | Select-Object Name,Count; Start-Sleep -Milliseconds 900 }
```

**UNVERIFIED / BLOCKED** A Desktop-closed run requires a separate shell after exiting Desktop. A later parent-process lookup returned no matching stdio process, so the OS ancestry was not captured. The test verifies resuming within one server lifetime, not restoring the chat list across a Nexus restart. No billing, upstream transport or complete context isolation claim is made. Live command, file and permissions approvals were not requested. The trace includes configuration, warning, MCP startup and deprecation events. Their payloads were excluded from evidence for privacy. Disabling plugins does not establish that all configured integrations were disabled.

## Simulated verification

**SIMULATED_TEST** Final bundled PowerShell invocation, exit 0. All nine groups passed. Exact stdout follows.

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
```

**SIMULATED_TEST** Browser check using `& $node nexus/server.mjs --fake --port 0`. The initial sandbox preview timed out from the browser and was stopped with Ctrl+C (shell exit -1073741510). The same host command opened the loopback page. The Simulated badge, Codex, manual Gemini handoff and idle monitor were visible. Approving the fake command displayed Completed and separated the assistant reply from the command output. Stop on a slow second chat displayed Cancelled at 00:02.5. Its prior output and frozen timer survived resume and reload. A simulated provider exit retained partial output and showed Status unknown. The fake provider loses its threads on exit. The expected Unknown thread message was visible in the monitor at 390 × 844. A fresh chat worked.

**SIMULATED_TEST** To distinguish browser stream loss from provider loss, the host preview was stopped with Ctrl+C during a fresh `/hold` task (shell exit 1). The browser reported disconnection and Status unknown, disabled Stop and retained both output lanes. Its timer remained at 00:06.0 on successive observations. Neither preview was left running.

## Subagent Cross-Examination Summary

**STATIC_LOCAL** Three parallel builders completed the adapter, UI and test roles. After integration each rechecked the others' assumptions. The adapter and test builders compared required fields and variants to the M0 schema. The UI builder checked timer states, action IDs, resume locking and disconnect feedback. The test builder compared the redacted live trace to this report. The parent checked field names, status transitions, both browser layouts, the simulated suite and repository scope. Gemini's independent review remains separate.

**SIMULATED_TEST** An additional in-memory Node check observed the offline test exchange and compared method names, required fields, types and enum values with the retained schema, including request and response correlation. No remaining mismatch was found across initialization, thread start and resume, turn start and interruption, item and turn notifications and three approval families. Command and file replies used `decision`. Permission replies used `permissions` with turn scope. Stale requests were rejected. An early check had to be corrected to consider variant fields as well as the common fields of `ThreadItem`. This was a targeted structure check, not a full JSON Schema conformance suite.

**SIMULATED_TEST** Earlier integration checks exposed a stale snapshot after resume, a write during shutdown, and gaps in secret matching. Fixes covered provider loss before turn acknowledgement, stale approvals, resume state, prefixed API keys, JWTs and whitespace-separated secrets. Additional in-memory Node checks passed for 21 synthetic masking cases and local HTTP guards (host, origin, media type, malformed JSON and asset allowlist). Browser checks led to fixes for SVG gradient visibility and mobile action feedback. The final offline tests followed the fixes. There was no second live run after these refinements.

**STATIC_LOCAL** Elapsed time starts when the provider returns the turn ID, excluding setup. The UI interpolates while active. An interrupt acknowledgement and an in-progress notification cannot decide the outcome. Real denial outcomes follow the provider's terminal event. The fake peer models denial as a failed turn. Redaction is pattern-based and applied to both outbound prompts and visible output. It may miss unfamiliar formats or mask benign content. Loopback clients on this machine share access. Use only on a trusted machine.

## Scope and hygiene

**STATIC_LOCAL** No packages were installed. No PATH, login or configuration changes, staging, commits or pushes were performed. All six syntax checks exited 0 and the dependency-directory check returned False. No excluded file was edited. Ordered baseline hashes of the 15 pre-existing files in the inventory below matched after the build (exit 0). The ignored `others/` tree was left untouched and excluded from inspection. The three modified coordination entries below and the pre-existing untracked trial, brief, M0 and prompt files were present at startup.

```powershell
Get-ChildItem nexus -Recurse -File -Include *.mjs,*.js | ForEach-Object { & $node --check $_.FullName; if ($LASTEXITCODE) { throw $_.Name }; "OK $($_.Name)" }; Test-Path nexus/node_modules
Get-ChildItem -LiteralPath coordination,test,gemini_prompt,gemini_feedback,codex_feedback,AGENTS.md,GEMINI.md,README.md,Gemini-Codex.md,.gitignore,.gitattributes -File -Recurse -Force | Where-Object Name -ne 'm1_report.md' | Sort-Object FullName | Get-FileHash | Select-Object -ExpandProperty Hash
git status --short -uall
```

**STATIC_LOCAL** Final Git status, exit 0.

```text
 M coordination/current_task.md
 M coordination/implementation_report.md
 M coordination/review.md
?? coordination/m0_feasibility_report.md
?? coordination/m1_report.md
?? coordination/nexus_brief.md
?? gemini_prompt/TASK-20261231-M1-001_prompt.md
?? nexus/README.md
?? nexus/protocol.mjs
?? nexus/public/app.js
?? nexus/public/index.html
?? nexus/public/styles.css
?? nexus/redact.mjs
?? nexus/server.mjs
?? nexus/test/fake_app_server.mjs
?? nexus/test/run_tests.mjs
?? test/primes_under_100.py
```

**STATIC_LOCAL** Each no-index whitespace check returned 1 because the file is new relative to the null device. There were no whitespace errors. Git warned of LF to CRLF conversion for script and UI files. The final standalone report check returned 1 with no output.

```powershell
Get-ChildItem nexus -Recurse -File | ForEach-Object { git diff --no-index --check -- /dev/null $_.FullName; if ($LASTEXITCODE -ne 1) {throw $_.Name} }
git diff --no-index --check -- /dev/null coordination/m1_report.md
```
