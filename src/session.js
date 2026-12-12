import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'

export async function createSessionInDirectory(ctx, source, workspaceId) {
  const registry = ctx.workspaceRegistry
  const workspace = registry.list().find(item => item.sessionIds.includes(source.id))
  if ((workspace?.id ?? null) !== workspaceId || registry.archivedSessionIds.includes(source.id)) {
    throw new RemoteError('worktreeSessions/source-changed', 'The source Session is archived or its workspace changed. Refresh the sidebar and try again.', {})
  }

  const directory = ctx.workingDirectory.get(source)
  const request = workspace ? { workspaceId: workspace.id } : { cwd: directory }
  const { sessionId } = await ctx.sessionController.create(request)
  try {
    const agent = ctx.agents.get(sessionId)
    if (!agent) throw new Error('The new Session is unavailable.')
    // The header stays rooted at the project so the native sidebar retains its membership.
    await agent.runMaintenance(signal => ctx.workingDirectory.set(agent, directory, signal))
    return sessionId
  } catch (error) {
    try {
      await registry.archiveSession(sessionId)
    } catch (archiveError) {
      throw new RemoteError('worktreeSessions/setup-failed', `Session ${sessionId}: ${error.message}. Archiving also failed: ${archiveError.message}`, {})
    }
    throw new RemoteError('worktreeSessions/setup-failed', error.message, {})
  }
}
