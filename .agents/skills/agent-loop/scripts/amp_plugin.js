import { execFileSync } from 'node:child_process'

export const description = 'Continue an active agent-loop queue in its owning Amp thread.'

export default function (amp) {
    amp.on('agent.end', (event) => {
        const root = amp.system.workspaceRoot
        if (!root || event.status !== 'done' || !event.thread?.id) return

        try {
            const output = execFileSync('python3', [__HOOK_PATH__, 'hook'], {
                input: JSON.stringify({ session_id: event.thread.id, cwd: amp.helpers.filePathFromURI(root) }),
                encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'],
            })
            const { reason } = JSON.parse(output)
            // The loop's own budget is the limit; Amp would otherwise stop after five turns in a row.
            if (reason) return { action: 'continue', userMessage: reason, maxContinuations: Number.MAX_SAFE_INTEGER }
        } catch {
            amp.logger.log('Cannot run the agent-loop hook. Check the workspace, Python and installed hook path.')
        }
    })
}
