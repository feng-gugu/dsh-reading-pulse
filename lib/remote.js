// Host half of the 读脉 view. The Client mounts the contract in
// remote-contract.js; this Typert service exposes the same store operations
// used by the model tools.

import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { DESCRIPTORS } from './remote-contract.js'
import {
  VERSION, snapshot, getEpisodeData, getChapter, searchBook, setProgress,
  selectBook, setEpisodeState, setQuestionState, saveThread, deleteThread,
  appendEvidence, saveNote, deleteNote, importBook,
} from './store.js'

const initializers = []

function markRemote(proto, name) {
  const context = {
    kind: 'method',
    name,
    static: false,
    private: false,
    addInitializer(fn) { initializers.push(fn) },
  }
  Remote(name)(proto[name], context)
}

class ReadingPulseRemote extends TypertRemoteService {
  static inject = ['agents', 'typert', 'workingDirectory']

  constructor(ctx) {
    super(ctx, 'readingPulse')
    for (const initializer of initializers) initializer.call(this)
    ctx.typert.register({
      package: 'dsh-reading-pulse',
      face: 'host',
      schemas: [],
      model: { services: [], events: [], objects: [] },
      invocations: DESCRIPTORS,
    })
  }

  agent(id) {
    const agent = this.ctx.agents.get(id)
    if (!agent) throw new Error('会话尚未加载或已关闭，请重新打开会话后重试。')
    return agent
  }

  async rootOf(id) {
    const workdir = this.ctx.get('workingDirectory')
    const agent = this.agent(id)
    if (!workdir?.ensure) throw new Error('宿主没有工作区服务（workingDirectory）')
    return await workdir.ensure(agent)
  }

  identity(sessionId) {
    this.agent(sessionId)
    return { ok: true, plugin: 'dsh-reading-pulse', version: VERSION, apiVersion: 1 }
  }

  async getSnapshot(sessionId, request = {}) {
    return snapshot(await this.rootOf(sessionId), request)
  }

  async getEpisode(sessionId, request = {}) {
    await this.agent(sessionId)
    const root = await this.rootOf(sessionId)
    const episode = getEpisodeData(root, Number(request.episode))
    if (!episode) return { ok: false, code: 'episode-not-found', message: '找不到这一集。' }
    return { ok: true, episode }
  }

  async getChapter(sessionId, request = {}) {
    await this.agent(sessionId)
    return getChapter(await this.rootOf(sessionId), request)
  }

  async searchBook(sessionId, request = {}) {
    await this.agent(sessionId)
    return { ok: true, hits: searchBook(await this.rootOf(sessionId), request) }
  }

  async setProgress(sessionId, request = {}) {
    await this.agent(sessionId)
    return setProgress(await this.rootOf(sessionId), request)
  }

  async selectBook(sessionId, request = {}) {
    await this.agent(sessionId)
    return selectBook(await this.rootOf(sessionId), request.bookId)
  }

  async setEpisodeState(sessionId, request = {}) {
    await this.agent(sessionId)
    return setEpisodeState(await this.rootOf(sessionId), request)
  }

  async setQuestionState(sessionId, request = {}) {
    await this.agent(sessionId)
    return setQuestionState(await this.rootOf(sessionId), request)
  }

  async saveThread(sessionId, request = {}) {
    await this.agent(sessionId)
    return saveThread(await this.rootOf(sessionId), { ...request, by: 'reader' })
  }

  async deleteThread(sessionId, request = {}) {
    await this.agent(sessionId)
    return deleteThread(await this.rootOf(sessionId), request.id)
  }

  async appendEvidence(sessionId, request = {}) {
    await this.agent(sessionId)
    return appendEvidence(await this.rootOf(sessionId), { ...request, by: 'reader' })
  }

  async saveNote(sessionId, request = {}) {
    await this.agent(sessionId)
    return saveNote(await this.rootOf(sessionId), { ...request, by: 'reader' })
  }

  async deleteNote(sessionId, request = {}) {
    await this.agent(sessionId)
    return deleteNote(await this.rootOf(sessionId), request.id)
  }

  async importBook(sessionId, request = {}) {
    await this.agent(sessionId)
    return importBook(await this.rootOf(sessionId), request.path)
  }
}

for (const name of Object.getOwnPropertyNames(ReadingPulseRemote.prototype)) {
  if (name === 'constructor') continue
  if (!DESCRIPTORS.some((descriptor) => descriptor.method === name)) continue
  markRemote(ReadingPulseRemote.prototype, name)
}

export default ReadingPulseRemote
