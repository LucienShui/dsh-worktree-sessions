import { IconPlusOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import remoteInfo from './remote.js'

export const inject = ['remote', 'contextMenus', 'slots', 'workspaces', 'uiWorkspace']

export async function apply(ctx) {
  const unmountRemote = await ctx.remote.$mount(remoteInfo)
  const ui = ctx.inject(['remote.worktreeSessions', ...inject.slice(1)], registerMenu)
  try {
    await ui
  } catch (error) {
    await ui.dispose()
    await unmountRemote()
    throw error
  }
  return async () => {
    await ui.dispose()
    await unmountRemote()
  }
}

function registerMenu(ctx) {
  const zh = navigator.language.toLowerCase().startsWith('zh')
  const pending = new Set()
  const key = 'worktree-sessions.add'
  const unregisterIcon = ctx.slots.inject('contextMenu.icon', () =>
    ctx.slots.register({ name: 'contextMenu.icon', key }, IconPlusOutlineRegular),
  )
  const unregisterAction = ctx.contextMenus.register({
    id: 'worktree-sessions.same-directory',
    target: 'session',
    order: 550,
    observe: () => [ctx.workspaces.list],
    resolve: ({ sessionId }) => {
      if (ctx.workspaces.list.getSnapshot().archivedSessionIds.includes(sessionId)) return []
      return [{
        id: 'create',
        label: zh ? '在当前目录新建会话' : 'New Session in Current Directory',
        failureLabel: zh ? '无法在当前目录新建会话' : 'Could not create a Session in the current directory',
        icon: { key },
        disabled: pending.has(sessionId),
        async run() {
          if (pending.has(sessionId)) return
          pending.add(sessionId)
          try {
            const workspace = ctx.workspaces.list.getSnapshot().items.find(item => item.sessionIds.includes(sessionId))
            const result = await ctx.remote.worktreeSessions.create(sessionId, workspace?.workspaceId ?? null)
            if (!result.ok) throw new Error(result.error.message)
            ctx.uiWorkspace.openSession(result.value)
          } finally {
            pending.delete(sessionId)
          }
        },
      }]
    },
  })
  return () => {
    unregisterAction()
    unregisterIcon()
  }
}
