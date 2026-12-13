import { defineConfig } from 'takibi-hono/config'

// Hono's `defineHandler` (hono/handler) in place of the validator middleware, as Hono's best
// practices write an app: src/index.ts is the one Hono instance, `export const app = new
// Hono()`, with every route registered on it; each handler file exports the handlers of its
// routes, `defineHandler({...})(handler)`, validating the request and the response.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: {},
  basePath: '/api',
  output: '__generated__/define-zod/src/handlers',
  components: { output: '__generated__/define-zod/src/components/index.ts' },
  // The client of the app, created once with the type of `api` (`hc<typeof api>`).
  client: { output: '__generated__/define-zod/src/client.ts' },
})
