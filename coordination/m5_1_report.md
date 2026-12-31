Task ID — TASK-20261231-M5.1-001

# Nexus · ChatGPT plan sign-in and a local Gemini stand-in

**STATIC_LOCAL** User-directed extension of M5 while Antigravity is unavailable. The existing trial and Nexus coordination records remain intact under the previous preservation criteria. Independent review remains with Gemini.

## How to try it

1. **MANUAL_USER_TEST** Double-click `nexus/Start Nexus.cmd`. In **Chat** choose **Continue with ChatGPT** or open **Settings**. The demo launcher remains entirely simulated.
2. **MANUAL_USER_TEST** Review the Nexus grant in the OpenAI tab and sign in. Return to Nexus and check the available models. Leave Gemini on **Simulated locally**. Click **Apply for this session** after changing any selection.
3. **MANUAL_USER_TEST** Send a short question to **Both** in **Parallel**. Check for one ChatGPT plan reply and a simulated Gemini reply. Try a GPT-only follow-up. Sign out from Settings to request revocation. Ctrl+C stops the server.

## Changes and boundaries

| Evidence | Files under `nexus/` | Change |
| --- | --- | --- |
| STATIC_LOCAL | `plan.mjs`, `server.mjs` | Implemented the [local app sign-in protocol](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) with a per-attempt browser cookie, state, nonce, PKCE, a five-minute deadline, single-use callback, signed identity validation and a separate direct-usage permission check. Fixed OpenAI destinations only. Reuse registered client and host IDs for returning accounts. |
| STATIC_LOCAL | `providers.mjs`, `group.mjs` | Use [account-specific models and the streaming Responses endpoint](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) with storage disabled. Hold the selected account and model for the discussion. A plan failure cannot switch to an API key. Gemini simulates locally if unconfigured, and retains the existing explicit API option. No spending dashboard or budget controls were added. |
| STATIC_LOCAL | `public/chat.js`, `public/chat.css`, `public/library.js`, `store.mjs` | Connection and model selectors, sign-out, plan indicator, usage-settings link, separate per-reply attribution in transcripts, storage and exports. Reject a stale connection selection before starting a real discussion. |
| STATIC_LOCAL | `README.md`, `test/plan_tests.mjs`, `test/run_tests.mjs` | Added setup instructions, limitations and five additional test groups using temporary files, local signing fixtures and an injected provider transport. |

**STATIC_LOCAL** Tokens live only in the Node process. A normal launch stores only opaque host and registration identifiers and an account fingerprint under ignored `nexus/data/plan-registration.json`. No tokens, codes, email or raw account subject are written there. Reauthorization is required after restarting. The temporary launcher uses ephemeral registration data. Signing out requests revocation. Server shutdown discards the local session. All local tabs share the active account. Use Nexus only on a trusted PC because other local processes can operate the loopback service.

**STATIC_LOCAL** The pending callback is the only state-changing exception for cross-site navigation. The callback checks the host, state and browser cookie before exchanging a code. Connection changes via the sign-in endpoint require a matching origin. No Workspace login, tool permission or Antigravity configuration changes were made. No software installations, billing activation, account changes or commits were performed.

## Verification

**SIMULATED_TEST** All 32 groups passed. Exit 0. The plan tests use a synthetic account and signed test responses. The hybrid test verifies one GPT request and zero Google requests in a parallel round. No real authentication secrets enter the test harness.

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
PASS Browser-bound single-use return, state, consent refusal, cancellation and no implicit API fallback
PASS Reject invalid signatures, expiry, nonce, audience and identity-only grants
PASS Verified OAuth grant, PKCE exchange, refresh, model filtering and one plan call alongside simulated Gemini
PASS Terminal plan limits, no paid retries, sign-out revocation and in-flight cancellation
PASS Stable registration, account binding, fresh login after restart and preserved reply attribution
```

**LIVE_VERIFIED** Public OpenID discovery and signing-key endpoint checks returned HTTP 200 on the Windows host, exit 0. The first sandboxed attempt exited 1 with two ENOTFOUND results. The host probe sent no credentials.

```powershell
& "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" --input-type=module -e "for (const url of ['https://auth.openai.com/.well-known/openid-configuration','https://auth.openai.com/.well-known/jwks.json']) {try {const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(9000)});console.log(new URL(url).pathname,res.status,res.headers.get('content-type')); if(!res.ok) process.exitCode=1; else {const data=await res.json();console.log(data.issuer||data.keys?.length)}}catch(e){console.log(e.cause?.code||e.name);process.exitCode=1}}"
```

```text
/.well-known/openid-configuration 200 application/json
https://auth.openai.com
/.well-known/jwks.json 200 application/json
3
```

**LIVE_VERIFIED** The launcher below printed port 65308. In the real-mode desktop UI, Continue with ChatGPT opened the OpenAI login page. The test cancelled before authentication, then closed the new tab. The phone layout was inspected at 390 × 844. Browser console checks reported no errors or warnings. Intentional Ctrl+C ended the foreground launcher with PowerShell exit 1.

```powershell
powershell -File nexus/start.ps1 -Port 0 -Temporary
```

**SIMULATED_TEST** In normal mode the mobile Gemini-only trial displayed the no-provider disclosure, streamed the scripted reply and retained the Simulated label after completion.

**UNVERIFIED / BLOCKED** The account owner must sign in and consent personally. Eligibility, granted models and a real plan-funded answer for this account remain unverified. Live renewal and remote revocation were not attempted. No Google or Antigravity connection was requested. The tests do not substitute for Gemini's independent review.

**LIVE_VERIFIED** After stopping the temporary launcher, both the process and listener counts were zero. Exit 0.

```powershell
$nexus = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'nexus[/\\](server|test[/\\]run_tests)\.mjs|test[/\\]fake_app_server\.mjs' }; "Nexus Node processes: $(@($nexus).Count)"; "Listeners on 4317 and 65308: $(@(Get-NetTCPConnection -LocalPort 4317,65308 -State Listen -ErrorAction SilentlyContinue).Count)"
```

```text
Nexus Node processes: 0
Listeners on 4317 and 65308: 0
```

**STATIC_LOCAL** Syntax and dependency checks exited 0.

```powershell
$node = "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"; & $node --version; Get-ChildItem -Path nexus -Recurse -File -Include *.mjs,*.js | Sort-Object FullName | ForEach-Object { & $node --check $_.FullName; if ($LASTEXITCODE -ne 0) { throw $_.Name }; "OK $($_.Name)" }; $errors = $null; $tokens = $null; $null = [Management.Automation.Language.Parser]::ParseFile((Resolve-Path nexus/start.ps1).Path, [ref]$tokens, [ref]$errors); if ($errors.Count) { throw $errors[0].Message }; 'OK start.ps1'; "node_modules count: $(@(Get-ChildItem -Path nexus -Recurse -Force -Directory -Filter node_modules).Count)"
```

```text
v24.22.1
OK group.mjs
OK library.mjs
OK plan.mjs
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
OK plan_tests.mjs
OK prototype_tests.mjs
OK run_tests.mjs
OK tools.mjs
OK start.ps1
node_modules count: 0
```

**STATIC_LOCAL** The before/after hash inventory matched for all 20 entries, including previous coordination records and the user's saved normal chat history. Exit 0. Fingerprints are omitted. The separate `others/` tree was left untouched.

```powershell
Get-ChildItem -LiteralPath coordination,test,gemini_prompt,gemini_feedback,codex_feedback,AGENTS.md,GEMINI.md,README.md,Gemini-Codex.md,.gitignore,.gitattributes -File -Recurse -Force | Where-Object Name -ne 'm5_1_report.md' | Sort-Object FullName | Get-FileHash | Select-Object -ExpandProperty Hash; Get-FileHash -LiteralPath nexus/data/state.json | Select-Object -ExpandProperty Hash
```

**STATIC_LOCAL** `git diff --check` exited 0. The check below passed for 30 Nexus files, exit 0. Git reported Windows line-ending conversion notices only.

```powershell
$files = Get-ChildItem -Path nexus -File -Recurse | Where-Object { $_.Directory.Name -ne 'data' -or $_.Name -eq '.gitignore' }; foreach ($file in $files) { $out = git diff --no-index --check -- /dev/null $file.FullName; if ($out -or $LASTEXITCODE -gt 1) { throw "$($file.Name) $out" } }; "Whitespace OK: $($files.Count) Nexus files"
```

**STATIC_LOCAL** The repository already contained earlier trial edits and untracked Nexus files before this change. Final inventory, exit 0.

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
?? coordination/m5_1_report.md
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
?? nexus/plan.mjs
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
?? nexus/test/plan_tests.mjs
?? nexus/test/prototype_tests.mjs
?? nexus/test/run_tests.mjs
?? nexus/tools.mjs
?? test/primes_under_100.py
```

**STATIC_LOCAL** `git diff --no-index --check -- /dev/null coordination/m5_1_report.md` returns 1 for the new file with no whitespace errors.
