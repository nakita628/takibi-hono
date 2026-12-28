import { defineConfig } from 'takibi-hono/config'

// Paths behind a `$ref` (#235): one through an alias, with an operation and a parameter beside
// the reference, and two that share a file. The app serves every operation of each, and rpc,
// which type-checks against it, calls them.
export default defineConfig({
  input: 'specs/path-items.yaml',
  schema: 'zod',
  output: '__generated__/path-items/src/handlers',
  components: { output: '__generated__/path-items/src/components/index.ts' },
  client: { output: '__generated__/path-items/src/client.ts' },
  rpc: { output: '__generated__/path-items/src/rpc.ts' },
})
