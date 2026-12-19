# dsh-cron-panel

[中文](README.md) · [Español](README.es.md)

A scheduled-tasks panel for the DSH Web GUI: sits between the workspace selector and settings in the sidebar, managing DSH tasks and system tasks (crontab) in separate sections, with natural-language creation, full-screen detail editing, and execution logs.

## Features

- **Sidebar panel**: below the workspace selector, above settings; ➕ on the header to create, ▾ to collapse (collapses to a slim title bar; state is persisted)
- **Cleaner sidebar (v0.1.21)**: when there are no tasks only a single line "No custom cron tasks" is shown; sections appear only when they have entries — no more stacked duplicate hints or empty states
- **Separate sections & status indicators**: DSH tasks and system tasks are shown apart, with status indicator dots (🟢 success / 🔴 failure / ⚪ not run yet)
- **Execution logs & one-click clear**: panel-created tasks log automatically with live refresh and a one-click "Clear logs" button to prevent file bloat
- **AI-driven (v0.1.16+)**: model-visible `cron_panel_list / cron_panel_create / cron_panel_update / cron_panel_delete / cron_panel_logs` tools. Just tell the AI “run xx at 9 every day” or ask “what scheduled tasks do I have?” — it reads and writes the host crontab and keeps the sidebar panel in sync. Ask “why did my 9am task fail?” and the AI reads the recent log with `cron_panel_logs` (lastStatus + tail lines) to diagnose it; each task also returns `nextRuns` (next 3 run times). The built-in `schedule_*` is for in-session reminders only, not system cron tasks.
- **Natural-language creation**: type “run backup every day at 9am”, “clean temp files every 30 minutes”, “every Monday at 8pm” and it is parsed into a cron expression automatically; manual expressions also supported
  - **Instant local parsing**: common Chinese/English phrasings resolve with zero latency, and the extracted "what to do" is auto-filled into the Agent Prompt
  - **LLM fallback refinement** (new in v0.1.12): languages and phrasings the local patterns cannot cover (Japanese, Korean, complex sentences) are parsed by your default model; when no model is configured or the call fails it silently falls back to the local result
- **Full-screen details**: click a task to open a full-screen overlay over the conversation, close via the top-right ✕; edit / save / delete / enable-toggle supported
  - Detail (v0.1.23): the dialog uses `border-box` within the viewport (32px top/bottom gaps); on short windows the content scrolls while the sticky Save / Cancel bar stays visible
- **Next-run preview**: while editing, the next 5 execution times are shown automatically from the cron expression (avoids typos)
  - Fixed in v0.1.12: expressions like `30 13 * * 3` (every Wednesday 13:30) used to be previewed as "every day" because of a wrong day-of-month/day-of-week comparison; now corrected per the cron spec, and the scan advances day by day so rare expressions (e.g. `0 0 29 2 *`) no longer block
- **Agent Prompt Automation**: In addition to standard Shell commands, switch to "🤖 Agent Prompt Automation" mode to run an AI prompt on schedule in the background (e.g. daily code inspection or morning briefing) and push findings directly to WeCom or Telegram
- **Notify on completion (v0.1.21: prefer DSH native connectors)**: opening a task dialog probes the DSH Plugins → Connectors state. Connected **Feishu / WeCom / DingTalk** connectors appear in the "DSH connectors" group and become the default channel for new tasks; results are sent through their official `lark-cli / wecom-cli / dws` CLIs (the plugin only reads the official account snapshot and never reads or stores credentials). Disabled, disconnected or checking connectors show their state and cannot be selected. Telegram / Discord / WeCom AI bot / Email remain in the "Message platforms (dsh-message-gateway)" group; AI `cron_panel_create / cron_panel_update` also accept `notify: { platform, target }` **v0.1.22 refinement**: if neither native connectors nor message-gateway have a connected usable channel, new task dialogs hide the whole notify section; the gateway dropdown lists only currently connected platforms and preselects one.
  - The system crontab runner hands notifications to the host plugin through a token-protected loopback bridge bound to `127.0.0.1` only, which then uses the native connector or the `messageGateway` host service (fixing the old hard-coded `:3080/gateway/push` script that hit 401 under DSH auth). Delivery failures are appended to `~/.local/share/dsh-cron-notify.log`; task exit codes are never affected by notification errors.
  - Note (v0.1.12): **Agent Prompt tasks skip this auto-push**. The agent session already emits messages, so re-pushing them through the notify hook produced duplicate noise; ask the agent to call a push tool inside the prompt when you want a reminder
  - Note (v0.1.12): **Agent Prompt tasks skip this auto-push**. The agent session already emits messages, so re-pushing them through the notify hook produced duplicate noise; ask the agent to call a push tool inside the prompt when you want a reminder
- **Completion notifications include recent output (new in v0.1.23)**: after a Shell task finishes, the pushed message appends up to the last 3 non-empty log lines (max 600 chars, 200 per line, ANSI control codes stripped) after the description and exit code. See what a successful job produced at a glance, or read the final error straight from the phone notification without opening the workbench. Reads at most the last 4KB of the log and silently omits the excerpt if unavailable; exit codes are never affected. Re-save an older task once to opt in, and make sure your notification channel is appropriate for any sensitive output.
- **Run now**: in task details, click "Run now" to execute the command once immediately (not through cron scheduling) and see the exit code and output — verify a task right after creating it instead of waiting for its schedule
  - Note (v0.1.12): currently Shell commands only. Agent Prompt tasks return a notice instead of spawning the session (avoiding a long silent wait); streaming execution for agent tasks is planned for a later release
- **Auto-retry on failure**: configure the number of retries and the delay between attempts (the command runs in a subshell, so a failed exit code triggers a retry)
- **Auto-backup before write**: every crontab rewrite is preceded by a backup of the current content to `~/.local/share/dsh-cron-backups/` (keeps the latest 20), so mistakes can always be rolled back

- **Multilingual**: follows the DSH Web UI language (Chinese / English); Spanish browsers automatically get Spanish copy; defaults to Simplified Chinese
- **Cross-Platform & Theme Adaptations**:
  - Seamless Windows compatibility: avoids `spawn /usr/bin/crontab ENOENT` errors by supporting local persistence fallback.
  - Enhanced contrast and color variables across light and dark modes to prevent invisible text.
- Light / dark theme follows the DSH Web GUI


## Collapsed sidebar state (new in v0.1.13)

When the user collapses the workbench sidebar, the full panel is replaced with a **36×36 theme-adaptive entry button** (at the bottom of the sidebar, just above the Settings button). Clicking it opens a **fullscreen task list overlay**:

- Header shows the total task count, a '+ New' button, and a close button
- Tasks are grouped into  and , each row with a status dot (🟢 ok / 🔴 err / ⚪ none)
- Click any row to open the  for editing; press  to close
- Data source is the same backend  parsing as the expanded state
- Button is theme-adaptive (light: very faint gray bg; dark: semi-transparent white bg)

## Screenshots

**Sidebar panel** (DSH / system sections + add + collapse):

![Scheduled tasks panel](docs/cron-panel.png?v=0.1.13)

**Collapsed sidebar + task list overlay** (v0.1.13):

![Task list overlay](docs/cron-list.png?v=0.1.13)

**Full-screen details** (edit form + execution log, close top-right):

![Task details](docs/cron-detail.png?v=0.1.13)

## Installation

```sh
dsh plugin --profile web add dsh-cron-panel
```

Restart `dsh web`, and the “Scheduled tasks” panel appears below the workspace selector in the sidebar.

> For local development, install via a link instead: `dsh plugin --profile web add link:/path/to/dsh-cron-panel`. After editing source, run `npm run build` and refresh the page to see changes.

## Development & tests

```sh
npm ci
npm run typecheck
npm test
```

Fully offline and hermetic: `npm test` bundles internal modules with esbuild, builds the artifacts, and runs 362 assertions in a temp HOME (isolation asserted via `CRON_TEST_HOME`): unit (cron expressions and next-run times, Chinese/English natural language, crontab parsing and applyOperation, nl-llm stream, cron-service failure paths), integration (routes create/list/update/delete/parse-nl/logs/clear-log/run-now and the 4 `cron_panel_*` AI tools end to end, invalid params), and smoke (host/client bundle loading, `apply` registers routes / tools / guidance). A fake runner replaces the real crontab — your tasks are never touched. CI: `.github/workflows/test.yml`.


## Feedback

Found a bug or have a feature request? Open an issue on [GitHub Issues](https://github.com/a792883583/dsh-cron-panel/issues) — your feedback helps us make the plugin better.

## License

MIT
