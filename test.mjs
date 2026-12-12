import assert from 'node:assert/strict'
import test from 'node:test'
import { readSetupScript, setupWorktree } from './src/environment.js'
import { createSessionInDirectory } from './src/session.js'

function fixture(directory, workspaceId = 'project', setupError) {
  const source = { id: 'source' }
  const agent = { runMaintenance: run => run(new AbortController().signal) }
  const calls = []
  let nextId = 0
  const ctx = {
    workspaceRegistry: {
      list: () => workspaceId ? [{ id: workspaceId, sessionIds: [source.id] }] : [],
      archivedSessionIds: [],
      archiveSession: async id => calls.push(['archive', id]),
    },
    sessionController: {
      create: async request => {
        calls.push(['create', request])
        return { sessionId: `new-${++nextId}` }
      },
    },
    agents: { get: () => agent },
    workingDirectory: {
      get: session => {
        assert.equal(session, source)
        return directory
      },
      set: async (target, path) => {
        assert.equal(target, agent)
        calls.push(['directory', path])
        if (setupError) throw setupError
      },
    },
  }
  return { ctx, source, calls }
}

test('sessions share a worktree and retain project membership with separate IDs', async () => {
  const { ctx, source, calls } = fixture('/worktrees/one/subfolder')
  assert.equal(await createSessionInDirectory(ctx, source, 'project'), 'new-1')
  assert.equal(await createSessionInDirectory(ctx, source, 'project'), 'new-2')
  assert.deepEqual(calls, [
    ['create', { workspaceId: 'project' }],
    ['directory', '/worktrees/one/subfolder'],
    ['create', { workspaceId: 'project' }],
    ['directory', '/worktrees/one/subfolder'],
  ])
})

test('project main directory uses the same action', async () => {
  const { ctx, source, calls } = fixture('/project')
  await createSessionInDirectory(ctx, source, 'project')
  assert.deepEqual(calls, [['create', { workspaceId: 'project' }], ['directory', '/project']])
})

test('unassigned session starts in its effective directory', async () => {
  const { ctx, source, calls } = fixture('/standalone', null)
  await createSessionInDirectory(ctx, source, null)
  assert.deepEqual(calls, [['create', { cwd: '/standalone' }], ['directory', '/standalone']])
})

test('stale or archived source is refused before creating', async () => {
  const { ctx, source, calls } = fixture('/project')
  await assert.rejects(createSessionInDirectory(ctx, source, 'wrong-project'), /workspace changed/)
  ctx.workspaceRegistry.archivedSessionIds.push(source.id)
  await assert.rejects(createSessionInDirectory(ctx, source, 'project'), /archived/)
  assert.deepEqual(calls, [])
})

test('failed setup archives the incomplete session and reports the error', async () => {
  const { ctx, source, calls } = fixture('/missing', 'project', new Error('Directory unavailable'))
  await assert.rejects(createSessionInDirectory(ctx, source, 'project'), /Directory unavailable/)
  assert.deepEqual(calls.at(-1), ['archive', 'new-1'])
})

const exampleEnvironment = [
  'version = 1',
  'name = "fixture"',
  '[setup]',
  "script = '''",
  'cd "${CODEX_WORKTREE_PATH}"',
  "bash scripts/setup-worktree.sh'''",
].join('\n')

test('reads the Codex multiline setup script', () => {
  assert.equal(readSetupScript(exampleEnvironment), 'cd "${CODEX_WORKTREE_PATH}"\nbash scripts/setup-worktree.sh')
  assert.equal(readSetupScript('version = 1'), undefined)
  assert.throws(() => readSetupScript('version = 1\n[setup]\nscript = 2'), /setup.script/)
})

test('waits for Bash setup in the new checkout under the session sandbox', async () => {
  const calls = []
  const policy = { mode: 'workspace-write' }
  const ctx = {
    fs: {
      resolve: async (file, { cwd }) => cwd + '/' + file,
      processPath: file => file,
      lstat: async () => ({}),
      readBytes: async () => Buffer.from(exampleEnvironment),
    },
    sandboxPolicy: { resolve: () => policy },
    sandbox: { confine: async (command, access) => {
      assert.equal(access, policy)
      return { argv: ['/sandbox', ...command] }
    } },
    subprocess: {
      resolveExecutable: async () => '/bin/bash',
      spawn: spec => {
        calls.push(spec)
        return { done: Promise.resolve({ exitCode: 2 }) }
      },
    },
  }
  await assert.rejects(setupWorktree(ctx, { session: {} }, '/new worktree'), /status 2/)
  assert.deepEqual(calls[0].argv, ['/sandbox', '/bin/bash', '-c', readSetupScript(exampleEnvironment)])
  assert.equal(calls[0].cwd, '/new worktree')
  assert.equal(calls[0].env.CODEX_WORKTREE_PATH, '/new worktree')
})
