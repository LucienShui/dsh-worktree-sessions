import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

const { name } = JSON.parse(await readFile(new URL('./package.json', import.meta.url)))
await build({ entryPoints: ['src/index.js', 'src/remote.js', 'src/worktrees.js'], outdir: 'dist', bundle: true, packages: 'external', platform: 'node', format: 'esm', target: 'node22' })
await build({
  entryPoints: ['src/client.js'],
  outfile: 'dist/client.js',
  bundle: true,
  external: ['@deepseek-ai/dsh-client-ui-primitives'],
  platform: 'browser',
  format: 'cjs',
  target: 'es2022',
  banner: { js: `window.__ModuleLoader__.load({id: ${JSON.stringify(name)}, factory: (require) => { const module = { exports: {} };` },
  footer: { js: 'return module.exports; }});' },
})
