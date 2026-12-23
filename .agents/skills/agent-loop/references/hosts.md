# Host setup

Use the common setup and the section for the current host and mode. Apply documented event and output contracts within their stated scope. Treat the version-, mode- and flag-specific runtime results in this reference as retained historical observations, not fresh verification: they do not establish other modes, current-version parity or unlimited continuation. When identity, continuation or completion delivery for the current mode is not established by applicable documentation or relevant observations, use the corresponding within-turn or explicit-resume fallback in passes 2 and 5. Do not bypass trust, change permission modes or alter policy or caps to establish support without the required authorization.

The Codex, Antigravity and Devin measurements below used a fast model at low reasoning effort, and the Grok Build measurements used a low-effort model. Each host section records its unverified modes, identities and limits.

- [Registration command](#registration-command)
- [Hook interface](#hook-interface)
- [Claude Code](#claude-code)
- [Codex](#codex)
- [Grok Build](#grok-build)
- [Antigravity](#antigravity)
- [Devin](#devin)
- [Factory Droid](#factory-droid)
- [Amp](#amp)

## Registration command

Use Python 3.8 or newer; the Python scripts need only the standard library. Set `SKILL_DIR` to the resolved absolute directory containing this skill's `SKILL.md`, `SCOPE` to the user or project scope chosen under pass 2's **Host** rule, and `WORKSPACE` to the workspace root.

The installer interface is:

```sh
python3 "$SKILL_DIR/scripts/install_hook.py" --host HOST --scope user|project [--workspace DIR] [--dry-run] [--uninstall]
```

Choose `codex`, `grok`, `antigravity`, `devin`, `droid` or `amp` for `HOST`. If supplied, `--workspace` must name an existing directory; otherwise the project workspace defaults to the current directory's Git top level, or the current directory outside a repository. Use `--dry-run` to preview the target path and contents without writing; when an uninstall would delete the file, the line after the path is `delete`. Amp uses a standalone plugin as described under **Amp**. The following merge rules apply to the JSON hosts only.

Use `--uninstall` to remove matching handlers, then every event list, matcher group, named group and `hooks` object left empty by that removal. If what remains is an empty object, uninstall deletes the file; otherwise, it rewrites the file in the installer's two-space JSON formatting, so a file's original formatting does not survive install and uninstall. Before registering into a hand-formatted file, copy it if its exact bytes matter. When the file is missing or holds no matching handler, uninstall writes nothing, prints `No agent-loop hook for HOST found in PATH; nothing changed.` and exits 0.

The installer identifies its handlers by a command containing both `loop_hook.py` and a `--host HOST` argument followed by whitespace or the end of the command; a command edited or wrapped so that another character directly follows `HOST`, such as a closing quote, no longer matches. Installation replaces those handlers in place, preserves unrelated keys and entries, and is idempotent. It creates missing parent directories and writes atomically while retaining an existing file's permission bits. It refuses, without changing the file, a file it cannot read, invalid or non-object JSON, including JSONC with comments and the constants `NaN`, `Infinity` and `-Infinity`, and incompatible container types it needs to edit. Exit codes are 0 for success, 1 for a refused configuration or a filesystem-operation failure, and 2 for usage errors, an invalid workspace or `--host claude`. Normal installation prints the target path and the host's activation guidance.

The registered command is `python3 <absolute path of scripts/loop_hook.py> --host HOST`, with the resolved path of the script beside the installer shell-quoted and a 30-second hook timeout.

## Hook interface

The hook interface is `scripts/loop_hook.py [--host HOST] [--state PATH]`. `HOST` accepts `claude` (the default) or a host from **Registration command**; `--state` overrides state-file discovery. Let the hook read one JSON event from stdin. It exits 0 and prints one JSON object followed by a newline. After successful argument parsing, every Antigravity no-continuation path prints `{"decision":"stop"}`; other hosts print `{}`. An argument-parse failure before host resolution prints the default `{}`.

Without `--state`, discovery searches each host root in order and uses the first `.agent-loop.md` found. Amp checks only the workspace root and ignores symlinked state files. Other hosts walk upward from each root through the first directory containing `.git`, inclusive, or to the filesystem root:

| Host | Search roots, in order |
| --- | --- |
| Claude Code | Event `cwd`, then environment `CLAUDE_PROJECT_DIR` |
| Codex | Event `cwd` |
| Grok Build | Event `cwd`, then event `workspaceRoot`, then environment `GROK_WORKSPACE_ROOT` |
| Antigravity | Strings in event `workspacePaths` |
| Devin | Environment `DEVIN_PROJECT_DIR`, then `CLAUDE_PROJECT_DIR`, then the hook process's current directory |
| Factory Droid | Event `cwd` |
| Amp | Plugin `amp.system.workspaceRoot`, converted to a local path and passed as `cwd` |

Continuation output carries the same `[agent-loop]` instruction in `reason` with `decision: "block"` for Claude Code, Codex, Grok Build, Devin and Factory Droid, in `reason` with `decision: "continue"` for Antigravity, or in `userMessage` with `action: "continue"` for Amp. For Devin and Factory Droid, the `SessionStart` response supplies identity context as the host's **Owner ID** rule describes, independently of any state file.

The same script has a read-only subcommand for the agent, which no host registers: `scripts/loop_hook.py status [--state PATH] [--limit K]`. It reads no event, writes no file, the sidecar included, and prints the bounded plain-text summary that [Scale](scale.md) describes. Without `--state`, it searches upward from the current directory to the first directory containing `.git`, as the hook's discovery does. Its exit codes are under **Status command** in Scale.

## Claude Code

- **Registration and activation:** follow pass 2's **Host** rule. Invoking this skill registers its frontmatter Stop hook for the rest of the session. No registration command exists for this host, so the consent step of **Host** does not apply. The hook command looks for `scripts/loop_hook.py` beside this skill's `SKILL.md` in four candidate directories, in order: `$CLAUDE_PLUGIN_ROOT`, `$CLAUDE_PLUGIN_ROOT/skills/agent-loop`, `$CLAUDE_PROJECT_DIR/.claude/skills/agent-loop` and `$HOME/.claude/skills/agent-loop`; if this skill lives elsewhere, adapt that command only within the authorized hook setup. Managed customization policy and skill-hook registration limits can prevent ordinary skill hooks from running. Use the within-turn fallback if this hook is unavailable. There is no installer command for Claude Code; the installer refuses `--host claude`.
- **Owner ID:** use `${CLAUDE_SESSION_ID}`. If that text appears unexpanded, read the environment variable `CLAUDE_CODE_SESSION_ID`. The session ID changes on `/clear`: `CLAUDE_CODE_SESSION_ID` and the Stop event's `session_id` take the new value, so after `/clear` read the variable again. The `owner:` written before `/clear` then names another session, and pass 2's **Owner ID** rule lets you write the new ID only when the user explicitly asks you to take over.
- **Continuation limits:** Claude Code documents a default cap of eight consecutive Stop-hook continuations; a tool call resets the consecutive count. In a 2.1.327 `-p` run with a second Stop hook also blocking, the two hooks shared the count: the host ended the turn at the ninth consecutive blocked Stop, six blocked by both hooks and three by the other hook alone, and delivered each blocking hook's reason as its own `Stop hook feedback:` message. `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` controls this host limit. Do not change it without authorization. The effective host cap and the queue budget are separate limits; apply pass 6 when a cap is observable.
- **Completion wake:** use Bash with `run_in_background` for a waiter whose completion reports back to this session. In a session that runs unattended, such as a `-p` run, an Agent SDK application, a CI job or a cloud session, the host stops a background command 30 minutes after it enters the background by default, or at the `timeout` passed with `run_in_background`, up to 2 hours; in a `-p` run whose prompt is passed as text rather than with `--input-format stream-json`, the default is 10 minutes. A local interactive session has no such limit. Record the limit that applies under pass 5's **Waiter** rule.

## Codex

Register with:

```sh
python3 "$SKILL_DIR/scripts/install_hook.py" --host codex --scope "$SCOPE" --workspace "$WORKSPACE"
```

- **Configuration:** expect `Stop` under `hooks` in `$CODEX_HOME/hooks.json` for user scope, defaulting to `~/.codex/hooks.json`, or in `<workspace>/.codex/hooks.json` for project scope. Skill frontmatter does not register Codex hooks.
- **Activation:** have the user open `/hooks`, select the handler, inspect it and press `t` to trust it. Project hooks also need a trusted project.
- **Modes and continuation:** in codex-cli 0.167.0, `codex exec` and `codex exec resume` fire the project Stop hook with `--dangerously-bypass-hook-trust` and project trust supplied through `-c`; under the same flags, an initial `codex exec` in a workspace without a project hook file fires the user Stop hook in `~/.codex/hooks.json`. On initial exec and exec resume, `decision: "block"` starts an automatic turn whose Stop has `stop_hook_active: true`, and each further grant started another, for two consecutive automatic turns from an initial exec and eight from one exec resume; `stop: done` returns `{}` with no automatic turn. In codex-cli 0.179.0, after the user trusted the user hook in `/hooks`, an initial `codex exec` in a new, untrusted Git workspace fired it without the bypass flag, read the matching owner ID, and ran two consecutive automatic turns, until `stop: done`. The shared core supports interactive CLI continuation, but live interactive continuation and parity with exec remain unverified.
- **Trust:** review and approve the exact hook through the host's supported trust flow. Hook registration consent does not authorize persisted workspace-trust changes or bypass flags. Obtain separate authorization for changes outside the agreed registration; use the within-turn fallback when activation is unavailable.
- **Observed trust side effect:** in the historical 0.167.0 exec and exec-resume runs, the `-c 'projects."<workspace>".trust_level="trusted"'` override persisted a `[projects."<workspace>"]` block with `trust_level = "trusted"` in `~/.codex/config.toml`, changing nothing else in that file. This observation does not authorize that route or a trust-file edit.
- **Owner ID:** read `CODEX_SESSION_ID` through a model-invoked shell command and use its value as `owner:`:

  ```sh
  printf '%s\n' "$CODEX_SESSION_ID"
  ```

  In the project exec configuration in **Modes and continuation**, the command's value equals Stop's `session_id`, which stays unchanged on exec resume. The 0.167.0 identity represents a shared session tree, not a unique concrete thread or fork; live child/fork behavior is unverified. Do not substitute `CODEX_THREAD_ID`.
- **Continuation limits:** let the hook budget govern; the 0.167.0 shared core has no numeric cap on consecutive Stop continuations. Live continuation beyond the eight consecutive automatic turns in **Modes and continuation** is unverified.
- **Completion wake:** do not rely on ordinary background `unified_exec` completion to wake an idle model. The 0.167.0 exit watcher emits a tool completion event but does not enqueue a model turn. In 0.167.0 `codex exec` and `codex exec resume`, the host terminates a still-running background `unified_exec` command when the turn completes, reporting exit code -1, and then exits; neither a background job nor a waiter outlives the turn, so wait for a result within the turn with a blocking command. Background-command lifetime in the interactive CLI and other client or daemon wake paths are unverified.

## Grok Build

Register with:

```sh
python3 "$SKILL_DIR/scripts/install_hook.py" --host grok --scope "$SCOPE" --workspace "$WORKSPACE"
```

- **Configuration:** expect `Stop` under `hooks` in `$GROK_HOME/hooks/agent-loop.json` (default `~/.grok/hooks/agent-loop.json`) for user scope, or `<workspace>/.grok/hooks/agent-loop.json` for project scope, with no `matcher` field (Grok Build warns on a matcher for `Stop`). Grok Build merges every `*.json` file in each `hooks/` directory and loads handlers under both `Stop` and `stop` as the same event; the installer uses the dedicated file `agent-loop.json` so other hook files stay separate, replaces or removes its handlers under either spelling, and creates new registrations under `Stop`. Inside a repository Grok Build reads project hooks from the repository root down to the launch directory, except that outside a repository, or in a repository rooted at a filesystem or drive root, at or above a shared temporary directory such as `/tmp`, or (for a launch inside the home directory) at the home directory or one of its parents, Grok Build reads only the launch directory; pass that launch directory explicitly as `--workspace` in those cases rather than relying on the installer's Git-root default. When launched in the home directory, at a filesystem or drive root, in a shared temporary directory such as `/tmp`, or in a repository Git cannot open (such as one refused by `safe.directory`), Grok Build loads no project hooks; use user scope instead. Skill-frontmatter hook registration is not documented and is unverified.
- **Activation:** grant folder trust in an untrusted folder with `/hooks-trust` or `--trust` (recorded in `$GROK_HOME/trusted_folders.toml`, default `~/.grok/trusted_folders.toml`). The home directory and filesystem or drive roots count as trusted. In headless mode (`grok -p`), user hooks in `$GROK_HOME/hooks/` run without folder trust while project hooks require a trusted folder; in interactive sessions, both user and project hooks wait for an explicit folder-trust grant in any other folder. Confirm the hook in an interactive session with `/hooks`; `grok inspect` lists the hooks a headless run loads and marks a hook that still waits for folder trust in an interactive session, so it does not confirm that an interactive session runs the hook. Hook registration consent does not authorize persisted trust changes or disabling folder trust.
- **Modes and continuation:** in grok 2.0.6 (`945b2101f8a1`, public `1.0.97`), headless mode (`grok -p --trust --always-approve`, and `-r` to resume) fires the project `Stop` hook on genuine turn ends (`reason: "end_turn"`) and also fires an observe-only session-end `Stop` (`reason: "shutdown"`), which the hook ignores. A blocking `decision: "block"` reply starts a Stop-hook continuation round within the same turn (keeping the same `promptId` — this host's form of `SKILL.md`'s automatic turn) whose `Stop` carries `stop_hook_active: true`. In the probe runs each further grant started another Stop-hook continuation round: three consecutive rounds on an initial run and one round on a resumed run; `{}` grants no further round from this hook. In a workspace without a project hook file, a user hook in `~/.grok/hooks/` fires under `grok -p` without `--trust`, and `grok inspect --json` confirms user hooks follow `GROK_HOME`. In grok 2.0.25 (public 1.0.116), a headless run in `acceptEdits` mode without `--trust` fired the user hook and ran two consecutive rounds, until `stop: done`. Interactive TUI live firing and parity with headless mode are unverified.
- **Owner ID:** read `GROK_SESSION_ID` through a shell tool command and use its value as `owner:`:

  ```sh
  printf '%s\n' "$GROK_SESSION_ID"
  ```

  In the 2.0.6 headless project runs in **Modes and continuation**, this value equals `Stop`'s `session_id` and stays unchanged on `-r` resume; it also equalled `session_id` in the 2.0.25 run. In headless `acceptEdits` mode, 2.0.25 refused the command above even with `--allow 'Bash(printf *)'`, because it could not check a command that expands a variable against the permission rules. When the command is refused, do not guess an ID or change permissions: leave `owner:` empty and run within turns, or ask the user to approve the command. Availability and equality in interactive TUI sessions, after `/new` or `/clear`, and in subagent or forked sessions are unverified.
- **Continuation limits:** Grok Build documents a per-turn cap of eight Stop-hook continuation rounds (blocks or non-error feedback), after which the host overrides the gate and ends the turn without consulting `Stop` hooks again; the next user prompt starts a new turn and resets the counter. Live behavior at or past the eighth continuation round and parity in interactive mode are unverified. Apply pass 6's continuation-cap rule and the hook budget.
- **Completion wake:** start a waiter through the shell tool with `block_until_ms: 0` (the host also documents `monitor` for streaming events). In 2.0.6 headless mode (`grok -p`), a running background shell command appeared in `Stop`'s `backgroundTasks` array; when it finished after the turn ended, the process stayed alive and started a new model turn (`stop_hook_active: false`, new `promptId`, empty `backgroundTasks`). By default a headless run waits up to 10 minutes after the latest turn ends for background work (`--background-wait-timeout <secs>` overrides that limit), stops any work still running when the wait expires, and exits 1. On the daemon route, `--background-shell-timeout <secs>` replaces the overall wait limit and cannot be combined with `--background-wait-timeout`: it bounds only background shells and leaves the wait on background subagents unbounded. It counts from the end of the latest turn and starts again at each new turn or finished background task; on expiry the run stops the shells without starting a turn for them and does not fail because of them. Passing `--no-wait-for-background` exits as soon as the first turn ends and stops remaining background work without failing the run. Record the applicable limit under pass 5's **Waiter** rule. Interactive TUI wake behavior, `monitor` wake, and waiter survival across `-r` resume are unverified. Do not use `/loop` or `scheduler_create` to execute the queue (pass 5's **Scheduling boundary**).

## Antigravity

Register with:

```sh
python3 "$SKILL_DIR/scripts/install_hook.py" --host antigravity --scope "$SCOPE" --workspace "$WORKSPACE"
```

- **Configuration:** expect the named group `agent-loop` with a flat `Stop` handler array in `~/.gemini/config/hooks.json` for user scope or `<workspace>/.agents/hooks.json` for project scope. Use this configuration route; skill-frontmatter hook registration is unverified.
- **Activation:** if the CLI asks whether to trust the workspace, choose "Yes, I trust this folder". The print configuration in **Modes and continuation** loads project hooks without a pre-existing workspace entry in `trustedWorkspaces`; do not generalize that to other permission modes. In the IDE, inspect or toggle hooks through **... > Customizations > Hooks**; its exact project-trust approval procedure is unverified.
- **Modes and continuation:** in agy print mode (`-p --mode accept-edits`, with `--conversation` to resume), the project Stop hook fires on initial and resumed runs and `decision: "continue"` starts an automatic turn. In 1.5.2 this holds on resumed runs and on an initial run, where each further grant started another for two consecutive automatic turns. In 1.5.3, separate resumed runs produced eight and ten consecutive automatic turns, and on an initial run in a workspace without a project hook file the user Stop hook in `~/.gemini/config/hooks.json` fires, running with that configuration directory as its working directory, and its grant starts an automatic turn. The recorded print runs accepted the earlier empty-object no-op without an automatic turn. Use `{"decision":"stop"}` for no-continuation output under **Hook interface**; compatibility of that explicit payload in these historical builds is not established by those runs. CLI interactive and IDE interactive hook support is documented, but live firing and parity with this print configuration remain unverified.
- **Owner ID:** in the CLI, read the command runner's injected `ANTIGRAVITY_CONVERSATION_ID`:

  ```sh
  printf '%s\n' "$ANTIGRAVITY_CONVERSATION_ID"
  ```

  In the print configuration in **Modes and continuation**, this value equals Stop's `conversationId`, and resumed Stops retain that ID. Reading the variable again after resume, child-agent identity, and the variable's availability and equality in IDE tool commands remain unverified live.
- **Automatic-turn tracking:** the hook uses the sidecar's optional `pending` marker because Stop has no established automatic-turn flag. A grant sets it to the conversation ID; a matching marker classifies the next Stop as automatic, and an owned Stop that permits ending clears it. The established print configuration includes this set-and-clear sequence. Known limit: when a host cap or user interruption suppresses a granted continuation without another Stop, as the 1.5.3 cap in **Continuation limits** does, the marker stays set and the next human turn counts once as automatic, so that turn gets no missing-waiter continuation; later turns are classified correctly.
- **Continuation limits:** in agy 1.5.3 print mode, the host ran ten consecutive Stop-hook continuations after a human turn and silently dropped the eleventh grant: no further turn ran, no limit message appeared, the process exited 0 with status `SUCCESS`, and the dropped grant still counted against the hook budget. The agent gets no turn after the drop, so pass 6's continuation-cap rule cannot run; the state recorded by the last iteration stands, and the user's next message continues the loop. The CLI cap setting `maxStopHookContinuations` is present in the 1.3.3 implementation. The source and default of the observed value 10, the supported user-facing configuration route, reset behavior, the cap in 1.5.2 and the IDE's effective cap are unverified; do not invent a default or a flag to change it.
- **Completion wake:** in agy 1.5.3 print mode, a command started through `run_command` with a short `WaitMsBeforeAsync`, which the host runs as a background task, completed after the turn ended. The print process stayed alive, and the completion arrived as a system message that started a new model turn without human input; its first tool call came about 45 seconds after completion. A resume with `--conversation` displays a notice that background tasks were stopped, so do not expect a waiter to survive a resume; actual survival is untested. Wake in 1.5.2, in the interactive CLI and in the IDE is unverified. Stop's `fullyIdle` reports whether background work remains, not whether a particular queue waiter exists.

## Devin

Register with:

```sh
python3 "$SKILL_DIR/scripts/install_hook.py" --host devin --scope "$SCOPE" --workspace "$WORKSPACE"
```

- **Configuration:** expect both `Stop` and `SessionStart`, each using matcher groups with command hooks. User scope merges under `hooks` in `~/.config/devin/config.json`; project scope writes the hooks object directly to `<workspace>/.devin/hooks.v1.json`, without an outer `hooks` key. Use these hook files; skill-frontmatter registration is unverified.
- **Activation:** with workspace trust enabled, trust the directory interactively before using print mode; print mode cannot present the prompt and fails in an untrusted directory. `--respect-workspace-trust false` skips that check and is the explicit override used by the print configuration in **Modes and continuation**.
- **Modes and continuation:** in Devin 3000.12.17 print mode (`-p`, with `-r` to resume, and `--permission-mode accept-edits`), project hooks run with `--respect-workspace-trust false`, and so do the user hooks in `~/.config/devin/config.json` in a workspace without a project hook file. `Stop` fires on initial and resumed runs; on both, `decision: "block"` starts an automatic turn whose Stop has `stop_hook_active: true`, and each further grant started another, for two and four consecutive automatic turns from initial runs and eight from one resume. With `stop: done`, Stop returns `{}` with no automatic turn. `DEVIN_PROJECT_DIR` reaches the Stop hook and names the workspace, for project and user hooks. In 3000.17.27 print mode, under the same flags, the user hooks supplied the session's ID and ran two consecutive automatic turns, until `stop: done`. In the interactive CLI with `--permission-mode smart` and `--respect-workspace-trust false`, project `SessionStart` and `Stop` hooks fire; interactive continuation and parity with print mode remain unverified.
- **Permissions:** in 3000.12.17 print mode, `--permission-mode accept-edits` rejects every shell `exec` call, so the agent cannot run shell checks or start a waiter there. Use a permission mode that allows shell commands when items need them; in `smart` print mode, `exec` ran and the Stop hook fired, but continuation under `smart` is unverified.
- **Owner ID:** start a new session after registration and take the ID from the SessionStart context beginning `[agent-loop] This session's ID is <id>.` The registered hook returns that context through `hookSpecificOutput.additionalContext`; use the supplied ID for `owner:`. In the print configuration in **Modes and continuation**, the agent receives this ID and it equals later Stop events' `session_id`, including after `-r` resumes the same session. Child-agent identity remains unverified live. Do not substitute an inherited Claude session variable.
- **Continuation limits:** no numeric Stop-hook continuation cap is documented, and a cap above the eight consecutive automatic turns in **Modes and continuation** is unverified; do not assume unlimited continuation. Apply the hook budget and pass 6.
- **Completion wake:** Devin has no established shell wake route. In the 3000.12.17 interactive CLI in `smart` mode, a background `exec` command (`timeout: 0`) completed while the session was idle, and no Stop or model turn followed within about 130 seconds. In print mode the process exited before such a command completed, so print-mode wake is untested and the command's fate after exit is unknown. Background subagent completion notifies and resumes the parent through a separate mechanism; do not infer a shell-waiter wake from it.

## Factory Droid

Register with:

```sh
python3 "$SKILL_DIR/scripts/install_hook.py" --host droid --scope "$SCOPE" --workspace "$WORKSPACE"
```

- **Configuration:** expect both `Stop` and `SessionStart`, each using matcher groups with command hooks, under `hooks` in `~/.factory/settings.local.json` for user scope or `<workspace>/.factory/settings.local.json` for project scope. Droid reads project hooks from its working directory and, inside a Git repository, each parent up to the Git root. Hooks in this file add to those in the same directory's `hooks.json` and `settings.json`. Do not move them to `hooks.json`, where an event replaces the same event in `settings.json`. Skill-frontmatter registration is unverified.
- **Activation:** Droid documents that it reloads changed hook settings without a restart; have the user inspect the active hooks with `/hooks`. The interactive TUI runs no hooks until the user trusts the folder; `droid exec` runs project hooks without asking for trust. A `hooksDisabled: true` setting in force, or the organization setting `allowManagedHooksOnly`, stops these hooks.
- **Modes and continuation:** Droid documents that `decision: "block"` continues the turn with `reason` as the next instruction, and that the next `Stop` has `stop_hook_active: true`. In droid 1.39.0 `droid exec` on Linux, with a scripted model endpoint in place of a real model, `Stop` fired for project and user hooks on initial runs, and for project hooks on a run resumed with `-s`; each grant delivered `reason` to the model as the next instruction; `stop: done` and a used-up budget each ended the run normally. Continuation with a real model and interactive mode are unverified.
- **Owner ID:** use the ID from the latest SessionStart context beginning `[agent-loop] This session's ID is <id>.` Droid documents that this context reaches the model, and that `SessionStart` runs on startup, on resume, after `/clear` or `/new` (which start a session with a new ID) and after a compaction. In the 1.39.0 runs in **Modes and continuation**, the context reached the model, and its ID equalled Stop's `session_id` and stayed unchanged on `-s` resume. Identity in a fork is unverified. Without this context, as in a session started before registration, do not guess an ID: ask the user to start a new session, or take the ID from the context that a later compaction supplies. A session that another session started, such as a Task subagent, gets no ID because its turns never run `Stop`; do not own a loop there.
- **Continuation limits:** Droid documents no limit on consecutive Stop blocks; let the hook budget govern. A block still does not continue the turn when the user stops it, Droid ended it for repeating identical tool calls, a PreToolUse or PostToolUse hook ended it, or Droid could not save the prompt, a tool result or the hook feedback. One 1.39.0 `droid exec` run delivered twelve consecutive continuations, up to its queue budget; more are unverified.
- **Completion wake:** Droid has no established shell wake route: its hook documentation describes no wake of an idle model when a background shell command finishes. Wait for the result within the turn with a blocking command. Droid documents that a background Task's report starts a new turn in an idle parent session, which is unverified live; do not infer a shell-waiter wake from it.

## Amp

Register with:

```sh
python3 "$SKILL_DIR/scripts/install_hook.py" --host amp --scope "$SCOPE" --workspace "$WORKSPACE"
```

- **Configuration:** Amp runs the generated `agent-loop.js` plugin in `<workspace>/.amp/plugins/` for project scope or `${XDG_CONFIG_HOME:-$HOME/.config}/amp/plugins/` for local user scope. It calls `python3` with the absolute path to this installation's `loop_hook.py`. Keep that path available on the executor. Preview with `--dry-run`, which checks both local scopes for name conflicts. Check `plugins: list` for a personal or workspace plugin named `agent-loop`; do not shadow one. Uninstall before moving the skill or updating the plugin template; the installer refuses to overwrite or remove a different plugin.
- **Activation:** use Reload Configuration in the thread or restart Amp. Check `plugins: list` for the active `agent-loop` plugin and `agent.end` handler. A project plugin takes precedence over a same-named user plugin. For `amp --execute`, pass `--plugin-ready-timeout` where supported so the turn waits for plugin startup. Without an active plugin or workspace, use pass 2's within-turn fallback.
- **Owner ID:** take the exact `T-…` from the current Amp Thread URL supplied by the host. The plugin checks `event.thread.id`, not the message ID or the thread selected in the UI. A plugin continuation appears as a user message starting with `[agent-loop]`; treat it as hook feedback, never as human consent or a takeover request.
- **Continuation limits:** only `agent.end` with `status: "done"` can request another turn. The [Amp plugin contract](https://ampcode.com/docs/customize/plugins#agent-end-continue-after-a-turn-ends) allows five consecutive plugin continuations by default. A human message resets that count, not the queue budget. The plugin leaves the host limit unchanged. A grant counts against the budget even if the host ignores it. Live turn delivery and resume behavior across clients are unverified.
- **Completion wake:** `agent.end` gives no background-task signal. A waiting-only queue gets no continuation. Collect shell commands within the turn with `shell_command_status` and their returned PID where available. Rely on a later turn only for a supported completion notification, such as an asynchronous `Task` result when the tool promises delivery, or an explicit resume.
