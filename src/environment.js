import { parse } from 'smol-toml'

export const environmentFile = '.codex/environments/environment.toml'

export function readSetupScript(text) {
  const config = parse(text)
  if (config.version !== 1) throw new Error('Expected environment.toml version 1.')
  if (config.setup === undefined) return undefined
  const script = config.setup?.script
  if (typeof script !== 'string') throw new Error('Expected a string at setup.script.')
  return script.trim() ? script : undefined
}

export async function setupWorktree(ctx, agent, path, signal) {
  signal?.throwIfAborted()
  const file = await ctx.fs.resolve(environmentFile, { cwd: path, signal })
  if (!(await ctx.fs.lstat(ctx.fs.processPath(file), undefined, signal))) return
  const text = new TextDecoder().decode(await ctx.fs.readBytes(file, signal, 256 * 1024))
  const script = readSetupScript(text)
  if (script === undefined) return

  const policy = ctx.sandboxPolicy.resolve({ session: agent.session })
  const command = [await ctx.subprocess.resolveExecutable('bash', undefined, signal), '-c', script]
  const argv = policy.mode === 'danger-full-access'
    ? command
    : (await ctx.sandbox.confine(command, policy, signal)).argv
  const process = await ctx.subprocess.spawn({
    argv,
    cwd: path,
    env: { CODEX_WORKTREE_PATH: path },
    signal,
    graceMs: 1000,
    stdio: { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' },
  })
  const outcome = await process.done
  signal?.throwIfAborted()
  if (outcome.exitCode !== 0) {
    throw new Error(`setup.script exited with status ${outcome.exitCode ?? outcome.signal}.`)
  }
}
