import { Service } from '@deepseek-ai/cordis'
import { reconsiderArchivedCreators } from './reclamation.js'
import WorktreeService from '@deepseek-ai/dsh-experimental-worktree'
import { environmentFile, setupWorktree } from './environment.js'

export default class WorktreesWithEnvironment extends WorktreeService {
  pendingSetup = new WeakMap()

  async [Service.init]() {
    await super[Service.init]()
    this.ctx.inject(['workspaceRegistry', 'sessionQuery', 'sessions', 'workingDirectory'], ctx => {
      const lifetime = new AbortController()
      let queue = Promise.resolve()
      ctx.on('workspace/session-archived', ({ sessionId }) => {
        queue = queue.then(async () => {
          lifetime.signal.throwIfAborted()
          if (this.reclamation) await reconsiderArchivedCreators(ctx, this.reclamation, sessionId, lifetime.signal)
        }).catch(error => {
          if (!lifetime.signal.aborted) ctx.logger.warn('Could not reconsider shared worktree cleanup: %s', error.message)
        })
      })
      ctx.effect(() => async () => {
        lifetime.abort()
        await queue
      })
    })
  }

  async create(agent, request = {}, signal, onPhase) {
    const previous = this.pendingSetup.get(agent.session)
    const retry = previous?.request.name === request.name
      && previous?.request.from === request.from
      && previous !== undefined
      && this.ctx.workingDirectory.get(agent.session) === previous.checkout.path

    const checkout = retry
      ? previous.checkout
      : await super.create(agent, request, signal, onPhase)
    this.pendingSetup.set(agent.session, { request: { ...request }, checkout })
    onPhase?.('checkout')
    try {
      await setupWorktree(this.ctx, agent, checkout.path, signal)
    } catch (error) {
      signal?.throwIfAborted()
      throw new Error(`${environmentFile} initialization failed in ${checkout.path}: ${error.message}`, { cause: error })
    }

    this.pendingSetup.delete(agent.session)
    return checkout
  }
}
