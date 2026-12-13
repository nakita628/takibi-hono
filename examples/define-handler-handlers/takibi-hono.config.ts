import { defineConfig } from 'takibi-hono/config'

// `defineHandler: 'handlers'` with `split`, as Hono's best practices write an app: src/index.ts
// is the one Hono instance, `export const app = new Hono()`, with every route registered on
// it; each handler file of src/handlers exports the handlers of its routes,
// `defineHandler({...})(handler)`, validating the request and the response.
//
// `split` chains the routes of each first path segment on `app` under the name of the group
// (`export const users = app.get('/users', getUsersHandler)...`) in place of one `api`. The app
// is still one instance; what is divided is the type, so the client is one client per group
// (`usersClient`) and TypeScript resolves the routes of that group alone, not of the whole app.
export default defineConfig({
  input: 'openapi.yaml',
  schema: 'zod',
  defineHandler: 'handlers',
  split: true,
  basePath: '/api',
  output: 'src/handlers',
  components: { output: 'src/components.ts' },
  client: { output: 'src/client.ts' },
  rpc: { output: 'src/rpc.ts', parseResponse: true },
  // The repository's own formatter settings (vite.config.ts at the root), so that the
  // generated files read as the hand-written ones beside them.
  format: { printWidth: 100, singleQuote: true, semi: false, experimentalSortImports: {} },
})
