# CLI dispatch hygiene

Use this reference to delegate work through a headless CLI. `SKILL.md` and
`dispatch.md` assign the source, model family, effort and speed scope; this file
carries that assignment into the invocation and checks the result. Apply the
common guards and the selected source's guidance on every dispatch: headless
spawns fail in ways an interactive terminal never shows (stdin/EOF, flag order,
model IDs, effort flags, auth checks, output capture).

Discover capabilities in the dispatch environment before using the guidance in
each source's section of this file. Confirm the installed product, its supported platform and
provider, current help/configuration schema, and a fresh applicable model
catalog. Use a flag, setting, output field or sandbox mechanism only when that
build and host support it. These are dispatch mechanisms, not requirements to
install a CLI or change persistent configuration. A catalog or configuration
records availability or selection; it does not prove which model or serving
tier handled a turn.

Shell commands in this file are **POSIX illustrations**, not universal command lines.
Replace placeholders and quote literal prompts, paths and JSON/TOML values for
the actual shell. Prefer an argument-vector process API when available. In
other shells or launchers, use their executable lookup, child environment and
stdin-close/null-input equivalents. Do not paste POSIX redirection or variable
assignment into a different shell unchanged.

- [Rules for every CLI](#rules-for-every-cli)
- [Claude Code: `claude -p`](#claude-code-claude--p)
- [Codex: `codex exec`](#codex-codex-exec)
- [Grok Build: `grok -p`](#grok-build-grok--p)
- [Devin: `devin -p`](#devin-devin--p)
- [Antigravity: `agy -p`](#antigravity-agy--p)
- [TRAE CLI: `trae-cli exec`](#trae-cli-trae-cli-exec)
- [Amp: `amp -x`](#amp-amp--x)
- [Factory Droid: `droid exec`](#factory-droid-droid-exec)

## Rules for every CLI

- **Availability**: resolve and identify the executable in the child's runtime
  (`command -v` in a POSIX shell), then check platform support and a supported
  credential route using that invocation's environment, provider and settings,
  as **Agent sources** in `dispatch.md` requires. A binary on the parent
  machine does not establish access in a remote host, container or other
  runtime. Saved-login status alone does not validate or rule out per-run
  credentials.
- **Prompt and EOF**: pass literal prompt text as one argument and close unused
  stdin with the launcher's supported mechanism (`< /dev/null` in POSIX).
  Do not interpolate a brief as shell code. An open pipe can leave the child
  waiting for EOF. For a long brief, use the source's supported file/stdin route,
  given in its section of this file, and close that stream after the input. Put the prompt directly after the
  print flag, after `--`, or before any multi-value flag; Claude's
  `--allowedTools` and `--disallowedTools` can swallow a following prompt.
- **Configuration and environment**: discover the effective configuration roots,
  profiles, project settings, managed restrictions and precedence from supported
  flags, environment variables and documentation. A default home path is an
  example, not the active path on every machine. Prefer supported invocation-scoped
  overrides for the assignment. Preserve the already authorized credential,
  provider and network/proxy route needed by the child without exposing secrets.
  Check what a launcher actually forwards; do not assume parent environment or
  host settings reach a remote child. Reuse existing or already-authorized setup.
  Examples do not imply authorization for new login, proxy or persistent settings
  setup, and do not require such changes.
- **Model and effort**: pass the version that **Selecting who runs a role** in
  `dispatch.md` selects, and set effort as that procedure directs, using an
  effort control only when it sets effort. This rule governs the invocation,
  model, effort and speed instructions in each source's section of this file:
  the version they name is this selected version. For A/B test runs, read the
  lowest-tier line in place of the top-tier line those sections name, pin its
  full ID, and set aside their bans on that line. Otherwise, use an alias only
  when its verified mapping selects the required version and tier. Use neither a bare
  family or partial name such as `gpt`, a router such as Grok Build's Auto or
  Devin `adaptive`, nor a Devin `fusion` lead/sidekick pairing. If the CLI
  rejects a delegated role's model ID, exclude that ID for this dispatch and
  apply steps 5–7 of that procedure again on the same CLI, which selects the
  next-newest eligible listed ID of the same model line. For an advisor
  dispatch that fails at run time, follow **Advisor model** in `advisor.md`.
- **Speed**: select Standard, Fast or Ultrafast as **Speed modes** in
  `dispatch.md` directs, the support check in **Matching and availability**
  there included. Take the control for an accelerated tier from the installed
  build's help or schema or the source's current documentation. Saved settings
  and defaults can affect headless runs; explicitly carry the authorized request
  without changing the assigned model, family, source or effort.
- **Reporting evidence**: the run records and catalog labels in each
  source's **Output and verification** help identify the model, effort and
  speed request the invocation carried; a label never establishes a
  serving tier.
- **Output and completion**: require exit 0, the format's terminal success
  event where defined, and the requested answer. Even all three can accompany
  a denied tool call. Verify each required outcome against this turn's stderr,
  tool results and deliverables. A denied, failed or skipped step blocks
  completion only while a required outcome remains unverified. An expected
  failure can itself be the required outcome.
  A run can take many minutes, and a time limit that expires first closes it
  with the task unfinished. Give the run as generous a timeout as you can, or
  use background execution with completion notification. A partial stream or
  truncated answer is not a completed deliverable.
- **Permissions**: choose an authorized mode that lets the role work without
  human approval, including routine commands it discovers during the task.
  Keep a working unattended mode rather than guessing a command allowlist.
  Where rules are needed, use the installed CLI's syntax. Suppressing prompts
  does not grant access. Verify the trust, tool rules and sandbox the child
  actually applies on launches, retries and resumes, even with file or stdin input.
  Preserve managed controls, deny and ask rules and required isolation.
  A sandbox is optional unless the task, the host or a policy requires its
  isolation. Reserve bypass modes for isolated runners, except for the
  `toolPermission` setting required under **Antigravity: `agy -p`**.
- **Reviewers running code**: give a reviewer or verifier that runs code its
  own disposable `git worktree` or artifact copy, holding the exact artifact
  under review, uncommitted changes included, and the access needed for tests,
  builds or reproductions. Where supported and authorized, use Codex or TRAE CLI
  workspace-write with required network access, Grok Build allow rules under the `workspace` sandbox
  profile, or Claude acceptEdits plus shell allow rules. Verify the host's
  effective enforcement. The brief
  prohibits editing the deliverable; never grant write access to the shared tree.
  Use Amp for a reviewer or verifier that runs code only in an isolated runner
  where unrestricted tool use is authorized and the shared tree is
  inaccessible, and give the role the disposable copy this rule requires.
  If it cannot execute, its verdict is low confidence.
- **Leaf delegates**: a non-bare child can load home and project instructions,
  skills and agent definitions, including skills that delegate work. Every brief
  prohibits further delegation unless expressly permitted. Removing Claude's
  native `Agent` and `Workflow` tools does not prevent Bash/CLI delegation; the
  brief must cover every route.
- **Rework**: a tool denial, sandbox failure or other setup error alone does
  not justify model or source fallback. Before retrying, confirm the run
  stopped and check partial effects. When a setup error blocks required work,
  correct the invocation or the child's environment within scope. If an
  optional sandbox still blocks the work, switch to an already authorized
  mode that meets **Permissions** without that sandbox. This exception
  overrides only the sandbox choice in the source's section.
  Retry only the unfinished work on the same source and model. Do not stop at
  diagnosis. If required access or isolation remains unavailable, use another
  authorized runtime or report the block.
  Resume the agent's own session with the same model, effort, tier, permissions
  and output settings except for the correction. For review fixes, pass the
  reviewer's issues verbatim.
  Claude uses `--resume <session_id>` from JSON `.session_id`; Codex uses
  `codex exec [exec-level options] resume <SESSION_ID> "<issues>"`, with the ID
  from `thread.started.thread_id` (capture `--json`, without `--ephemeral`, when
  rework is possible). Grok Build uses `-r <sessionId>` with JSON `.sessionId` (the
  closing `end` event's `sessionId` on `streaming-json`, or `session_id` on
  `stream-json` events); Devin's supported resume form is
  `-r <SESSION_ID>`; Antigravity uses
  `--conversation <conversation_id>` from JSON `.conversation_id` (or
  `stream-json` `init` `.conversation_id` / `result` `.result.conversation_id`);
  TRAE CLI, Amp and Factory Droid follow **Resume** in their respective sections.
  Try print-mode resume once where supported. If the ID is missing, resume
  fails or ignores print mode, or the session cannot apply the settings, start fresh with
  the original brief, current artifact and outstanding issues.

## Claude Code: `claude -p`

Read the [headless](https://code.claude.com/docs/en/headless),
[model](https://code.claude.com/docs/en/model-config),
[effort](https://code.claude.com/docs/en/model-config#adjust-effort-level) and
[subagent](https://code.claude.com/docs/en/sub-agents) references when checking
a new build or provider. Discover settings through the
[settings reference](https://code.claude.com/docs/en/settings), including a
supported `CLAUDE_CONFIG_DIR` override rather than assuming a home location.

- **Invocation**: where those options are supported, use
  `claude -p "<prompt>" --model <model-id> --effort <level>
  --permission-mode <mode> --permission-prompts none
  --output-format stream-json --verbose < /dev/null`. For a long brief,
  keep the flags and redirect `< brief.md` instead of `< /dev/null`; piped
  stdin adds input beside the argument. Put the prompt before tool lists.
- **Model**: an alias named after one model line selects the version of that
  line that the installed build recommends, subject to restrictions and to
  environment overrides such as `ANTHROPIC_DEFAULT_<LINE>_MODEL`. Use the alias
  of the top-tier line **Tiers.** in `dispatch.md` defines only after you verify
  that it resolves to the selected version; otherwise pin the full supported ID
  from `/model` or the model configuration reference. Cloud providers can map an
  alias differently, so pin their full ID. Do not use an alias that can resolve
  to more than one line, such as `best` or `default`, or any alias or ID for a
  tier **Tiers.** forbids.
- **Effort**: where exposed, pass `--effort <level>` and unset
  `CLAUDE_CODE_EFFORT_LEVEL` for the child or set it to the same level, because
  it overrides the flag. Check stderr and effective settings: builds can ignore
  an unknown flag value, emit `Unknown --effort value`, and still exit 0 while
  environment/settings/default effort remains in effect.
  Unsupported levels use the highest supported at or below the request.
  Inspect the effective cap: settings and organization limits take the lowest
  applicable cap across scopes, with `modelSettings.<model>.maxEffortLevel`
  replacing the same file's top-level cap for that model. Caps constrain flag,
  environment and frontmatter routes. Organization-cap warnings are suppressed
  in JSON output. A lower effective level is the level the invocation carries.
  `ultracode` is a separate mode, not an effort level.
- **Auth**: `claude auth status` returns 0 for a login and 1 otherwise; JSON
  `authMethod` identifies the method. `ANTHROPIC_API_KEY` takes precedence over
  subscription login in `-p`; `CLAUDE_CODE_OAUTH_TOKEN` from `claude
  setup-token` can replace browser login. `--bare` ignores OAuth/subscription
  credentials and skips automatic CLAUDE.md, skill, hook and subagent discovery.
  Supply an Anthropic API key through `ANTHROPIC_API_KEY` or an `apiKeyHelper`
  in `--settings`; Bedrock, Vertex and Foundry retain provider authentication.
  Select bare mode only when intended and supported credentials exist. If status
  passes but the child reports missing auth, check its bare/SIMPLE mode,
  provider and credential selection; resolve the mismatch or treat this
  invocation as unavailable.
- **Permissions**: pass a mode explicitly. Use `--permission-mode acceptEdits`
  for an editing worker with `--allowedTools` for required shell commands, such
  as `--allowedTools 'Bash(git rev-parse *)'`. `dontAsk` denies calls that
  still need approval. Where available, pass `--permission-prompts none` to
  prevent waits on a permission host and remove tools such as `AskUserQuestion`.
  Reserve `--dangerously-skip-permissions`/`bypassPermissions` for an isolated
  container or VM as a non-root user. A leaf needs `--disallowedTools Agent Workflow`
  after the prompt, plus the brief's prohibition on all delegation routes.
- **Speed selection**: Fast is a session setting, not a model ID. Request it for
  one run with `--settings '{"fastMode": true}'`, and unset
  `CLAUDE_CODE_DISABLE_FAST_MODE` for that child. This session setting is not
  saved. Request standard with `CLAUDE_CODE_DISABLE_FAST_MODE=1`; no settings
  key overrides that switch. `--settings '{"fastMode": false}'` is a weaker
  session-only off setting. The [fast mode
  reference](https://code.claude.com/docs/en/fast-mode) gives the models,
  providers and accounts that currently offer Fast; organizations can block it.
  Managed `fastModePerSessionOptIn: true` blocks it in `-p` even with settings.
  Interactive `/fast` saves a home setting. An ordinary local non-interactive
  run outside a cloud session requires its own settings opt-in, but use the off
  switch on every out-of-scope run rather than depending on that gate.
- **Output and verification**: plain `-p` prints final text; JSON puts it in
  `.result`. In the stream, require a terminal `result` with `subtype` `success`
  and `is_error: false`. Check `permission_denials` and the corresponding
  `tool_result` records: a denied Bash call can still leave a successful
  terminal result with a nonblank answer. For model evidence, read
  `.message.model` on assistant records whose `parent_tool_use_id` is null.
  `.modelUsage` is cumulative on resume and does not alone prove which model ran
  this invocation; compare prior totals. A small usage entry for a lower-tier
  model can be auxiliary and does not alone establish a delegated run on that
  model. Print mode can wait for background subagents/workflows up to
  `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS`.

  Check `fast_mode_state` (`on`, `off`, `cooldown`) and
  `fast_mode_disabled_reason` on init/result events, then each main-loop
  request's `usage.speed` (`fast`, `standard`, null). State `on` alone is
  insufficient: exhausted credits can leave it on while requests use standard;
  rate limits can also cause standard requests during cooldown. Unsupported
  models and fallback retries can run standard, and enabling Fast from an
  unsupported model can switch to the build's default Fast model. Check the
  main-loop model as well as request speed.

## Codex: `codex exec`

Use the [configuration](https://learn.chatgpt.com/docs/config-file/config-reference),
[precedence](https://learn.chatgpt.com/docs/config-file/config-basic),
[environment](https://learn.chatgpt.com/docs/config-file/environment-variables),
[non-interactive](https://learn.chatgpt.com/docs/non-interactive-mode),
[models](https://learn.chatgpt.com/docs/models),
[subagent](https://learn.chatgpt.com/docs/agent-configuration/subagents) and
[API Fast](https://developers.openai.com/api/docs/guides/fast-mode) references
alongside the installed CLI's help. Resolve the active state/configuration root,
including a supported `CODEX_HOME` override. Check
[platform sandbox prerequisites](https://learn.chatgpt.com/docs/agent-approvals-security)
before relying on a sandbox mode.

- **Invocation**: `codex exec -m <model-id> --effort <level> --service-tier
  <tier> -c 'approval_policy="never"' --sandbox <mode> --json -o <file>
  "<prompt>" < /dev/null`, with effort as **Effort**, the tier as **Speed
  selection**, and approval and sandbox controls as **Permissions** direct.
  Where the installed help lacks `--effort` or `--service-tier`, use the
  configuration key that its bullet names. A prompt argument with nonterminal
  stdin still reads to EOF and appends that input; always close stdin. For a
  long brief, replace only `"<prompt>" < /dev/null` with `- < brief.md`. Outside
  a Git repository, pass `--skip-git-repo-check`.
- **Model**: always pass `-m` because omission uses effective configuration and
  built-in defaults. Pin the full ID of the selected version of the top-tier
  line **Tiers.** in `dispatch.md` defines, from the current launcher,
  interactive `/model` picker or fresh applicable account catalog; no family
  alias is documented. `codex debug models --bundled` and the documentation's
  Models page describe capabilities, not account access. Never pick a model that
  **Tiers.** in `dispatch.md` forbids. A failed fetch or bundled fallback does
  not prove account unavailability; only a successful applicable catalog lacking
  that line establishes that the family is absent.
- **Effort**: when setting effort, pass `--effort <level>`, or `-c
  model_reasoning_effort=<level>` on a build without that flag;
  `--strict-config` makes a misspelled key fail instead of being ignored. Check
  the effort levels available for the selected model and client in `/model` or
  the catalog, and copy the exact token, such as lowercase `xhigh`. Do not raise
  the assigned effort merely because `max` or `ultra` is available. Max adds
  reasoning depth within one task; Ultra uses maximum reasoning and can delegate
  suitable work to subagents in supported Codex and ChatGPT clients. Verify the
  effective effort: configuration acceptance alone does not prove backend
  support or clamping. Do not invent levels or assume unsupported-level
  behavior. An omitted effort takes a default, which can be as low as `low`.
- **Auth**: `codex login status` returns 0 when saved credentials are present.
  Exec reuses them; `CODEX_API_KEY=<key> codex exec ...` supplies an API key for
  one run. Apply the common availability check to the selected credential route.
- **Permissions**: pass `--sandbox read-only` for research that must not write
  or `--sandbox workspace-write` for authorized edits and disposable test runs.
  The documented built-in exec default is read-only, but configuration can
  override it. Where authorized and supported, `--approve-for-me` requests
  automatic approval review and workspace-write in place of the approval and
  sandbox settings in **Invocation**. Do not pair it with `--sandbox` or
  `--yolo`: the same command level rejects the pair, and a later level's
  `--sandbox` overrides its sandbox.
  Network depends on effective configuration and managed policy;
  `-c sandbox_workspace_write.network_access=true` requests outbound command
  access where allowed. Reserve `danger-full-access` and
  `--dangerously-bypass-approvals-and-sandbox`/`--yolo` for isolated runners.
  Put exec-level overrides and `--sandbox` before `resume`. Verify the current
  `turn_context` where available: on an observed build, global `-a never`
  left `on-request` in effect, while the override in **Invocation** applied
  to both new and resumed turns. Do not require the retired `--full-auto` flag.
- **Speed selection**: keep the same model ID, and name the tier on every new
  and resumed run, because an omitted tier can inherit Project Fast. Pass
  `--service-tier fast -c features.fast_mode=true` for Fast, `--service-tier
  ultrafast -c features.ultrafast_mode=true` for Ultrafast and `--service-tier
  default` for Standard. Where the command lacks that flag, as `codex exec
  resume` does on observed builds, set the `service_tier` key to the same value
  with `-c`. Each feature key gates only its own mode. Check the model's
  advertised tiers in the live catalog, then the effective settings, profiles,
  feature gates and managed restrictions. The [speed
  reference](https://learn.chatgpt.com/docs/agent-configuration/speed) and the
  [API Ultrafast
  reference](https://developers.openai.com/api/docs/guides/ultrafast-mode)
  describe current support, but neither overrides those checks. Do not
  substitute `flex`, use the `ultra` effort to select Ultrafast, or rely on
  interactive `/fast` storage or TUI defaults to configure exec.
- **Output and verification**: `--json` emits JSONL on stdout. Capture stderr
  and read the final message from `-o`/`--output-last-message`.
  `--output-schema <file>` requests a final answer matching a JSON Schema.
  Require `turn.completed` and inspect each required `command_execution`
  item's final `status`, `exit_code` and output. The CLI can exit 0 after
  a command fails. Do not depend on one build's exact exit-code number. The
  exec header and usage events do not positively confirm the serving tier.
  Do not assume an unsupported-tier warning or fallback without build-specific
  evidence. API Fast accepts `fast` and `priority`, but API-key auth alone
  does not establish how this build transmits its configured tier.

## Grok Build: `grok -p`

Check the [headless](https://docs.grok.com/build/cli/headless-scripting),
[CLI reference](https://docs.grok.com/build/cli/reference),
[permissions](https://docs.grok.com/build/features/permissions),
[sandbox](https://docs.grok.com/build/features/sandbox) and
[settings](https://docs.grok.com/build/settings/reference) references, and the
user guide that the installed build extracts to `docs/user-guide/` under the
Grok home, against the installed build. The Grok home is `~/.grok` unless
`GROK_HOME` relocates it, and user settings live in its `config.toml`. A
project's `.grok/config.toml` contributes only the sections that the guide
lists for project scope, such as `[permission]` rules, and managed
`requirements.toml` values override both. `grok inspect` shows the
configuration the CLI discovers for a directory.

- **Invocation**: `grok -p "<prompt>" -m <model-id> --output-format json <
  /dev/null`, adding effort as **Effort** directs, with
  `GROK_DISABLE_AUTOUPDATER=1` in the child's environment, which suppresses
  update checks for that process without changing the saved `[cli] auto_update`
  setting. Put the prompt directly after `-p` or after `--`: a word after a flag
  that names a `grok` command, such as `update`, is read as that command, and
  the run is refused. A brief whose first word starts with `/` can run a command
  or skill instead of reaching the model; pass `--verbatim` when it must reach
  the model as literal text. For a long brief, omit `-p`/`--single` and pass
  `--prompt-file <file>`, which starts headless mode on its own and conflicts
  with `-p`; `-p` without a prompt reads stdin, and a prompt argument ignores
  piped stdin.
  Identify the executable with `--version` and `--help`: a command name such as
  `agent` can resolve to this CLI, to another product or to an older build.
  Confirm that it is the Grok Build CLI, then verify each control the
  call needs against its help and the user guide that build ships, because the
  help does not list every supported flag. Treat this source as unavailable
  through an executable that lacks a required control.
- **Model**: list IDs with `grok models` under the planned account and
  configuration, copy the selected version's base ID, and pass `-m` on every
  run, because without it a run takes a configured or saved default, which can
  be a router. Never pass `default` or a router such as Auto, which can hide the
  model that handled a request. The catalog also lists other model lines; such a
  line fills a role only when a row of **Task types** in `dispatch.md` names its
  family. In the observed rejection form, an ID the CLI cannot use fails with
  `Cannot use this model` and exit 1, and the message lists accepted IDs,
  including flat IDs that each name one variant; use such a list only to check
  IDs on the same model line. **Model and effort** in **Rules for every CLI**
  governs a rejection that identifies the requested ID as unusable.
- **Effort**: check the effort levels the selected model advertises in the
  installed build's model menu; a model accepts only the levels it lists. When
  **Selecting who runs a role** in `dispatch.md` sets effort, pass the level
  with `--effort` (alias `--reasoning-effort`), copying the token exactly, such
  as lowercase `xhigh`, or use one listed flat ID that carries that level,
  without `--effort`. Never combine a flat ID with an `--effort` of another
  level. When that procedure leaves effort unset, pass neither `--effort` nor an
  ID that carries a level.
- **Speed selection**: speed is a setting of the model, and a saved model
  setting can apply to a bare ID, so name the tier, Standard included, in the
  `-m` argument on every run. Use a form confirmed for the selected model on the
  installed build, such as a bracket setting on the base ID (`-m
  '<model-id>[fast=false]'` for Standard, quoted for the shell) or a listed flat
  ID that names the speed (for example, one ending in `-high-fast`). An observed
  run accepted the bracket form together with `--effort`. Models from a custom
  endpoint have no flat IDs. Do not strip a `-fast` suffix to derive a Standard
  ID that the build does not list. When no such form is confirmed, apply **Speed
  modes** in `dispatch.md`.
- **Resume**: resume rework as **Rework** directs, never with `-c`, which
  continues the newest session in the folder. A resumed session restores its
  saved sandbox profile and accepts only the same explicit `--sandbox`, except
  that a profile pinned in `requirements.toml` outranks the saved one. When
  Grok cannot restore the saved profile, it refuses the resume with an error
  that names the profile to pass. If the effective profile cannot meet the
  assignment, start fresh as **Rework** directs.
- **Auth**: to check a saved login, run `grok whoami` with the child's
  environment and Grok home, and confirm that it names the planned account. For
  an API key, a credential helper or a custom endpoint, verify the authorized
  route from the child's effective configuration against the installed guide's
  credential rules, which differ for inference and for model-list requests.
  Never print `auth.json`, a key or any other credential. For ordinary
  inference, a request takes the model's own `api_key`, then the first non-empty
  variable its `env_key` names, then the active session token from a login, then
  `XAI_API_KEY` when no session token is active. Managed configuration can
  refuse API-key auth. An authentication failure exits 1.
- **Permissions**: use the installed help's `--permission-mode` values
  (`default`, not `ask`, on observed builds). Check stderr for `permission
  required: …` even on exit 0. Plan mode can refuse edits before that warning.
  Which calls run without approval depends on the mode, the rules, the hooks and
  the command's target, as the installed guide lists; a shell command held by an
  `ask` rule or an asking hook can wait for a 600-second backstop before it is
  rejected. `--deny` rules win over allow rules and over always-approve. Reserve
  `--always-approve` (`--yolo`, `--permission-mode bypassPermissions`) for an
  isolated runner. For an editing worker, verify that the route applies
  `--permission-mode acceptEdits` or use scoped `--allow` rules for edits.
  Allow required commands separately. A literal Bash prefix can also match
  longer names. Use `--allow 'Bash(npm test *)'` for `npm test` with arguments.
  Where it meets the assignment, use `--sandbox workspace
  --cwd <checkout>`, which limits writes to the working directory, the Grok home
  and temporary directories. For a reviewer or researcher that only inspects,
  pass `--sandbox read-only`, which still permits writes to the Grok home and
  temporary directories; for one that runs code, apply **Reviewers running
  code** in **Rules for every CLI**. The sandbox is off by default, and its
  enforcement differs by operating system and kernel, so check the installed
  guide's limits for the host against what the role needs. A profile that cannot
  be applied either stops the run at startup or prints `warning: sandbox could
  not be applied: <reason>` on stderr and runs unenforced. Accept that run
  only if the effective mode was authorized, all required controls held and
  you verified every required outcome. For unfinished work, follow **Rework**
  in **Rules for every CLI**. Check folder trust before relying on project
  rules, instructions and skills. Project deny and ask rules can
  still apply in an untrusted folder on the daemon route. `--trust`
  grants that trust: outside a sandbox profile it saves the trust, and under a
  profile that protects the trust file it applies to the session only. Pass it
  only where trusting that checkout is authorized.
- **Leaf**: apply this rule only when the assignment requires a leaf. Pass
  `--no-subagents` and set `GROK_WORKFLOWS=0` in the child's environment,
  which remove the tools that start subagents and workflows; verify both
  controls against the installed build as **Invocation** directs. The child
  can still load installed skills, so the brief's prohibition on every
  delegation route stays required.
- **Output and verification**: `--output-format` takes `plain`, the default,
  `json`, `streaming-json`, `streaming-messages-json` and `stream-json`. Use
  `json` for the acceptance check. On success, its object holds `text`,
  `stopReason`, `sessionId`, `requestId` and `cwd`; `usage`, `num_turns` and
  `modelUsage` appear when the run recorded them. Require `stopReason`
  `end_turn`. Treat every other outcome as incomplete, including an
  error object `{"type":"error","message":…}`, which can carry a partial answer
  as `text`; a hook stop, whose object carries `stopReason` `hook_blocked` or
  `hook_stopped` and an `error`; `cancelled`, `max_tokens`, `refusal` or any
  stop reason you do not recognize; and no output. The exit status is 1 for an
  error, 130 after SIGINT and 143 after SIGTERM. When streaming, use
  `streaming-json` and apply the same check to its closing `end` event, which
  carries `stopReason` and `sessionId`; an `error` event or a stream with no
  closing event is incomplete. A `stream-json` `result` line cannot establish
  completion, because an answer cut short by `refusal` or `max_tokens` still
  ends with `success`. `modelUsage` keys name the models whose usage the run
  recorded; they show neither effort nor speed, and no documented output field
  reports the serving tier. On a run that could not delegate, compare the keys
  with the ID that the installed build reports for the selected model, and check
  how it reports a variant before reading a different spelling as another model;
  an observed run reported a bracket request under its bare model ID. On a run
  that could delegate, another key shows a switch only with separate evidence
  that ties it to the assigned agent. When `modelUsage` is absent or
  `usage_is_incomplete` is set, verify the model from other run evidence or
  treat it as unverified. If the evidence identifies a different serving model,
  the substitute never fills the role. Report the mismatch under **Reporting**
  in `dispatch.md` and apply **Failure at run time** there or, for an advisor,
  step 5 of **Advisor model** in `advisor.md`.
- **Usage limits**: when an error names a usage limit and states when it
  resets, keep the provider's wording and apply **Stated end** in
  `dispatch.md` to the scope that the message reports when you check source
  eligibility. For the failed dispatch, apply **Failure at run time** there,
  or step 5 of **Advisor model** in `advisor.md` for an advisor. Check a limit
  with no stated end again as **Skipped sources** in `dispatch.md` directs.

## Devin: `devin -p`

Check [models](https://docs.devin.ai/cli/models),
[configuration](https://docs.devin.ai/cli/reference/configuration/config-file)
and [permissions](https://docs.devin.ai/cli/reference/permissions) when checking
a new account or build.

- **Invocation**: `devin --model <model-uid> --permission-mode <mode>
  --export <path> -p -- "<prompt>" < /dev/null`, under a timeout, adding
  the trust flag before `-p` as **Permissions** directs. Use a private export
  path for each run. Print mode runs one turn.
  `--` separates the prompt from subcommands. For a long brief, keep `-p`
  and replace `-- "<prompt>"` with `--prompt-file <file>`. Prompt stdin is
  undocumented.
- **Model and effort**: fetch `devin models list --format json` with the planned
  account and copy the full UID for the selected version. `--model` also accepts
  loose aliases, family slugs and partial names; do not use them. A family alias
  resolves to that family's latest version but leaves effort/speed ambiguous.
  Effort is encoded in the UID; no dedicated effort flag, environment variable
  or config key is exposed. When setting effort, select the exact listed UID
  that carries that level; never synthesize `<model>-<level>` from naming
  patterns.
  Interactive `Alt+T`, `/model` and `/fusion` controls do not set headless effort.
  Never use the `adaptive` router or a `fusion` lead/sidekick pairing.
- **Defaults and resume**: pass the exact UID on new runs and resumes.
  `DEVIN_MODEL`, user `agent.model` (which interactive `/model` saves) or a team
  default model can select a default; the built-in default can be a model
  outside the assigned family. A resume without `--model` keeps its saved model.
  Do not depend on unverified family-preference reuse. `/fast` can switch to
  another model instead of selecting the assigned model's Fast variant. `-c` is
  `--continue`, not a Codex-style configuration override.
- **Auth**: check the supported `devin auth status` with the child's effective
  configuration and existing credentials. No API-key environment route is
  documented for `-p`;
  `WINDSURF_API_KEY` is documented for ACP. Successful login can coexist with
  `CLI access is disabled for this user`; treat that invocation as unavailable.
- **Permissions**: print mode cannot show a workspace-trust prompt; pass
  `--respect-workspace-trust false` only where trusting that workspace is
  authorized. Choose the narrowest applicable mode, such as `accept-edits` for
  edits or `normal` for read-only work. Where authorized, use scoped
  `permissions.allow` rules such as `Exec(git --version)` for commands. Skip
  `smart`: beyond workspace edits, it prompts unless a model judges an action
  safe. `dangerous` (`bypass`, `yolo`) auto-approves tools and belongs in an
  isolated runner. Under a sandbox (`--sandbox`, or an organization requiring
  it) only `autonomous` exists: pass `--sandbox --permission-mode autonomous`
  and expect `edit`/`write` to prompt. If the sandbox cannot start, the CLI
  refuses to run. Follow **Rework** in **Rules for every CLI**. Organization
  deny/ask rules apply in every mode, including dangerous; set a timeout and
  treat a stall as failure.
- **Speed selection**: for an accelerated tier, choose the exact catalog
  variant, labelled with that tier, of the UID that Devin's **Model and effort**
  selects, and for Standard its exact standard counterpart. Suffixes are not the
  contract: a catalog can label either a `-fast` or `-priority` variant Fast.
  Copy the current catalog's exact UID and label instead of deriving or
  rejecting a UID from its suffix. An unlabelled speed variant is unconfirmed.
  If the catalog labels no variant with the selected tier, apply **Matching and
  availability** in `dispatch.md`. Treat rejection or fallback from the
  requested UID as failure to carry that assignment, rather than assuming its
  tier.
- **Output and verification**: print mode outputs the response, with no JSON
  response mode. `--export <path>` writes ATIF conversation data after each
  turn. Record `session_id` for resume and match the turn's `steps[].tool_calls`
  to `observation.results`. Check stderr for `warning: rejected a tool call that
  requires confirmation`: even `accept-edits` can return a nonempty response and
  exit 0 after rejecting a command under an `ask` rule. Whether the export
  establishes served-model identity remains unconfirmed. Treat an output-limit
  warning or truncated response as incomplete and check exit status; no full
  exit-code contract is documented. Catalog UID/label establishes the offered
  variant, not actual serving; do not require a separate speed field when the
  catalog identifies the tier through its label. Print output has no documented
  serving receipt. `/session-stats` reports billed-turn models in
  interactive/ACP hosts, not a documented print-mode receipt.

## Antigravity: `agy -p`

Check the [CLI reference](https://antigravity.google/docs/cli/reference),
[headless](https://antigravity.google/docs/cli/headless),
[models](https://antigravity.google/docs/models),
[permissions](https://antigravity.google/docs/permissions) and
[sandbox](https://antigravity.google/docs/sandbox) references against the
installed build. CLI settings live at `~/.gemini/antigravity-cli/settings.json`
(with no documented environment variable relocating that directory), global
customizations at `~/.gemini/config/`, and project customizations at `.agents/`;
`--settings` applies a session-only JSON object (inline or file path) without
saving it.

- **Invocation**: `agy --model <model-id>
  --settings '{"toolPermission":"always-proceed"}' --output-format stream-json
  --disable-slash-commands -p "<prompt>" < /dev/null`. `agy` installs to
  `~/.local/bin/agy`, which minimal non-login shells may omit from `PATH`. `-p`
  requires a non-empty prompt argument and ignores stdin when a prompt is given;
  passing `-p` without a prompt (including with piped stdin) exits 2, and
  `-p ""` exits 1. For a long brief, replace only `-p "<prompt>" < /dev/null`
  with `< brief.md` or use `--input-format stream-json` with NDJSON input. Pass
  `--disable-slash-commands` so a brief starting with `/` does not trigger slash
  command or skill expansion. `--print-timeout` defaults to `0s` (no limit).
- **Model**: query the live catalog with `agy models` or `agy --output-format
  json models` (global `--output-format` must precede the `models` subcommand)
  and find the selected version there, which matches **Tiers.** in
  `dispatch.md`. Always pass `--model` explicitly so saved `settings.json`
  defaults do not apply; an unknown model exits 1 rather than falling back.
  Access to a model depends on the sign-in method and on the plan, the project
  and region, or the endpoint behind it, such as an authorized
  `GOOGLE_GEMINI_BASE_URL`. Check the selected model's access for the effective
  credentials against the models reference; the model list alone does not
  establish that an API key can run it. Do not use `Orchestrator` multi-model
  entries or any model **Tiers.** in `dispatch.md` forbids for the role.
- **Effort**: `agy` accepts a suffixed catalog slug (`--model <model>-<level>`),
  a base slug with `--effort <level>`, or matching slug and `--effort`; a base
  slug without `--effort` uses the model's default level. A conflicting suffix
  and `--effort`, or an effort level the selected model does not publish (check
  `agy models`), exits 1 at startup. `--effort` applies to the current session
  only and is never saved.
- **Auth**: cached OAuth credentials in the OS keyring are the default; a
  headless `-p` run with no cached credentials and no controlling TTY fails fast
  with `authentication required`. Gemini API key mode requires both
  `"modelProvider": "gemini"` (in settings or `--settings`) and
  `GEMINI_API_KEY`; Google Cloud ADC uses `AGY_ADC_AUTH=true`. Zero-quota `agy
  --output-format json models` or `agy -p "/usage" --output-format json` checks
  catalog and account access without spending tokens under OAuth/ADC (under
  `GEMINI_API_KEY`, `/usage` exits 2 and `models` checks only that the key is
  non-empty, not valid).
- **Permissions**: explicitly set `toolPermission` to `always-proceed` in
  `--settings` for every headless dispatch, including retries and resumes.
  Headless runs automatically deny requests that need confirmation. Neither
  saved defaults, `--dangerously-skip-permissions` nor `request-review` with
  a command allowlist substitutes for this setting. For edits, add `--mode accept-edits`.
  Merge other session settings into the same object. Omitted keys inherit
  saved settings. Preserve managed controls and existing `deny` and `ask`
  rules (`Deny > Ask > Allow`). For required reads outside the workspace,
  add `read_file(<absolute-path>)` to `permissions.allow` only for authorized paths.
  For strictly read-only work, deny `write_file(*)`, `command(*)`, `mcp(*)`
  and `execute_url(*)` in `permissions.deny`; `--mode plan` does not enforce
  read-only access. For **Reviewers running code**, deny `write_file(*)` and
  enforce the shared-tree restriction separately: shell commands can write.
  Verify any required sandbox actually works; `--sandbox` can have no effect
  when the OS lacks support.
  Prohibit further delegation (`swarm`, `invoke_subagent`, `define_subagent`,
  `run_workflow`, and CLIs) in every leaf brief.
- **Speed selection**: apply **Speed** in **Rules for every CLI**.
  `runningLightSpeed` controls TUI progress animation only and requests no
  serving tier.
- **Output and verification**: verify `.init.permission_mode` against
  **Permissions**. Inspect `.step_update.tool_info` for the command or path,
  errors and output. Require exit 0 and, for each turn, a terminal `result`
  with `.result.status` of `SUCCESS` and a nonblank `.result.response`.
  Check `.result.denied_actions` even on `SUCCESS`: a denial can leave the
  response empty, and a tool can fail without a denial entry.
  Inspect `.result.error` and `.result.finished_reason`
  on failure (exit 1 for startup/configuration, 2 for CLI usage, 3 for mid-turn
  API errors or `--print-timeout`).
  `--json-schema` requires an object-root schema (`"type": "object"`).
  With the default `--print-timeout 0s`, print mode waits for non-daemon
  background tasks before exiting. Local `init` and catalog fields record
  outgoing selection, not independent backend serving identity.

## TRAE CLI: `trae-cli exec`

Check the installed build's help, configuration schema, configuration roots and
live account catalog before invoking it. The executable can be installed as
`trae-cli`, `traecli`, `traex` or `trae-agent`, commonly under `~/.local/bin`,
which minimal non-login shells may omit from `PATH`. Identify it by `--version`,
which prints `traecli ...`, and `--help`, which names `TRAE CLI`, and use the
identified name wherever this section writes `trae-cli`. `TRAE_HOME`, `~/.trae`
by default, holds shared configuration: `traecli.toml`, `<name>.traecli.toml`
profiles, `skills/`, `agents/` and `rules/`. `TRAECLI_HOME`, `$TRAE_HOME/cli`
by default, holds CLI runtime state: `auth.json`, `sessions/`,
`state_5.sqlite` and `models_cache.json`. A project's `.trae/traecli.toml`
loads only in a trusted directory. `--ignore-user-config` skips the base user
`traecli.toml` and the selected profile, and keeps saved credentials.

- **Invocation**: `trae-cli -a never exec -C <dir> -s <mode> --json -o <file>
  -m <model-id> -c model_reasoning_effort=<level> <leaf-flags> -- "<prompt>"
  < /dev/null`, without the effort override when **Selecting who runs a role**
  in `dispatch.md` leaves effort unset, and with `<leaf-flags>` as
  **Permissions** defines it. Put `--` before a prompt argument so a brief
  starting with `-` or matching a subcommand such as `review` is not parsed as
  an option or subcommand. Always close unused stdin: piped stdin is appended
  to a prompt argument as a `<stdin>` block, and a run with neither a prompt nor
  stdin exits 1. No `--prompt-file` flag exists; for a long brief,
  pass `-` as the prompt and redirect the file to stdin (`... - < brief.md`).
  Do not start a brief with `/`, which can invoke a skill or custom command.
  Outside a Git repository, pass `--skip-git-repo-check`. Use ordinary `exec`
  for a brief, not `review` or `exec review`, whose options differ, unless that
  review interface can carry the whole assignment. Follow installed help for
  flag placement: `-a`/`--ask-for-approval` and `--search` are global options
  and precede `exec`; on a resumed run, `-C`/`--cd`, `-s`/`--sandbox`,
  `-p`/`--profile` and `--add-dir` precede `resume`; `exec` rejects
  `--no-daemon` with exit 1; and the help of both the top level and `exec`
  lists `--shell-tool-timeout`.
- **Model**: retrieve model IDs and account access with `trae-cli models --json`
  from the dispatch directory using the same effective provider, account,
  configuration and transport as the dispatch (reproducing relevant settings
  through supported overrides, because `models` and `debug models` reject `-p`
  in their own options, or using another verified catalog interface). A listing
  alone does not establish access: where the output supplies an access
  assessment for the candidate, treat the candidate as runnable only when that
  assessment confirms access. Read effort and speed metadata with `trae-cli
  debug models --remote` under the same effective settings where the build
  supports it, which forces a provider fetch; plain `debug models` does not
  establish freshness, and `debug models --bundled` prints compiled-in fallback
  metadata, not account availability. When a matching fresh catalog or access
  check cannot be established, apply **Skipped sources** in `dispatch.md`. Pass
  `-m` on every run with the exact listed ID, its `name` or `config_name`, of
  the version that **Model and effort** in **Rules for every CLI** selects,
  because a run without `-m` uses a default that can be a model outside the
  assigned family or tier. For an advisor, pin the full ID of the model that
  **Advisor model** in `advisor.md` selects. An ID the CLI cannot resolve fails
  at startup with exit 1 and `code -32600`; **Model and effort** governs that
  rejection.
- **Effort**: the CLI has no `--effort` flag, and passing one exits 1. When
  **Selecting who runs a role** in `dispatch.md` sets effort, pass `-c
  model_reasoning_effort=<level>` with the exact token that the effort metadata
  from **Model** advertises for the selected model; the tokens differ between
  model versions, and a level gap falls under step 6 of that procedure. Check
  the token against that metadata before dispatch: `--strict-config` rejects
  unknown configuration keys, but an observed run accepted an invalid effort
  value and exited 0 without establishing what effective effort ran. An
  effective effort setting can also come from configuration or a profile, so
  check the effective configuration. When no effective effort setting applies, a
  run falls back to the model's `default_reasoning_level`.
- **Auth**: check the credential, provider, transport and a fresh live catalog
  in the child's effective environment, as **Availability** in **Rules for
  every CLI** directs. `trae-cli login status` exits 0 for a saved login and 1
  otherwise. `trae-cli doctor --no-network --json` reports authentication
  status and `trae-cli doctor network` reports transport status, without
  printing credentials. Check an environment-variable or token route that the
  installed build documents in the same way. Never print `auth.json` or any key.
  Diagnose authentication and transport failures separately, and reuse only
  already authorized network and proxy settings, including `no_proxy` rules
  where a host proxy intercepts the TRAE endpoint.
- **Permissions**: headless `exec` sets `approval_policy` to `never` by
  default. Omit `--permission-mode`: `exec` rejects `--permission-mode default`
  with exit 1, and `--permission-mode auto` sends eligible on-request approvals
  to an auto-reviewer subagent. Configuration and profiles can change these
  defaults, so verify the run's effective approval, permission and sandbox
  policy. Pass `-s read-only` for inspection that must not write, and
  `-s workspace-write` for authorized edits and disposable worktree test runs,
  adding `-c sandbox_workspace_write.network_access=true` only when outbound
  access is authorized and required. Reserve `-s danger-full-access`,
  `--permission-mode bypass_permissions` and
  `-y`/`--dangerously-bypass-approvals-and-sandbox` (`--yolo`, which overrides
  `-s` without a warning) for externally isolated runners. Check the host's OS
  sandbox prerequisites before relying on a sandbox mode: on observed Linux
  builds, filesystem-restricted modes require a compatible bubblewrap (`bwrap`)
  on `PATH` or bundled `traecli-resources/bwrap`. Without either, an `exec`
  run exited 0 even though the shell tool exited 101 with
  `bubblewrap is unavailable`. On that error, check the release for a compatible
  `bwrap`, such as `dependencies/bwrap` beside the resolved executable. If
  present, retry with its directory first on `PATH` for the CLI process only.
  `<leaf-flags>` is empty unless the assignment requires a leaf. For a leaf,
  the `multi_agent` and `multi_agent_v2` features are on by default, and on
  observed builds `--disable multi_agent --disable multi_agent_v2` alone left
  the collaboration tools available. `<leaf-flags>` is then
  `-c features.multi_agent_v2.max_concurrent_threads_per_session=1` and one
  `--disallowed-tool` for each collaboration tool that the installed build
  lists, such as `collaboration__spawn_agent`, `collaboration__send_message`,
  `collaboration__followup_task`, `collaboration__wait_agent`,
  `collaboration__interrupt_agent` and `collaboration__list_agents`. The
  leaf's brief prohibits every delegation route, including the collaboration
  tools, workflows, schedule tools, skills and external CLIs.
- **Speed selection**: read the selected model's `service_tiers` and
  `additional_speed_tiers` in the metadata that **Model** retrieves; empty lists
  show no accelerated tier. A `-c service_tier=...` override can start without a
  warning whether or not it takes effect, so after the run compare the requested
  tier with the per-turn records that **Output and verification** names.
- **Resume**: resume rework with `trae-cli -a never exec -C <dir> -s <mode>
  resume --json -o <file> -m <model-id> -c model_reasoning_effort=<level>
  <leaf-flags> <THREAD_ID> - < issues.md`. Repeat the original profile and
  access overrides as **Invocation** directs. Pass the `thread.started.thread_id`
  UUID from the original run's `--json` stream, never `--last`, which can select
  another concurrent session. Omit `--ephemeral` on any run that may need rework.
- **Output and verification**: `--json` streams JSONL to stdout, with events
  such as `thread.started`, `turn.started`, `queue.status`, `item.*` and
  `turn.completed`, and terminal failure events such as `turn.failed` and
  `turn.interrupted`. `-o`/`--output-last-message` writes the final assistant
  message, and `--output-schema <file>` requests a schema-constrained answer
  where the installed build supports it. Stderr can carry startup warnings on a
  run that exits 0. Accept a run only when the CLI exits 0, the stream ends with
  `turn.completed` and the final answer is delivered. Check `command_execution`
  items for the required outcomes even on success. Ordinary `exec --json`
  output omits `model`, `reasoning_effort` and `service_tier`. For a run without
  `--ephemeral`, the `threads` table in `$TRAECLI_HOME/state_5.sqlite` and the
  rollout JSONL under `$TRAECLI_HOME/sessions/` record saved and applied
  settings. In the rollout, inspect the current `turn_context` and, where
  present, match `token_usage_record.payload.turn_id` to the current turn before
  reading `payload.model_identity.modelBackendVariant`; treat cumulative
  `token_count` entries as thread history unless a per-turn delta isolates the
  entry, and note that `thread_settings_applied` entries may lack a turn ID.
  These local records establish applied settings only as far as they expose
  them, and stay distinct from independent backend serving proof.
- **Usage limits**: under backend load, `queue.status` waiting events show that
  the run is queued, not failed, so give the run a generous timeout. A depleted
  `dailyQuota` in the model catalog can lower the run's priority under
  contention; treat it as a hard limit only when the provider reports a
  hard-limit error. When an error
  names a usage or rate limit and states when it resets, keep the provider's
  wording and apply **Stated end** in `dispatch.md` to the scope and period
  that the message reports. For the failed dispatch, apply **Failure at run
  time** there, or step 5 of **Advisor model** in `advisor.md` for an advisor.
  Check a limit with no stated end again as **Skipped sources** in
  `dispatch.md` directs.

## Amp: `amp -x`

Check the [execute mode](https://ampcode.com/docs/cli/execute-mode),
[models and subagents](https://ampcode.com/docs/models-and-subagents),
[plugins](https://ampcode.com/docs/customize/plugins) and
[tools](https://ampcode.com/docs/tools) references and the installed build's
`amp --help` before invoking it. User settings live in the default settings
file that `amp --help` names (`~/.config/amp/settings.json` on observed Linux
builds). `--settings-file <file>` or `AMP_SETTINGS_FILE` replaces that file for
the run.

- **Invocation**: `amp -x "<prompt>" --model <provider/name> --effort <level>
  --stream-json --no-archive-after-execute < /dev/null`, without `--effort`
  when **Selecting who runs a role** in `dispatch.md` leaves effort unset, with
  the speed request as **Speed selection** directs and the settings file as
  **Permissions** directs. `amp -x` runs a local thread in the current
  directory: for a local dispatch, start it in the assigned workspace and omit
  `--executor`. Use an orb (`-ox`/`--orb-execute`) or a runner only when that
  runtime is intended, and only through an interface that captures the
  terminal outcome and the evidence that **Output and verification**
  requires: without `--stream-json`, `-ox` returns once the orb thread starts,
  and a runner launch can return a thread URL while the agent is still
  working. For a long brief, omit
  the prompt argument and redirect the file to stdin (`amp -x --model
  <provider/name> ... < brief.md`). A prompt argument with piped stdin delivers
  both, so close stdin whenever a prompt argument carries the brief. A prompt
  argument that starts with `-` fails as an unknown option, and `--` does not
  separate it; pass such a brief as `--execute=<prompt>` or on stdin. On the
  observed build, a prompt that starts with `/` reached the model as text. A
  child that `amp -x` starts from inside an Amp thread is a separate top-level
  thread, not linked to the parent thread.
- **Model**: list models with `amp models --json` under the dispatch's account
  and settings; each entry has `id`, `name`, `efforts`, `defaultEffort`, `fast`
  and `available`. Pass `--model` when creating a new thread, with the full
  `provider/name` `id` of the version that **Model and effort** in **Rules for
  every CLI** selects, from an entry with `available: true`, because a new
  thread without a model selection starts on the account's effective New Threads
  Start On setting (`startModel` in the catalog output). An ID without the
  provider prefix fails at startup with exit 1. An unknown ID, or one whose
  entry has `available: false`, creates a thread and then fails with a `result`
  event that has `is_error: true`, and exit 1; **Model and effort** governs that
  rejection. The catalog also lists other providers' model lines; such a line
  fills a role only when a row of **Task types** in `dispatch.md` names its
  family. Select the model with `--model`. Never pass a named agent mode with
  `--mode`, such as `low`, `medium`, `high`, `ultra`, `claude-code` or a plugin
  mode, for any role: each named mode bundles a model that the caller does not
  choose.
- **Effort**: when **Selecting who runs a role** in `dispatch.md` sets effort,
  pass `--effort <level>` with a token from the selected entry's `efforts`
  list, such as lowercase `xhigh`; a level gap falls under step 6 of that
  procedure. Amp refuses an unsupported level before a thread starts, with
  exit 1 and a message that lists the available efforts, and refuses
  `--effort` without a model selection with exit 1. When that procedure leaves effort
  unset, omit `--effort`; the run then takes the entry's `defaultEffort`.
- **Auth**: check live authentication in the child's environment with
  `amp models --json`, which also fetches the catalog, or with `amp usage`;
  each exits 1 when the credential is invalid. `amp account list` reads only
  local state and exits 0 with an invalid key. `AMP_API_KEY` overrides every
  saved login, with no fallback, and needs an access token that starts with
  `sgamp_`; the CLI rejects the session token that `amp login` stores. Never
  print a key or a saved credential. `Couldn't connect to the Amp server`
  reports a transport failure: diagnose it separately from authentication, and
  reuse only an already authorized proxy route, such as the `amp.proxy` user
  setting or the process's HTTP(S) proxy variables.
- **Permissions**: local Amp has no built-in filesystem sandbox and runs
  tools without approval by default. Where deprecated `amp.permissions`
  rules still apply, `amp permissions test` checks the rule for a tool and
  its arguments without running it. Use `--context thread` for `amp -x`.
  An `ask` match alone establishes neither execution nor rejection. Use Amp
  for a role that edits or runs code only in a disposable worktree or an
  isolated runner where unrestricted tool use is authorized. For reviewers
  and verifiers, apply **Reviewers running code** in **Rules for every CLI**.
  For a role that must not write, the restriction rests on the brief and on
  tool removal, which does not stop writes through `shell_command`. Make each required
  tool exclusion with `amp.tools.disable` or an `amp.tools.enable` glob
  allowlist in a file passed with `--settings-file`. That flag replaces only
  the user settings file, so copy that file first and add only the keys the
  run needs. Before dispatch, check the effective workspace and managed
  settings: workspace settings override user settings, and managed settings
  combine their lists with local ones. A policy plugin's `tool.call` hook
  covers only tools that run on the local client, orb or runner; it never
  fires for tools that run on Amp's servers, such as `Task`, `create_thread`,
  `read_thread`, `tool_search`, `code_exec` and `skill`, so exclude those
  through the settings. When the run depends on a policy plugin, pass the
  installed build's `--plugin-ready-timeout`, because without it the turn can
  start before plugins finish loading, and dispatch only when the installed
  build establishes that the policy is active when the turn starts. If any
  required tool restriction cannot be established, use another eligible
  route. Confirm the effective tools against the `tools` list of the
  `system` `init` event. For a leaf, disable each delegation tool the
  installed build offers, such as `Task`, `create_thread`,
  `send_thread_message`, `wait_for_threads`, `read_thread` and
  `subagent_stop`, together with `tool_search` and `code_exec`, which can
  reach deferred tools that the init list does not show, or pass an
  `amp.tools.enable` allowlist without them. The leaf's brief prohibits every
  delegation route, including `Task`, thread tools, plugin tools, skills and
  external CLIs.
- **Speed selection**: the live record of a model's speeds is the **Speed**
  control in Amp's model selector, or the `speeds` list that Amp's external API
  returns for each model to an authorized access token. The `fast` field of `amp
  models --json` is not such a record: an observed catalog gave `fast: false`
  for every model, including one whose thread recorded Fast turns. The inference
  connection and workspace policy can also rule out an accelerated tier. Request
  Fast with `--fast` (alias `--features fast`), and Ultrafast with the
  `--features` value that Amp currently documents for it. Both apply only to new
  threads. No flag requests Standard: a new thread without a speed flag takes
  the start speed that Amp's current documentation and the workspace's settings
  give. After the run, read `usage.features` on the turn's assistant messages in
  `amp threads export <thread-id>`: it records an accelerated request, and
  `fast-not-served` there shows that the message ran without Fast. The absence
  of that marker does not establish accelerated service, and neither does the
  stream's `usage.service_tier`.
- **Resume**: resume rework with `amp threads continue <thread-id> -x "<issues>"
  --stream-json < /dev/null`, or with the issues redirected to stdin in place of
  the argument. Launch it from the original runtime and workspace, reuse the
  original settings override, and apply **Permissions** to the resumed
  invocation, including `--plugin-ready-timeout` where the policy requires it.
  Take the thread ID from `session_id` in the original run's `--stream-json`
  output, never `--last`, which continues the last thread in the checkout.
  `threads continue` refuses an archived thread, and `amp -x` archives its
  thread by default, so pass `--no-archive-after-execute` on any run that may
  need rework, or unarchive the thread with `amp threads archive <thread-id>
  --unarchive`. A continued thread keeps its saved model and effort and rejects
  `--model` and `--effort`, so continue without them. Before continuing, confirm
  with `amp threads export` that the saved model and effort match the original
  dispatch, and that `meta.features`, the thread's saved features, holds the
  authorized accelerated tier, or no accelerated tier for Standard. On a match,
  the continued turn inherits that speed; on a mismatch, dispatch fresh as
  **Rework** directs. After the turn, check its assistant messages as **Speed
  selection** directs. Verify model and effort from the export, because the
  observed resume's `init` `agent_mode` did not name the model.
- **Output and verification**: `--stream-json` emits JSONL once the turn
  starts, as the [streaming JSON schema](https://ampcode.com/docs/cli/streaming-json)
  defines. Read the `system` `init` event for `cwd`, `session_id` and
  `tools`; `assistant` events can carry `message.usage`; the terminal
  `result` event carries `subtype` (`success`, or `error_during_execution` or
  `error_max_turns` on failure), `is_error`, `num_turns`, and `result` on
  success or `error` on failure. The `result` event is the only signal that
  the run is over. A startup failure can produce only stderr and a nonzero
  exit. `session_id` is the thread ID (`T-…`). The CLI exits 0 when the agent
  finishes its turn and 1 when the run fails. Accept a run only when it exits
  0 and the `result` event has `is_error: false` and `subtype` `success`.
  Check its `result` for the requested answer and inspect `tool_result`
  records for rejected calls and failed commands even on success.
  On a new thread, compare `init` `agent_mode`, when present,
  with the requested model. Effort appears only in `amp threads
  export <thread-id>`, under `meta.modelPin` and `meta.threadModel` (`model`,
  `reasoningEffort`); in the export, inspect `usage.model` on the assistant
  messages of the assigned turn. These records show the selection, not
  independent proof of the serving model.
- **Usage limits**: treat a usage-limit or exhausted-credit error that stops
  execution as a failed dispatch, and read it from stderr and any terminal
  `result` event; the exact messages are unverified. When an
  error names a usage limit and states when it resets, keep the provider's
  wording and apply **Stated end** in `dispatch.md` to the scope that the
  message reports. For the failed dispatch, apply **Failure at run time**
  there, or step 5 of **Advisor model** in `advisor.md` for an advisor. Check
  a limit with no stated end again as **Skipped sources** in `dispatch.md`
  directs.

## Factory Droid: `droid exec`

Check the [headless reference](https://docs.factory.com/docs/droid-exec/overview)
and `droid exec --help` for the installed build.

- **Auth and catalog**: check `droid doctor --checks auth --json` and query
  `droid.list_models` with empty params in a separate [JSON-RPC process](https://docs.factory.com/docs/droid-exec/stream-jsonrpc-reference)
  (`droid exec --input-format stream-jsonrpc -o stream-jsonrpc`) under the
  dispatch's account and settings. Use the response's `result.models`, not
  the model list in help, which can omit available versions. Run the assignment
  separately: JSON-RPC takes session settings from requests and can ignore
  the dispatch flags below.
- **Model, effort and speed**: pin the full `id` of an enabled, concrete entry
  for the selected version, provider and speed. Match speed by the catalog
  label, never by constructing an ID. Exclude `disabledReasoningEfforts` from
  `supportedReasoningEfforts` before selecting `-r`. For a custom provider,
  verify its model mapping and effort control separately; do not assume `-r`
  applies.
- **Invocation**: `droid exec --cwd <dir> -m <id> -r <level> -o stream-json
  <access-options> "<prompt>" < /dev/null`. Omit `-r <level>` when effort
  is unset. For a long brief, replace the prompt argument with `-f <file>`.
- **Permissions**: for `<access-options>`, omit `--auto` for read-only work.
  Use `--auto low` for ordinary file edits or `--auto medium` for authorized
  builds and tests. Neither `--auto` nor `--cwd` isolates the workspace.
  For **Reviewers running code**, enforce the shared-tree write restriction
  outside Droid. An effective `ask` can stop even `--auto high`. On a tool
  denial (`permission_denied`), follow **Rework**.
- **Leaf**: omit `--mission` and include `--only-tools <ids>` for the tools
  the assignment needs. Inspect `currentlyAllowed` with `--list-tools -o json`
  using the dispatch's `--cwd`, settings, model, autonomy and `--only-tools`
  list. The `init` tool list can include unavailable tools. Verify that no
  delegation or workflow tool is available directly or through `Script`;
  if you cannot establish this, use another eligible route. The brief must
  still prohibit delegation through the shell.
- **Resume**: add `-s <session_id>` from the original stream to the same
  invocation under **Rework**. In `droid exec`, `-r` sets effort.
- **Output and verification**: check `model`, `reasoning_effort` and `cwd` on
  `system` `init`. Require a terminal `completion` with `completion_reason`
  `completed` and the requested answer in `finalText`. An `error` event can
  carry the only failure notice. Inspect `tool_result` and `tool_call_counts`
  even on completion: a failed `Script` can leave the counts empty, and a
  successful one can wrap a failed call. Check the required result itself.
  Compare `usage.by_model` with the selected ID and check `child_usage` for
  unexpected delegation. Usage records do not prove the serving speed.
