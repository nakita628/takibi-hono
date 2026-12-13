import { defineConfig } from 'takibi-hono/config'

// `defineHandler: { layout: 'routes' }`, as Hono's best practices write an app: each handler file of
// src/handlers is a Hono with the routes of its first path segment, every handler written in
// its route as `defineHandler({...})(handler)`, validating the request and the response;
// src/index.ts is `export const app = new Hono()` and mounts them as `api`; the client and
// rpc are typed by `AppType`.
export default defineConfig({
  input: 'openapi.yaml',
  schema: 'zod',
  defineHandler: { layout: 'routes' },
  basePath: '/api',
  output: 'src/handlers',
  components: { output: 'src/components.ts' },
  client: { output: 'src/client.ts' },
  rpc: { output: 'src/rpc.ts', parseResponse: true },
  // The repository's own formatter settings (vite.config.ts at the root), so that the
  // generated files read as the hand-written ones beside them.
  format: { printWidth: 100, singleQuote: true, semi: false, experimentalSortImports: {} },
})
