// /read is a small status/help command. It only reads the workspace; it never
// writes a row into the conversation log just to load panel data.

import { buildAiBrief } from './store.js'

export const READ_COMMAND_HINT = 'status [集数]'

export function parseReadInput(raw) {
  const value = String(raw ?? '').trim().replace(/^\/?read\b/i, '').trim()
  const parts = value ? value.split(/\s+/u) : []
  return { action: (parts[0] || 'status').toLowerCase(), args: parts.slice(1) }
}

export function registerReadCommand({ commands, rootOf }) {
  return commands.register({
    name: 'read',
    description: '读脉：/read status [集数] 查看当前阅读状态、理解卡点与未解线索。',
    input: { hint: READ_COMMAND_HINT },
    handler: async (invocation = {}) => {
      const { action, args } = parseReadInput(invocation.rawInput)
      if (action !== 'status') {
        return { kind: 'error', text: `用法：/read ${READ_COMMAND_HINT}` }
      }
      try {
        const root = await rootOf(invocation)
        const episode = args[0] ? Number(args[0]) : undefined
        if (episode !== undefined && (!Number.isInteger(episode) || episode < 1)) {
          return { kind: 'error', text: '集数必须是正整数，例如 /read status 2' }
        }
        const brief = buildAiBrief(root, { episode })
        return { kind: 'success', text: brief.text }
      } catch (error) {
        return { kind: 'error', text: `读脉状态读取失败：${error?.message ?? error}` }
      }
    },
  })
}
