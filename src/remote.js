import { z } from 'zod'
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'

const string = { mode: 'strict', typeSymbol: 'string', create: () => z.string(), jsonSchema: { type: 'string' } }
const sessionId = { ...string, typeSymbol: '@deepseek-ai/dsh-session/types#SessionId' }
const workspace = {
  mode: 'strict',
  typeSymbol: 'string | null',
  create: () => z.string().nullable(),
  jsonSchema: { type: ['string', 'null'] },
}

const remote = createTypertRemoteInfo({
  package: 'dsh-worktree-sessions',
  methods: {
    'worktreeSessions/create': {
      service: 'worktreeSessions',
      description: 'Start an independent Session in the source Session’s current directory.',
      invocation: { kind: 'direct' },
      parameters: [
        { name: 'session', wire: 'sessionId', source: 'lookup', lookup: 'session', codec: sessionId, strictCodec: sessionId },
        { name: 'workspaceId', source: 'json', codec: workspace, strictCodec: workspace },
      ],
      result: string,
    },
  },
}, z)

export const TYPERT = {
  package: 'dsh-worktree-sessions',
  face: 'host',
  schemas: [],
  get invocations() { return remote.descriptors },
  model: { services: [], events: [], objects: [] },
}

export default remote
