import { defineConfig } from 'takibi-hono/config'

// Hono's `defineHandler` (hono/handler) in place of the validator middleware, as Hono's best
// practices write an app: src/index.ts is the one Hono instance, `export const app = new
// Hono()`, with every route registered on it; each handler file exports the handlers of its
// routes, `defineHandler({...})(handler)`, validating the request and the response.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'effect',
  defineHandler: 'handlers',
  basePath: '/api',
  output: '__generated__/define-effect/src/handlers',
  components: { output: '__generated__/define-effect/src/components/index.ts' },
})
