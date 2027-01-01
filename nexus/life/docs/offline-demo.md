# Nexus Life offline engineering record

This is the historical NL-00 through NL-06 record, written before the owner requested integration. As of Nexus M5.4, Life lives under `nexus/life/` and opens alongside Chat and Workspace. Follow the [Nexus launch guide](../../README.md#life) for the current layout and pairing flow. The standalone placement and separation instructions below describe the earlier build.

The owner selected the full offline demo through NL-06. Each step continued after its predecessor's offline checks. No live capability is in scope. The reference application was protected throughout this sequence. A separate owner request about that application's agent memory is outside this comparison.

| Step | Offline result | User-visible scope and main files | Verification |
| --- | --- | --- | --- |
| NL-00 | Pass | Non-overlapping new sibling, read-only preflight in chat | Public source manifest, runtime and instructions inspected |
| NL-01 | Pass | Separate CMD and PowerShell launchers, src/server.mjs and src/storage/instance.mjs, public shell and mark | 12 tests including pairing, ownership, sentinels, route and origin refusals |
| NL-02 | Pass | src/core.mjs, local identity, evidence, note review and suppression, revision checks, backup | 23 tests including data separation, correction, backup and damaged stores |
| NL-03 | Pass | src/chooser.mjs, local library, P0–P2, reproducible selection and learning | 30 tests including decay, duplicates, exclusion, hostile input and rest |
| NL-04 | Pass | src/dialogue.mjs, P3, public/app.js and features.js, dialogue, diary and context preview | 38 tests, then a Chinese retrieval regression in the subsequent suite |
| NL-05 | Pass | src/session.mjs and visible heartbeat, persistent slots, Stop and bounded sessions | 54 tests including fake time, crash, replay, reentrant cancellation, stale completions and provider hangs |
| NL-06 | Pass | src/consent.mjs and reviews.mjs, P4/P5, review UI and recording fake | 66 tests including changed targets, expiry, replay, edited drafts, revisions, restoration and failed writes |

## Reproduction

Use the Node path and launch instructions in the README. This release uses built-in modules with Node v24.22.1 on Windows. No installation, account or external model required.

```powershell
& $node --version
& $node .\test\run.mjs --offline
Get-ChildItem -LiteralPath src,src/storage,public,test -File |
  Where-Object { $_.Extension -in '.js','.mjs' } |
  ForEach-Object { & $node --check $_.FullName }
```

The final offline suite passed 66, failed 0, skipped 0. Test files include harness, isolation, memory, chooser, diary, session and review. Unknown test flags were refused. PowerShell parsed the launcher. The actual CMD demo printed an ephemeral loopback address and a one-time code. Enter rotated it and Ctrl+C exited cleanly with no writer lock left.

UI checks at 390 × 844 and 1280 × 820 included all seven pages, no measured horizontal overflow, the scripted astronomy change from 0.50 to 0.70, a cited private reply, one private draft and a separate phone simulation with a synthetic receipt and zero posts. The timed session was also started, paused, resumed and stopped at desktop width. A completed entry remained in Diary. Browser fixtures were disposable.

## Boundaries

Across Life checkpoints the reference manifest matched the original 40 files, SHA-256 `10085295D409A4028C8BD181BD9AB9136A18E6BDBF2A7FACD76ABD87E70F264E`. Relative sorted names, sizes and uppercase file hashes are in scratch/reference-sha256.txt. Only regular source files directly under the three approved roots were counted. The reference Git status changed independently during development. No unrelated changes were reverted. No history, data, logs, account files or unknown subtrees were scanned. This comparison ends at NL-06. Source isolation verified, live coexistence untested.

Network destinations were ephemeral IPv4 loopback endpoints only. Zero real provider or platform calls and zero external posts. This is application isolation under the current Windows user. It cannot exclude malicious same-privilege access or all filesystem races. There is no claim of encryption, operating-system sandboxing, system-wide lock detection or live capability. Visible tab presence and Life Lock are used. No automatic unlock or resume occurs.

Scripted planners use validated objects. Prompts are versioned in the corresponding source modules. Private dialogue uses local evidence. Private reviews use only eligible fixtures. Approval requires an exact server preview, authenticated session, fresh revision, single-use challenge, matching persona, epoch, policy and target. Canonical JSON sorts object keys recursively, preserves array order and uses UTF-8 before SHA-256. Attachments are disallowed. A preview challenge alone cannot authorize an action. Creation lasts at most ten minutes, simulation two. An attempt is reserved before the synchronous fixture call. Interrupted reservations are inert and never automatically retried. No real transport, account, verified rights check or remote reconciliation is implemented. Per-provider quota handling, platform-specific checks and live delivery are outside NL-06.

## Cross-checks and rollback

The controller author, service implementer and regression author checked one another's changes using synthetic data. Fixes included note correction without erasing a source, Chinese retrieval beyond five recent notes, cooldown across restart, abort reentrancy and preserving edited drafts under temporary blocking. No independent Gemini sign-off is claimed.

Use Stop, Lock and Ctrl+C. Keep the owned data sets intact. Disable learning to suspend preference changes. Avoid the timed controller and review actions for a manual-only session. Backup and read-only recovery limits are documented in the README. Rollback never requires changing the reference application.

The next packet is intentionally unexecuted. Suggested handoff follows.

> Use Nexus-Life-Codex-Spec.md version 1.0 to implement NL-07 under the isolated Life root, starting from NL-06. Use mocked provider acceptance tests and current official documentation only. Do not sign into an account, make a real provider call, connect a platform, or change the reference application. Preserve all offline functionality. Stop after reporting the NL-07 checks.
