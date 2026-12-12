import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { createSessionInDirectory } from './session.js'
import { installWorktreePrompt } from './worktree-prompt.js'

export default class WorktreeSessions extends TypertRemoteService {
  static inject = ['agents', 'sessionController', 'workingDirectory', 'workspaceRegistry', 'systemPrompt', 'fs']

  constructor(ctx) {
    super(ctx, 'worktreeSessions')
    installWorktreePrompt(ctx)
  }

  @Remote({
    resources: {
      session: sourceId => sourceId,
      workspace: (_sourceId, workspaceId) => workspaceId ?? undefined,
    },
  })
  async create(source, workspaceId) {
    const ctx = this.ctx
    return createSessionInDirectory(ctx, source, workspaceId)
  }
}
