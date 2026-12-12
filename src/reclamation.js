import { isAbsolute, relative, sep } from 'node:path'

function within(root, directory) {
  const path = relative(root, directory)
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep))
}

// DSH 0.2.2-rc.5 schedules reclamation only when the checkout's creator
// is archived. Reconsider that creator when a later archive removes a user.
export async function reconsiderArchivedCreators(ctx, reclamation, sessionId, signal) {
  if (reclamation.host.retainOnArchive()) return
  const archived = new Set(ctx.workspaceRegistry.archivedSessionIds)
  if (!archived.has(sessionId) || archived.size < 2) return

  const records = await ctx.sessionQuery.listSessions(signal)
  const source = records.find(({ header }) => header.id === sessionId)
  if (!source) return
  const live = ctx.sessions.get(sessionId)
  const cwd = live ? ctx.workingDirectory.get(live) : await reclamation.directoryOf(source.header)
  if (!cwd) return

  for (const { header } of records) {
    signal.throwIfAborted()
    if (header.id === sessionId || !archived.has(header.id)) continue
    const owner = ctx.sessions.get(header.id)
    const creations = owner
      ? reclamation.projection.stateOf(owner).created
      : await reclamation.creationsOf(header.id, header)
    if (!creations.some(({ owned, worktree }) => owned && within(worktree.path, cwd))) continue

    const attempt = reclamation.attempts.get(header.id)
    if (attempt?.status === 'scheduled') await attempt.done
    signal.throwIfAborted()
    if (!ctx.workspaceRegistry.archivedSessionIds.includes(header.id)) continue
    if (reclamation.attempts.get(header.id)?.status !== 'removed') reclamation.schedule(header.id)
  }
}
