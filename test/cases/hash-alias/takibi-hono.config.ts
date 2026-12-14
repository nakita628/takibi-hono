import { defineConfig } from 'takibi-hono/config'

// A `#` alias is package.json `imports` (seed/package.json maps `#src/*` to `src/*`), which Node
// resolves without searching for an extension or resolving a directory to its index.ts. So the
// generated files import one another fully specified — `#src/components/schemas/index.ts`, `./handlers/index.ts` — and the app
// runs on Node straight from its sources, as well as under tsc (`nodenext`) and a bundler.
// The alias is `#src/`, not `#/`: Node 22 takes no specifier that starts with `#/`.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  pathAlias: '#src/',
  defineHandler: { split: true },
  basePath: '/api',
  output: '__generated__/hash-alias/src/handlers',
  components: {
    schemas: { output: '__generated__/hash-alias/src/components/schemas', split: true },
  },
  client: { output: '__generated__/hash-alias/src/lib/client.ts' },
  rpc: { output: '__generated__/hash-alias/src/lib/rpc.ts' },
})
