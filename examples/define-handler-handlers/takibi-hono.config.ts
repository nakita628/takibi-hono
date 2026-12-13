import { defineConfig } from 'takibi-hono/config'

// `defineHandler: 'handlers'`, as Hono's best practices write an app: src/index.ts is the one
// Hono instance, `export const app = new Hono()`, with every route registered on it as `api`;
// each handler file of src/handlers exports the handlers of its routes,
// `defineHandler({...})(handler)`, validating the request and the response; the client and
// rpc are typed by `AppType`.
export default defineConfig({
  input: 'openapi.yaml',
  schema: 'zod',
  defineHandler: 'handlers',
  basePath: '/api',
  output: 'src/handlers',
  components: { output: 'src/components.ts' },
  client: { output: 'src/client.ts' },
  rpc: { output: 'src/rpc.ts', parseResponse: true },
  // The repository's own formatter settings (vite.config.ts at the root), so that the
  // generated files read as the hand-written ones beside them.
  format: { printWidth: 100, singleQuote: true, semi: false, experimentalSortImports: {} },
})
