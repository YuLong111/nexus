# Nexus M5.2 · Windows prototype

## Chat with your ChatGPT plan

1. Double-click **Start Nexus.cmd**. Keep the terminal open. If an older version is already running, stop it with Ctrl+C first.
2. Open **Chat → Connect models** or **Settings**. Choose **Continue with ChatGPT**. On the OpenAI tab, sign in to the account you want to use and review the request for Nexus to use your plan. Sign-in expires after five minutes if unfinished.
3. Return to Nexus. Check the account and available models. The first listed model is selected initially. To pick another one, choose it and click **Apply for this session**. If access is unavailable, read the message under the account controls. **Refresh models** checks the list again.
4. With **Group → Parallel**, expect one plan-backed GPT reply and one scripted Gemini reply. Choose **GPT** for a single live reply. Gemini always runs locally in Chat until a supported subscription integration is available.

[Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) uses plan access granted to this local app. It does not import your ChatGPT conversations. It needs no API credit claim or API key. Eligibility and available models come from OpenAI. Check [ChatGPT usage settings](https://chatgpt.com/settings/usage) for app access and usage. Nexus has no API-key transport. Keep app access to credits disabled in [ChatGPT Usage](https://chatgpt.com/settings/usage) to stay within your included allowance. The direct grant does not let Nexus inspect or enforce that account preference. See [OpenAI's guide to plan sharing](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites). A reported usage limit pauses that registration. After allowance renewal, select it in Settings and refresh models.

**Session lifetime** — All tabs on the same Nexus server share the connections. Credentials stay in server memory. Add or reconnect accounts through Settings. **Select account** changes the default for agents set to **Use selected account**. Adding a second connection leaves the current selection intact. Use **Sign out of selected account** for each connection you want to revoke. Signing out leaves no default until you choose one. After a restart, sign in again using the original registration. The chat library is shared between accounts. Numbered registrations do not certify separate subscriptions.

Normal mode keeps an opaque installation ID, registration IDs and account fingerprints in the ignored file `nexus/data/plan-registration.json`. Keep this file local to this installation. It contains no login tokens. **-Temporary** also makes the registration temporary.

## Try it in 30 seconds

1. Double-click **Try Nexus Demo.cmd**. Keep the terminal open. The browser opens a local page marked **Simulated**. No account, installation or model request is needed.
2. In **Chat**, choose **Debate a trade-off** and send. Watch GPT and Gemini give two scripted replies each. Try a follow-up beginning with `@GPT` or use **Stop** mid-round.
3. Open **…** beside the conversation to rename, pin, move, archive or **Move to Trash**. Open **Trash** and **Restore** to bring it back. Select **+** beside **Projects** to make a project, then use its **…** menu for a folder or a new chat.
4. Switch to **Workspace** to try **Collaborate**, the Live Agent Monitor and the two Windows controls. The demo simulates all Codex and Windows actions.

**Ctrl+C** in the launching terminal stops Nexus. Closing a browser tab alone leaves the server running.

## Local access

Double-click **Start Nexus.cmd**. If the browser stays closed, use the address printed by the launcher, normally [127.0.0.1:4317](http://127.0.0.1:4317). The prototype uses bundled Node.js v24.22.1 and runs in your browser.

- **Workspace → Codex** checks the CLI is signed in with ChatGPT before sending. It runs in a separate read-only conversation. Agents have no automatic file or command permissions.
- **Tasks** lists the latest Nexus turns. Enable **Watch local Codex** to poll up to 50 recent local CLI, IDE, Exec and app-server records every 20 seconds while Nexus is open. Choose a thread to read selected activity and file paths from the latest recorded turn. Live status may be unknown. There is no resume or control of external sessions, remote GitHub, web or cloud tasks. The setting is remembered per browser origin. Activity alerts stay in the tab.
- **Files** opens a local editor in Chat and Workspace. Use a current desktop Edge or Chrome for native pickers. Open files or folders, navigate subfolders, create a folder or drop files onto Nexus. The browser mediates access. Without native write support, use **Download** and the browser's save location. Folder access is temporary. This editor operates on real files even in the demo.
- **Generate via Chat** prepares a request. Review and send it. Choose **Open in Files** on the returned code block or message, set the extension and check the contents. You can also export the current conversation as Markdown. **Save original** updates the opened file after confirmation. **Save as…** lets you select another destination. A new file can be saved in the open folder. The editor checks size and modification time before replacing an original. Save a copy if the source changed.
- Editable content is UTF-8 text or code up to 2 MB. Basic image previews and binary downloads stay local. The folder view lists up to 1,000 entries. **Add to draft** inserts the selection or document within the 16,000-character composer limit. Inspect the draft before sending to any recipient. Text sent through Nexus can be changed by pattern masking. Files have no server-side path API.

## Chat

Use **Group** above the transcript to open Chat studio. Create agents and personality presets, then add members on the Group tab and save. The first unmuted speaker leads supervised discussions. **Memory** creates named notes for specific agents, optionally limited to one conversation or project. Shared notes still require named recipients. Temporary profiles disappear on server shutdown. Imported notes start disabled and unassigned. An expiry prevents future retrieval and removes the note on the next cleanup. Existing transcripts, exports and previously sent data remain. Memory permissions control prompt construction. All local tabs can see and edit these notes.

Use the recipient buttons or type one or more leading handles such as `@GPT @reviewer`. **Manual** requires handles. **@all** and **@everyone** request parallel replies from active speakers. **@debate** requests a debate. Observers reply only when named. Muted agents stay silent. The default pair behaves as follows.

| Style | What happens | Maximum replies |
| --- | --- | ---: |
| Review | One primary answer and an independent review | 2 |
| Supervisor | First member coordinates, receives input and consolidates | 3 |
| One participant | Only the selected model answers | 1 |
| Parallel | Both answer the same question independently | 2 |
| Sequential | GPT answers first, then Gemini can build on it | 2 |
| Discussion | GPT and Gemini alternate for two rounds | 4 |
| Debate | Both answer, then each examines both first-round answers | 4 |
| Consensus | Both answer, then GPT summarizes agreements and differences | 3 |

For larger groups choose up to eight members, two rounds, four simultaneous replies and 16 total replies. Lower the group limits to suit the conversation. **Tasks → Stop all group chats** cancels active Chat discussions. A failure prevents subsequent automatic rounds.

Message **•••** opens copy, quote, reaction, bookmark, pin, selection, deletion, branch and forwarding controls. Edit, regenerate, forward and continue prepare a draft for review. Deleting a question also deletes its replies. Search within the current Chat by text, sender or marker. Appearance is local to this browser. Markdown support covers basic headings, bold, inline code, fenced blocks and simple tables.

Each recipient sees the current request, inherited project instructions, enabled personalization and recent context from this conversation. Nexus excludes replies influenced by enabled memory from automatic context and follow-ups. You can intentionally quote them. Other context can include the other provider’s replies and earlier solo exchanges. **Use a new chat to separate topics.** A branch carries history through the chosen turn. Nexus considers the last 12 turns, with clipped excerpts and a 24,000-character budget for previous turns. Later rounds can also include prior answers from this send.

**Personalization** sets the reply style and optionally saves up to 2,000 characters of notes. Memory starts off. Only notes you enter become saved memory. Enabling it includes the notes on each Chat request, across projects. Use **Clear notes → Save preferences** to remove them. This leaves old messages and any copies already sent to providers intact. Workspace ignores these preferences.

**Stop** aborts local requests and prevents later rounds. A provider may still count work already received against the plan. Progress resets a two-minute idle timer. The total discussion limit defaults to 15 minutes. Incomplete replies retain partial text and offer **Continue in draft**. A failed provider leaves successful replies visible. The demo uses scripted text, including when preferences change.

## Workspace

- Choose **Codex** and send a question. The monitor shows progress, elapsed time, output and errors. On a phone use **View monitor** or the pulse icon. Resume a saved Codex thread in the monitor before continuing it after restart. A branch starts a separate thread with excerpts from up to six completed Codex turns.
- Choose **Gemini · Manual handoff** to prepare a local brief. Inspect the request, project instructions and excerpts from up to five recent turns. Copy it to Gemini yourself if desired. Paste the reply back and select **Attach reply** before starting another task. Nexus has no direct Helium connection.
- **Collaborate** creates a dedicated conversation for a text deliverable. Enter a goal, create the plan brief and choose **My own input** or **Pasted Gemini response**. Save the plan, inspect the draft request, then send it to Codex. Create the review brief, record findings and quote evidence. Check the correction request before sending it to Codex. At the end, accept or reject and download a decision record. The decision stays in that file. Reopen **Collaborate** in the same conversation to pick up a saved step. An unrelated turn, missing evidence or interrupted draft can require a fresh cycle.
- For the demo cycle use the welcome email example. Ask for three sentences ending in a next step. The scripted first draft has two sentences. Cite its ending in the review and request an invitation to schedule a call.
- **Check CPU & RAM** reads a Windows sample in Tool Output. **Open Task Manager** requires one explicit approval. Try **Deny** or **Stop** before approving a real launch. Once launched, close Task Manager yourself.

Local tool outputs and pasted replies stay out of ordinary Codex sends unless you include them. Collaborate previews prompts containing the plan or review before sending them. Codex may keep its own records.

## Organize and store conversations

- The two pages have separate history lists and share the project tree. Search checks the current list. Drag a conversation onto a project, a folder or **Recent**, or use **Move to…**. Removing a folder moves its contents up one level. Shared instructions apply to new requests in that project and its descendants on both pages.
- Use **Branch** on a turn to preserve the original conversation. Use **…** for Markdown or JSON export. Archived and trashed conversations are recoverable and read-only until restored. Trash does not erase the stored content.
- Nexus stores readable JSON under `nexus/data/`. Normal mode uses `state.json`, and demo mode uses `simulated.json`. Versions 1 and 2 load automatically. Saving upgrades the file to version 3. Use M5.2 or later after upgrading. Run only one server per mode. If saving stops after an external edit, export new work before restarting. After restart, pending approvals expire and unconfirmed outcomes show **Status unknown**.
- Use a trusted PC. The server binds to IPv4 loopback and checks browser origins. Other software on the PC can access this local API, read chat history, use configured connections and submit actions. Keep private details and secrets out of messages, instructions, notes and exports. Pattern masking can miss sensitive text or hide innocent content.

## PowerShell and checks

Run from the repository root. Choose one launcher command. Port `0` asks Windows for an available port. `-Temporary` skips loading and saving Nexus history.

```powershell
powershell -File nexus/start.ps1 -Open
powershell -File nexus/start.ps1 -Fake -Port 0 -Temporary -Open
```

In demo Workspace try `/slow`, `/tool`, `/approve`, `/file`, `/permissions`, `/fail` or `/exit`. After the simulated provider exits, start a new chat.

Run the offline checks with

```powershell
$node = "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
& $node nexus/test/run_tests.mjs
```

The optional flags `--live` and `--cycle` send real read-only prompts via Codex and may consume account usage. The first checks streamed replies, thread isolation, interruption and resume. The second checks the manual plan and review fallback with live draft and revision replies. Both require Codex signed in with ChatGPT. To verify independence from Codex Desktop, close Desktop first and run the live check in a separate PowerShell window.
