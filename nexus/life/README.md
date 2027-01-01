# Nexus Life · Local edition

**Life is the third page of Nexus.** Use [the main launchers](../README.md#life), choose **Life** next to Chat and Workspace, then **Show code in Nexus terminal**. Enter the code from that same console. The integrated page and the optional standalone launcher below use the same `nexus/life/var/` data sets. Use **Demo** for your existing demo and **Personal** for a separate local persona. Switching pages ends timed sessions and pending reviews while preserving the pairing and saved drafts. Lock Life before switching launchers.

## Optional standalone launcher

Double-click **Try Life Demo.cmd** and keep the console open. Open only the printed loopback address in your browser and paste the short-lived pairing code into Life. Press Enter in that console to issue another code. Pairing a new tab replaces the previous session. No account, package installation or existing Nexus process is required. This launcher leaves opening the browser to you.

From this project directory in PowerShell

```powershell
.\start-life.ps1 -Demo -Port 0
```

If local script policy prevents the launcher, run the equivalent directly without changing that policy.

```powershell
$node = Join-Path $HOME '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
& $node .\src\server.mjs --demo --port 0
```

Use **Stop** for Life work and **Lock** to revoke the session. Press Ctrl+C in the launching terminal to release the instance. Never close another process to free a port. A second writer is refused. Restarting always starts with autonomy off. Use a trusted Windows account. Local files may be readable by other processes with the same privileges. This app cannot defend against a compromised OS.

Run the offline test runner from this directory with the same Node binary.

```powershell
& $node .\test\run.mjs --offline
```

Isolation checks use synthetic data only. Never place unrelated material in var or scratch. Development tests have no live option.

## Two-minute tour

1. Open **Today**. On a fresh demo, **Run one step** picks the winter stars example. Expand **Why this?** for its source, score, seed and preference change. **Library** lets you inspect, suggest, skip or block sources. A recommendation only changes ranking. Add only text you may process locally.
2. Visit **Diary**, then **Dialogue**. Try “What do you remember?” or “昨天探索了什么？” on a later day. A missing date gets an explicit unknown. **Memory** shows confirmed and tentative notes, evidence, expiry and separate local and model previews. Dialogue cannot approve actions. All replies are scripted. Chinese is the default. Set Languages to English under **Settings** to change subsequent replies.
3. With the timer off, open **Reviews**, choose **Propose idea**, then **Review creation**. Read the scope. **Approve one draft** produces one private piece. An edit invalidates the preview. **Request revision** needs a new approval. **Review simulation** and **Simulate publication** are optional and only record a local synthetic receipt. There is no upload function. Only eligible, explored fictional summaries can be used.
4. From **Today** try **Start 15 min**. Five steps maximum, at least one minute apart, ten automatic steps per local day. The first choice can be immediate. The account-free manual step has no timer or automatic allowance. During quiet hours from 22:00 to 08:00 use the manual step. Keep the paired tab visible. A missing check-in for 60 seconds pauses automatic work. Stop before reviewing drafts. Restart always comes up off.

Use **Settings → Save backup** before exploring if you want to replay early choices. Restoring replaces newer local work without restoring authority, prior consumption rights or forgotten records. Current review decisions take precedence over older ones. Restoring an older copy may remove newer drafts. For a separate blank persona use `./start-life.ps1 -Personal` from PowerShell. Life stores each data set locally in its own var subdirectory. No part of this demo reads another application’s data.

## Privacy and recovery

A Windows user with file access can read these local JSON files. Session credentials stay in memory. Pairing lasts 30 minutes. No provider processes any notes. The context preview shows what could qualify for a future provider, which remains unavailable. Demo events always retain their simulated status. Unpinned scripted notes, activity and dialogue have a 90-day horizon with bounded lists. Correcting a scripted note also retires its evidence from the chooser. Forgetting a source or topic suppresses dependent memories, dialogue, activity and drafts across restores. Blocking is reversible. Old backups or copies elsewhere may still contain text. Forgotten IDs remain in the deletion ledger.

For an ordinary rollback, stop the session and use Settings to restore a known good copy. When corruption, external changes or a lock conflict occur, stop using the affected instance. Do not delete the lock, the deletion ledger or an unfamiliar file. Close the owning console with Ctrl+C. If the lock persists or read-only recovery is displayed, preserve the entire affected instance unchanged, including the backup and ledger. Have any manual recovery attempted on a separate copy with the same validated instance ID, original slot bindings and current deletion markers. Never rename a backup over a state file. The program does not repair corruption automatically. The other data set is independent.

See [engineering evidence](docs/offline-demo.md) for the checks and known limits.
