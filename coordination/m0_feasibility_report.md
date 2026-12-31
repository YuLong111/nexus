Task ID — TASK-20261231-M0-001

# Nexus M0 feasibility report · 31 December 2026

**LIVE_VERIFIED** One read-only host CLI turn succeeded outside Antigravity. Windows CPU and memory reads also worked on the host.

**STATIC_LOCAL** Recommendation — proceed to an isolated Codex M1 test using the installed CLI and stdio. Keep Gemini review manual. The local schema supports the proposed conversation lifecycle.

**UNVERIFIED / BLOCKED** No live App Server exchange, Desktop-closed run, cross-chat isolation, resume, approval, streaming or cancellation test yet. No confirmed Helium connection or cost ceiling.

Evidence labels apply to the whole paragraph, table row or introduced command block. Recommendations carry the evidence level of their basis. Commands below identify the actual checks, omitting capture and redaction wrappers. PowerShell cmdlets use the enclosing shell exit where applicable. Diagnostic output is summarized. Do not repeat the live probe for review.

## Single live test

**LIVE_VERIFIED** Host PowerShell launched Codex directly outside the workspace sandbox, without Antigravity. The child retained read-only restrictions. One invocation, no retry, exit **0**, **4,036 ms** wall time from process start through exit, measured by Stopwatch. Exact stdout in JSON string notation was `"M0_LIVE_OK\n"`. Stderr was captured separately and excluded.

```powershell
codex exec -s read-only --ephemeral --no-read-memories --no-subagents "Reply with exactly: M0_LIVE_OK"
```

**UNVERIFIED / BLOCKED** This test does not establish which upstream transport succeeded, the exact outbound context, subscription tier, charge, or whether Codex Desktop can be closed during M1.

## CLI and diagnostics

| Evidence | PowerShell command | Exit and result |
|---|---|---|
| STATIC_LOCAL | `Get-Command codex \| Select-Object Name,CommandType` | 0 · codex.exe, Application |
| STATIC_LOCAL | `$PSVersionTable.PSVersion.ToString()` | 0 · 5.1.26100.10248 |
| STATIC_LOCAL | `codex --version` | 0 · codex-cli 0.180.0 |
| STATIC_LOCAL | `codex login status` | 0 · ChatGPT |
| STATIC_LOCAL | `codex exec --help` | 0 · read-only and all three extra probe flags present |
| STATIC_LOCAL | `codex doctor --help` | 0 · diagnostic options available |
| UNVERIFIED / BLOCKED | `codex doctor` | 1 in sandbox · 15 ok, 1 idle, 9 notes, 8 warnings, 1 failure |

**UNVERIFIED / BLOCKED** Doctor reported `desktop update and runtime CDN is unreachable` and `Responses WebSocket failed; HTTPS fallback may still work`. Other warnings concerned Defender, drive type, an ignored setting, updates, optional MCP, terminal capabilities and thread index/rollout mismatches. Cause unresolved. Do not infer a general outage or a successful HTTPS fallback.

**UNVERIFIED / BLOCKED** Sandboxed CLI startup including schema tooling emitted the following warnings. Neither prevented generation.

```text
WARNING: failed to clean up stale arg0 temp dirs: 拒绝访问。 (os error 5)
WARNING: proceeding, even though we could not create PATH aliases: 拒绝访问。 (os error 5) at path "[redacted]"
```

## App Server contract

**STATIC_LOCAL** `codex app-server --help` and `codex app-server generate-json-schema --help` each exited 0. Both tools are marked experimental. Proposed launch `codex app-server --listen stdio://` uses the default, equivalent to `--stdio`. Other advertised values are `unix://`, `unix://PATH`, `ws://IP:PORT` and `off`. Generation requires `-o, --out <DIR>`. The optional `--experimental` adds experimental members and was omitted.

**DOC_ONLY** [OpenAI App Server](https://developers.openai.com/codex/app-server/) specifies bidirectional JSON-RPC 2.0 without the jsonrpc header, one JSON message per line over stdio. Send `initialize`, wait for its response, send `initialized`, then start or resume a thread. The WebSocket listener is experimental and unsupported. This client connection is distinct from the upstream Responses connection.

| Evidence | Local schema | Required fields or handling |
|---|---|---|
| STATIC_LOCAL | `initialize` request, `initialized` notification, `thread/start`, `thread/list`, `thread/resume` | Start params have no required fields. Resume requires `threadId`. Keep a separate mapping per chat. |
| STATIC_LOCAL | `turn/start` → `turn/started` | Request requires `threadId` and `input`. |
| STATIC_LOCAL | `item/agentMessage/delta`, `item/commandExecution/outputDelta` | Route assistant `delta` by `threadId`, `turnId`, `itemId`. Keep command output separate. |
| STATIC_LOCAL | `item/commandExecution/requestApproval`, `item/fileChange/requestApproval` | Reply with matching request `id` and `result.decision`. Choices include `accept`, `acceptForSession`, `decline`, `cancel`. |
| STATIC_LOCAL | `item/permissions/requestApproval` | Requires `result.permissions`. Do not reuse the decision response. |
| STATIC_LOCAL | `turn/interrupt` and `turn/completed` | Interrupt requires `threadId` and `turnId`. Check final status for `interrupted`, `completed` or `failed`. Do not count `inProgress` or an interrupt acknowledgement as cancellation. |

**STATIC_LOCAL** Schema generation and inspection below exited 0. Retained in system temp only, **335 files, 4,324,425 bytes**, independently recounted. The collision guard prevents overwriting the existing bundle.

```powershell
$d = Join-Path $env:TEMP 'nexus-m0-effa24ed5218a8'; if (Test-Path $d) {throw 'Collision'}; codex app-server generate-json-schema --out $d; "exit=$LASTEXITCODE"; Get-ChildItem $d -File -Recurse | Measure-Object Length -Sum; Get-ChildItem $d -Name
Select-String -Path "$d/ClientRequest.json","$d/ClientNotification.json","$d/ServerRequest.json","$d/ServerNotification.json" -Pattern '"(initialize[d]?|thread/(start|resume|list)|turn/(start|interrupt|started|completed)|item/(agentMessage/delta|commandExecution/outputDelta|.+/requestApproval))"' | ForEach-Object { $_.Filename + $_.Line.Trim() }; foreach ($n in 'v2/ThreadStartParams','v2/ThreadResumeParams','v2/TurnStartParams','v2/TurnInterruptParams','v2/AgentMessageDeltaNotification','CommandExecutionRequestApprovalResponse','FileChangeRequestApprovalResponse','JSONRPCResponse') { $s=Get-Content "$d/$n.json" -Raw | ConvertFrom-Json; "$n required=$($s.required)" }
Select-String -Path "$d/CommandExecutionRequestApprovalResponse.json","$d/FileChangeRequestApprovalResponse.json" -Pattern '"(accept|decline|cancel|acceptForSession)"' | ForEach-Object { $_.Filename + $_.Line.Trim() }
(Get-Content "$d/PermissionsRequestApprovalResponse.json" -Raw | ConvertFrom-Json).required; (Get-Content "$d/v2/TurnCompletedNotification.json" -Raw | ConvertFrom-Json).definitions.TurnStatus.enum; Get-ChildItem $d -File -Recurse | Measure-Object Length -Sum
```

**UNVERIFIED / BLOCKED** Initial lookup `(Get-Content "$d/v2/Turn.json" -Raw | ConvertFrom-Json).definitions.TurnStatus` returned `Cannot find path '[redacted]\v2\Turn.json' because it does not exist.` Nonterminating error, shell 0. The successful check above used the nested definition in `TurnCompletedNotification.json`.

## Runtime matrix

**STATIC_LOCAL** Discovery block exited 0 in both sandbox and host. The second block ended 1 in each due to its final package query. Individual native exits appear below.

```powershell
foreach ($n in 'node','npm','pnpm','python','py','agy') { $c=Get-Command $n -ErrorAction SilentlyContinue; "$n found=$([bool]$c) WindowsApps=$($c.Source -like '*\WindowsApps\*')" }
$d="$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies"
Get-ChildItem -LiteralPath "$d\node\bin" -Name
Test-Path -LiteralPath "$d\python\python.exe"
```

```powershell
$d="$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies"
& "$d\node\bin\node.exe" --version; $LASTEXITCODE
foreach ($p in 'py',"$d\python\python.exe") {
  & $p --version; $LASTEXITCODE
  & $p -B -c "import google.antigravity"; $LASTEXITCODE
  & $p -B -c "import importlib.metadata as m;print(m.version('google-antigravity'))"; $LASTEXITCODE
}
```

| Evidence | Target | Result |
|---|---|---|
| STATIC_LOCAL | node, npm, pnpm, agy | None resolved on either PATH. Sandbox `Test-Path -LiteralPath "$env:LOCALAPPDATA\agy\bin\agy.exe"` returned False, shell 0. |
| STATIC_LOCAL | python | Unresolved in sandbox. Host `Get-Item -LiteralPath (Get-Command python).Source \| Select-Object Name,Length,Attributes` exited 0, WindowsApps python.exe, zero-byte reparse point. |
| UNVERIFIED / BLOCKED | python alias | Execution skipped to avoid Store activation. |
| STATIC_LOCAL | py | Launcher resolves in both. Host Python 3.12.10, exit 0. |
| UNVERIFIED / BLOCKED | py in sandbox | All three invocations exited 112 with `No installed Python found!` |
| STATIC_LOCAL | Bundled Node | v24.22.1, exit 0 in both. Only node.exe and DLLs in bin. |
| STATIC_LOCAL | Bundled Python | Present, 3.12.14, exit 0 in both. |
| STATIC_LOCAL | google-antigravity | Absent from host py and bundled Python in both contexts. Import exit 1, `ModuleNotFoundError: No module named 'google'`. Metadata exit 1, `importlib.metadata.PackageNotFoundError: No package metadata was found for google-antigravity`. |
| UNVERIFIED / BLOCKED | Other installations | No machine-wide absence claim. CLI outside PATH and other Python environments remain unverified. |

## Windows readiness

**LIVE_VERIFIED** Host CIM reads below exited 0 each. Sample CPU load was 14%, visible/free physical memory 16,387,268 / 5,554,008 KiB. Run the read-only demo **before M2**, from the intended app launch context. Show access errors and sample time. Keep Task Manager and all actions out of this test.

```powershell
Get-CimInstance Win32_Processor -ErrorAction Stop | Select-Object LoadPercentage
Get-CimInstance Win32_OperatingSystem -ErrorAction Stop | Select-Object TotalVisibleMemorySize,FreePhysicalMemory
```

**UNVERIFIED / BLOCKED** Both commands in the sandbox exited 1 with `Get-CimInstance : 拒绝访问` (0x80041003). Access from the future app remains untested.

**LIVE_VERIFIED** Sandbox `Get-Process -Id $PID | Select-Object CPU,WorkingSet64` exited 0. That shell alone used 0.40625 cumulative CPU seconds and 94,306,304 working-set bytes. These are process counters, unsuitable for reporting system percentages.

## Authentication, cost and disclosure

**DOC_ONLY** [OpenAI authentication](https://developers.openai.com/codex/auth/) and [App Server](https://developers.openai.com/codex/app-server/) describe Codex-managed ChatGPT OAuth. Leave credentials with Codex. [Pricing](https://developers.openai.com/codex/pricing/) ties included usage to plan and workload. Limits apply and eligible plans can extend usage with paid credits or metered billing. API-key sessions incur separate API charges.

**DOC_ONLY** Treat remote prompts, attached files, selected context and tool output as provider-visible. [Codex instructions](https://developers.openai.com/codex/guides/agents-md/) can add project guidance automatically. Use a dedicated workspace, keep history local and preview any material passed to a second provider.

**DOC_ONLY** Google documents [agy headless execution](https://antigravity.google/docs/cli/headless/), [ACP over stdio](https://antigravity.google/docs/cli/reference/) and a [Python SDK](https://antigravity.google/docs/sdk/quickstart/) with [separate application authentication](https://antigravity.google/docs/install/?tab=cli).

**UNVERIFIED / BLOCKED** Helium identity, programmatic parity, sign-in, quota, billing and data handling remain unknown. Do not silently substitute a generic API. Use a manual Markdown handoff with approved scope, sanitized evidence and acceptance criteria. Have Gemini independently inspect changes and return findings before marking review complete.

## Decisions before M1

- **STATIC_LOCAL** Choose the first client and toolchain. Prefer a minimal stdio harness with bundled Node for feasibility. Decide separately whether to authorize a managed desktop build environment given missing package managers.
- **DOC_ONLY** Confirm ChatGPT-managed access and spending policy. Recommend stopping at allowance limits without automatic paid fallback.
- **UNVERIFIED / BLOCKED** Approve workspace boundaries, local transcript retention and allowed remote context. Start read-only, deny unexpected requests, and require a Desktop-closed stream, interrupt and resume test before relying on this path.

## Subagent Cross-Examination Summary

**STATIC_LOCAL** All three agents returned findings and answered a second challenge before drafting. Auth checked version, login, diagnostics and the sole probe. Protocol checked help and generated schemas. Runtime checked PATH, interpreters, imports and Windows counters. All matched the five-entry baseline and reported no excluded edits. Evidence was checked for identifiers and private values. The parent rechecked CLI flags, schema size, permissions and turn states.

**LIVE_VERIFIED** Consensus limits live success to the CLI reply and measured Windows reads. Host success can coexist with sandbox failures.

**UNVERIFIED / BLOCKED** The pass ruled out inferring billing from login, stdio operation from exec, or machine-wide absence from PATH. The upstream WebSocket warning does not establish a local listener failure. The permissions result and host Python version were distinguished from command approvals and bundled Python respectively.

## Repository evidence

**STATIC_LOCAL** `Get-Content -LiteralPath coordination/current_task.md` and `Get-Content -LiteralPath coordination/nexus_brief.md` succeeded, shell 0. The active file still describes TASK-20261229-001. This M0 request preserves that trial, including its implementation report. No installs, app code, Task Manager launch, login or configuration changes, staging, commits or pushes by this task.

**STATIC_LOCAL** `git status --short -uall` exited 0. The fourth line is the only addition to the five pre-existing entries.

```text
 M coordination/current_task.md
 M coordination/implementation_report.md
 M coordination/review.md
?? coordination/m0_feasibility_report.md
?? coordination/nexus_brief.md
?? test/primes_under_100.py
```

**STATIC_LOCAL** Compared ordered SHA-256 lists before and after the report. All 61 baseline file hashes matched. Command exited 0.

```powershell
git status --short -uall; Get-ChildItem -LiteralPath coordination,test,others,gemini_feedback,codex_feedback,AGENTS.md,GEMINI.md,README.md,Gemini-Codex.md,.gitignore -File -Recurse -Force -ErrorAction SilentlyContinue | Where-Object Name -ne 'm0_feasibility_report.md' | Sort-Object FullName | Get-FileHash | Select-Object -ExpandProperty Hash
```

**STATIC_LOCAL** `git diff --check -- coordination/m0_feasibility_report.md` exited 0, no output. This tracked diff omits the untracked report. `git diff --no-index --check -- /dev/null coordination/m0_feasibility_report.md` exited 1 for a new file with no whitespace diagnostics.
