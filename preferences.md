# Project preferences

- 合并 PR：本项目中由 agent 创建的 `zhuocun/agent` PR，在必需的 CI 检查全部通过、且没有未解决的有效审查意见后，由协调者直接 squash 合并，无需逐个征求 zhuocun 批准。改动超出已同意的范围，或需要数据库迁移、新密钥时，仍先询问。(Approved by zhuocun, 2026-12-26)

- Worker model, by kind of work. All UI, UX and other design work that depends strongly on aesthetic judgment uses the newest available Opus at Medium effort (changed from High by zhuocun, 2026-12-26). Opus only designs: checking how faithfully a build matches the design is done by Grok (stated by zhuocun, 2026-12-27). All other work uses the newest available Grok at High effort. Before each launch, take the newest version of that line from the current model list. Never record model versions or IDs in saved rules, because they go out of date. Pass the model and effort explicitly on every launch, including forks and subagents. Any other model or effort needs zhuocun's approval first. (Stated by zhuocun, 2026-12-26; replaces the 2026-12-25 Grok-only rule)

- Never run Grok in Fast mode; use normal speed. (Stated by zhuocun, 2026-12-27; replaces Fast mode for the web refactor)

- Liquid Glass web refactor only: run as many Grok workers at High effort in parallel as is reasonable, wherever they do not edit the same files. This includes the fidelity checks. UI design uses Opus Medium, as above. (Stated by zhuocun, 2026-12-26; fidelity checks moved to Grok 2026-12-27)
