# Nexus M5.4 · Windows prototype

Nexus now has three pages. Use **Chat** for conversations, **Workspace** for tasks and **Life** for a private local persona. Try [Life](#life) and the [Memory Center](#memory-center) without an account.

## Life

1. If an older Nexus server is running, stop it in its terminal with **Ctrl+C** and relaunch. **Try Nexus Demo.cmd** opens the saved demonstration. **Start Nexus.cmd** also lets you choose a separate **Personal** data set. Both launchers include Life in the same window and server.
2. Click **Life** in the sidebar. On a small screen, open the sidebar first. Choose **Demo** to continue your existing demo. Click **Show code in Nexus terminal**. Copy only the code printed in the window that launched Nexus, paste it into **Pairing code** and click **Unlock Life**. A new code replaces the previous one and lasts two minutes.
3. On **Today**, choose **Run one step**. Check **Diary**, ask about the activity in **Dialogue** or use **Reviews** to create a private draft. Visit **Library**, **Memory** and **Settings** to manage sources, notes, identity and backups. See the [Life tour and recovery guide](life/README.md#two-minute-tour).
4. Switching to Chat or Workspace stops timed exploration and cancels pending previews. You can return to the same view during the 30-minute pairing. **Lock** ends pairing and releases the data set. Only one window can be paired at a time per Nexus server. Use **Lock** before closing the browser and **Ctrl+C** to stop Nexus.

Life runs offline with scripted responses. It has no live Bilibili connection. It keeps its records separate from conversation history, agent memories, model connections and the Chat event stream. The application and its data now live under `nexus/life/`. The ignored `var/demo/` and `var/personal/` directories hold readable local data, including any backups. Keep the entire data set together. The integrated page needs no separate Life process or port. Only one process can open a given data set at a time.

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
5. Open **Life** and follow the [local pairing steps](#life) above.

**Ctrl+C** in the launching terminal stops Nexus. Closing a browser tab alone leaves the server running.

## Local access

Double-click **Start Nexus.cmd**. If the browser stays closed, use the address printed by the launcher, normally [127.0.0.1:4317](http://127.0.0.1:4317). The prototype uses bundled Node.js v24.22.1 and runs in your browser.

- **Workspace → Codex** checks the CLI is signed in with ChatGPT before sending. It runs in a separate read-only conversation. Agents have no automatic file or command permissions.
- **Tasks** lists the latest Nexus turns. Enable **Watch local Codex** to poll up to 50 recent local CLI, IDE, Exec and app-server records every 20 seconds while Nexus is open. Choose a thread to read selected activity and file paths from the latest recorded turn. Live status may be unknown. There is no resume or control of external sessions, remote GitHub, web or cloud tasks. The setting is remembered per browser origin. Activity alerts stay in the tab.
- **Files** opens a local editor in Chat and Workspace. Use a current desktop Edge or Chrome for native pickers. Open files or folders, navigate subfolders, create a folder or drop files onto Nexus. The browser mediates access. Without native write support, use **Download** and the browser's save location. Folder access is temporary. This editor operates on real files even in the demo.
- **Generate via Chat** prepares a request. Review and send it. Choose **Open in Files** on the returned code block or message, set the extension and check the contents. You can also export the current conversation as Markdown. **Save original** updates the opened file after confirmation. **Save as…** lets you select another destination. A new file can be saved in the open folder. The editor checks size and modification time before replacing an original. Save a copy if the source changed.
- Editable content is UTF-8 text or code up to 2 MB. Basic image previews and binary downloads stay local. The folder view lists up to 1,000 entries. **Add to draft** inserts the selection or document within the 16,000-character composer limit. Inspect the draft before sending to any recipient. Text sent through Nexus can be changed by pattern masking. Files have no server-side path API.

## Chat

Use **Group** above the transcript to open Chat studio. Create agents and personality presets, then add members on the Group tab and save. The first unmuted speaker leads supervised discussions. **Memory** in Chat studio creates named notes for specific agents, optionally limited to one conversation or project. Shared notes still require named recipients. Temporary profiles disappear on server shutdown. Imported notes start disabled and unassigned. An expiry prevents future retrieval and removes the note on the next cleanup. Existing transcripts, exports and previously sent data remain. Memory permissions control prompt construction. All local tabs can see and edit these notes.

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

Each recipient sees the current request, inherited project instructions, enabled personalization and recent context from this conversation. Nexus excludes replies influenced by enabled memory from automatic context and follow-ups. You can intentionally quote them. A group cannot automatically replay an earlier direct exchange. Earlier group turns can contribute context for their original participants. **Use a new chat to separate topics.** A branch carries history through the chosen turn. Nexus considers the last 12 turns, with clipped excerpts and a 24,000-character budget for previous turns. Later rounds can also include prior answers from this send.

**Personalization** sets the reply style and optionally saves up to 2,000 characters of notes. These global notes start off. Enabling them includes them on Chat requests across projects unless room memory is paused. Agent-specific memory has separate controls. Use **Clear notes → Save preferences** to remove them. This leaves old messages and any copies already sent to providers intact. Workspace ignores these preferences.

**Stop** aborts local requests and prevents later rounds. A provider may still count work already received against the plan. Progress resets a two-minute idle timer. The total discussion limit defaults to 15 minutes. Incomplete replies retain partial text and offer **Continue in draft**. A failed provider leaves successful replies visible. The demo uses scripted text, including when preferences change.

## Memory Center

Open **Memory Center** in the sidebar. Each Chat agent owns its own profiles. The current profile is shared across tabs and Chat conversations for that agent. Workspace never receives profile memories. Model changes leave the agent ID intact. When you change a provider, the new selection can receive approved profile content. Its automatic conversation context excludes turns from a different provider, source or account slot.

### Try suggestions in the simulated app

1. Double-click **Try Nexus Demo.cmd**. Pick **Memory Center → GPT → Suggestion settings**. Enable **Suggest memories from direct messages** and save. Group use is off by default.
2. In Chat, send `@gpt I prefer quiet rainy evenings.` or `@gpt 我喜欢安静的雨天。` in this simulated instance. Look for the sidebar badge. Open **Review**, inspect the proposed note and its source, then approve it. A suggestion is excluded from retrieval until approved. Unapproved dialogue suggestions expire in seven days.
3. Open **Memory → Try recall** and preview a question about the weather. Compare direct and group mode. This reads only the selected profile. Studio notes, Personalization and past turns are excluded from the preview. Simulated Chat itself uses canned responses. A normal live Chat message can send the approved context to the selected model.
4. Start another conversation or restart in the same mode. Reopen Memory Center to check the saved entry. For a blank profile select **+ Profile**. This isolates retrieval and automatic history context. Your saved transcript is still visible to you.
5. Try **Recap a chat** to review a short local extract from eligible messages. It takes at most four distinct opening sentences from your recent completed solo prompts in a selected inbox conversation. It excludes replies, captured proposals, quotes and paused rooms. Check the text in the experience editor before saving. This creates a separate owner-authored copy.
6. Use **Backups → Take snapshot** before an experiment. **Preview** shows what a restore would replace. For a separate readable copy, export memory JSON or export an agent with the current profile. Keep exports private.

### Controls and limits

- Use **+ Memory** or **+ Rule**. In Chat, `/memories`, `/remember text` and `/rule text` open local controls. Prefix a command with one handle to pick the owner. The command itself makes no model request. Save explicitly. A rule or identity needs separate instruction approval. Ordinary conversation text cannot grant capabilities.
- Use a consistent **Topic** for competing claims of the same type. Review conflicts, correct entries, pin, lock, disable, archive or forget them. Protected entries must be unlocked before editing or replacing them. Forget removes the entry and its versions from the profile and its snapshot copies. Local text fingerprints reduce repeat suggestions and imports. Past messages, copies in independent clones, exports and information already sent to a provider remain. Deleting a source chat leaves approved memories separate.
- Suggestions are opt-in per profile and use local English and Chinese patterns for short, explicit first-person statements, names, plans and language preferences. Repetition alone cannot approve a claim. The filters can miss sensitive or ambiguous text. Avoid secrets. There is no extra model request, background summarization, automatic personality rewrite, embedding service or paid fallback for memory.
- Approved entries use word overlap, pins, locks and recency. A turn can use up to five profile and assigned Studio notes totaling 3,000 characters, plus up to 12 identity or rule entries totaling 3,200 characters. The original profile can use assigned Studio notes. A new profile starts without them. Private Studio notes apply only to direct requests. Enabling group use for a profile means its agent can use it in a group reply that you may see. Memory-influenced replies are excluded from automatic follow-ups. Deliberately quoting a message can share its text.
- **Pause profile** suspends its retrieval, suggestions and assigned Studio notes. It leaves independent global Personalization, agent instructions, project instructions and the visible transcript alone. Use the room’s memory pause to also suspend global memory. Review these settings before switching models.
- A profile holds up to 400 entries, five previous versions per entry and six local snapshots. A daily snapshot is taken on eligible content changes when records exist. Imports and restores also take a rollback copy. Snapshots share the local history file. They cannot recover a lost disk. JSON export is the separate backup mechanism. No encryption or sync is provided.
- **Import either JSON…** accepts the matching Nexus formats up to 1.4 MB, checks structure and integrity, and previews what will be imported. A checksum detects changes. It cannot prove the author's identity. An agent import creates a new disabled agent, without accounts, group membership or model selection. Review optional behavior and every proposed entry before enabling it. A local clone copies the selected profile’s active records and local persona into independent records with a fresh ID. Neither carries over chat history, credentials or inherited group access.
- Automatic evolution is intentionally limited to reviewed suggestions, edits and conflict handling. External chat-history ingestion, full-library disaster recovery, semantic search and cross-device synchronization remain outside this prototype.

## Workspace

- Choose **Codex** and send a question. The monitor shows progress, elapsed time, output and errors. On a phone use **View monitor** or the pulse icon. Resume a saved Codex thread in the monitor before continuing it after restart. A branch starts a separate thread with excerpts from up to six completed Codex turns.
- Choose **Gemini · Manual handoff** to prepare a local brief. Inspect the request, project instructions and excerpts from up to five recent turns. Copy it to Gemini yourself if desired. Paste the reply back and select **Attach reply** before starting another task. Nexus has no direct Helium connection.
- **Collaborate** creates a dedicated conversation for a text deliverable. Enter a goal, create the plan brief and choose **My own input** or **Pasted Gemini response**. Save the plan, inspect the draft request, then send it to Codex. Create the review brief, record findings and quote evidence. Check the correction request before sending it to Codex. At the end, accept or reject and download a decision record. The decision stays in that file. Reopen **Collaborate** in the same conversation to pick up a saved step. An unrelated turn, missing evidence or interrupted draft can require a fresh cycle.
- For the demo cycle use the welcome email example. Ask for three sentences ending in a next step. The scripted first draft has two sentences. Cite its ending in the review and request an invitation to schedule a call.
- **Check CPU & RAM** reads a Windows sample in Tool Output. **Open Task Manager** requires one explicit approval. Try **Deny** or **Stop** before approving a real launch. Once launched, close Task Manager yourself.

Local tool outputs and pasted replies stay out of ordinary Codex sends unless you include them. Collaborate previews prompts containing the plan or review before sending them. Codex may keep its own records.

## Organize and store conversations

- Chat and Workspace have separate history lists and share the project tree. Search checks the current list. Drag a conversation onto a project, a folder or **Recent**, or use **Move to…**. Removing a folder moves its contents up one level. Shared instructions apply to new requests in that project and its descendants on both pages.
- Use **Branch** on a turn to preserve the original conversation. Use **…** for Markdown or JSON export. Archived and trashed conversations are recoverable and read-only until restored. Trash does not erase the stored content.
- Nexus stores readable JSON under `nexus/data/`. Normal mode uses `state.json`, and demo mode uses `simulated.json`. Versions 1–3 load automatically. Memory Center changes upgrade storage to version 4. Use M5.3 or later for those files. Before trying a downgrade, preserve an independent copy of your original history with the server stopped. Never overwrite newer data with an older client. Run only one server per mode. If saving stops after an external edit, export new work before restarting. After restart, pending approvals expire and unconfirmed outcomes show **Status unknown**.
- Use a trusted PC. The server binds to IPv4 loopback and checks browser origins. Other software on the PC can access this local API, read chat history, use configured connections and submit actions. Keep private details and secrets out of messages, instructions, notes and exports. Pattern masking can miss sensitive text or hide innocent content.

## PowerShell and checks

Run from the repository root. Choose one launcher command. Port `0` asks Windows for an available port. `-Temporary` keeps both Nexus history and Life in memory for this run. Existing data sets are left untouched. Life pairing needs an interactive console.

```powershell
powershell -File nexus/start.ps1 -Open
powershell -File nexus/start.ps1 -Fake -Port 0 -Temporary -Open
```

In demo Workspace try `/slow`, `/tool`, `/approve`, `/file`, `/permissions`, `/fail` or `/exit`. After the simulated provider exits, start a new chat.

Run the offline checks with

```powershell
$node = "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
& $node nexus/test/run_tests.mjs
& $node nexus/life/test/run.mjs --offline
```

The optional flags `--live` and `--cycle` send real read-only prompts via Codex and may consume account usage. The first checks streamed replies, thread isolation, interruption and resume. The second checks the manual plan and review fallback with live draft and revision replies. Both require Codex signed in with ChatGPT. To verify independence from Codex Desktop, close Desktop first and run the live check in a separate PowerShell window.
