// Dependency-free Typert contract shared by the Host remote service and the
// Client mount table. Keep this file and the table in src/client.js aligned.

function scalar(validate) {
  return {
    parse(value) {
      validate(value)
      return value
    },
    safeParse(value) {
      try {
        validate(value)
        return { success: true, data: value }
      } catch (error) {
        return { success: false, error }
      }
    },
  }
}

const sessionIdSchema = scalar((value) => {
  if (typeof value !== 'string' || value.length === 0) throw new Error('sessionId must be a non-empty string')
})

const requestSchema = scalar((value) => {
  if (value === undefined || value === null) return
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('request must be a plain object')
})

const payloadSchema = scalar(() => {})

function strictCodec(typeSymbol, schema) {
  return { mode: 'strict', typeSymbol, create: () => schema }
}

function parameter(name, schema) {
  return { name, wire: name, source: 'json', codec: strictCodec(name, schema) }
}

/** [method, withRequest] — every method receives sessionId first. */
export const REMOTE_METHOD_SPECS = [
  ['identity', false],
  ['getSnapshot', true],
  ['getEpisode', true],
  ['getChapter', true],
  ['searchBook', true],
  ['setProgress', true],
  ['selectBook', true],
  ['setEpisodeState', true],
  ['setQuestionState', true],
  ['saveThread', true],
  ['deleteThread', true],
  ['appendEvidence', true],
  ['saveNote', true],
  ['deleteNote', true],
  ['importBook', true],
]

export const DESCRIPTORS = REMOTE_METHOD_SPECS.map(([method, withRequest]) => ({
  id: `dsh-reading-pulse#readingPulse/${method}`,
  namespace: 'readingPulse',
  service: 'readingPulse',
  method,
  invocation: { kind: 'direct' },
  parameters: withRequest
    ? [parameter('sessionId', sessionIdSchema), parameter('request', requestSchema)]
    : [parameter('sessionId', sessionIdSchema)],
  result: strictCodec('ReadingPulsePayload', payloadSchema),
}))

export const TYPERT_REMOTE = { package: 'dsh-reading-pulse', descriptors: DESCRIPTORS }
