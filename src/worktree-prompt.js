import { dirname } from 'node:path'

const contextName = 'worktree-sessions:first-turn'

async function linkedWorktree(fs, directory, signal) {
  for (let root = directory; ; root = dirname(root)) {
    signal?.throwIfAborted()
    const info = await fs.lstat('.git', { cwd: root }, signal)
    if (info) {
      if (info.type !== 'file') return false
      const marker = await fs.resolve('.git', { cwd: root, signal })
      const text = new TextDecoder().decode(await fs.readBytes(marker, signal, 4096))
      const gitDir = /^gitdir: (.+)\r?$/m.exec(text)?.[1]?.trim()
      if (!gitDir) return false
      const metadata = fs.processPath(await fs.resolve(gitDir, { cwd: root, signal }))
      return (await fs.lstat('commondir', { cwd: metadata }, signal))?.type === 'file'
        && (await fs.lstat('gitdir', { cwd: metadata }, signal))?.type === 'file'
    }
    if (dirname(root) === root) return false
  }
}

export function worktreePrompt(directory) {
  return `本会话的工作目录是 Git 工作树：${JSON.stringify(directory)}

首次读取、搜索或修改项目文件前，先将 shell 工具的 workdir 设为上述路径，并运行 pwd 确认目录。接下来的项目命令也应通过 workdir 指定此路径，项目内的相对路径以此为基准。

如果任务依赖的仓库或文件在当前工作树中缺失，请按当前工作树的 AGENTS.md 进行初始化。只有任务明确需要读取其他检出中的资料时，才单独指定那个路径。`
}

export function installWorktreePrompt(ctx) {
  const verified = new WeakMap()
  const firstTurn = agent => ctx.agents.turnBoundaryOf(agent.session).lastTurn === 1
  const text = ({ agent }) => {
    if (!agent || !firstTurn(agent)) return ''
    const directory = verified.get(agent.session)
    return directory && directory === ctx.workingDirectory.get(agent.session) ? worktreePrompt(directory) : ''
  }
  ctx.systemPrompt.context({
    name: contextName,
    order: ctx.systemPrompt.getContextOrder('WORKING_DIRECTORY') + 1,
    required: true,
    interpolate: false,
    text,
  })
  ctx.on('system-prompt/assemble', async (_assembly, context, next) => {
    const assembly = await next()
    const { agent, modelSelection, signal } = context
    if (!agent || !modelSelection || !firstTurn(agent)) return assembly
    const directory = ctx.workingDirectory.get(agent.session)
    try {
      if (await linkedWorktree(ctx.fs, directory, signal)) verified.set(agent.session, directory)
      else verified.delete(agent.session)
    } catch (error) {
      signal?.throwIfAborted()
      verified.delete(agent.session)
      ctx.logger.debug('Could not check first-turn worktree: %s', error.message)
    }
    return {
      ...assembly,
      contexts: assembly.contexts.map(entry => entry.name === contextName ? { ...entry, text: text(context) } : entry),
    }
  })
}
