// DSH Host entry for 读脉. The session view is the primary interface; the
// reading_* tools expose the same store to an agent when a reader asks it to
// consult the notes, look up the original, or record a question/thread.

import { toolDefinitions } from './lib/tools.js'
import { registerReadCommand } from './lib/command.js'

export const name = 'reading-pulse'
export const inject = ['tools', 'commands', 'workingDirectory']

export function apply(ctx) {
  const workdir = ctx.get?.('workingDirectory')

  async function rootOf(exec) {
    const agent = exec?.agent ?? (exec?.session ? exec : undefined)
    if (agent && workdir?.ensure) {
      const root = await workdir.ensure(agent)
      if (typeof root === 'string' && root) return root
    }
    if (typeof exec?.cwd === 'string' && exec.cwd) return exec.cwd
    if (typeof process.cwd === 'function') return process.cwd()
    throw new Error('拿不到当前会话的工作区。')
  }

  for (const definition of toolDefinitions({ rootOf })) {
    ctx.effect(() => ctx.tools.register(definition))
  }

  const commands = ctx.get?.('commands') ?? ctx.commands
  if (commands?.register) {
    ctx.effect(() => registerReadCommand({ commands, rootOf }))
  }
}
