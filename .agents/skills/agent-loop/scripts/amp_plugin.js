import { execFileSync } from 'node:child_process'

export const description = 'Continue an active agent-loop queue in its owning Amp thread.'

export default function (amp) {
    amp.on('agent.end', (event) => {
        const root = amp.system.workspaceRoot
        if (!root || event.status !== 'done' || !event.thread?.id) return

        try {
            const cwd = amp.helpers.filePathFromURI(root)
            const output = execFileSync('python3', [__HOOK_PATH__, '--host', 'amp'], {
                input: JSON.stringify({ thread: { id: event.thread.id }, status: event.status, cwd }),
                encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'],
            })
            const result = JSON.parse(output)
            if (result.action === 'continue') return result
        } catch {
            amp.logger.log('Cannot run the agent-loop hook. Check the workspace, Python and installed hook path.')
        }
    })
}
