import { defineConfig } from 'takibi-hono/config'

// Hono's `defineHandler` (hono/handler) in place of the validator middleware, as Hono's best
// practices write an app, with `defineHandler: { split: true }`: each handler file of
// src/handlers is a Hono with the routes of its first path segment, each handler written in
// its route as `defineHandler({...})(handler)`, validating the request and the response, and
// src/index.ts mounts them on `app` as `api`.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { split: true },
  basePath: '/api',
  output: '__generated__/define-zod/src/handlers',
  components: { output: '__generated__/define-zod/src/components/index.ts' },
  // The client of the app, created once with the type of `api` (`hc<typeof api>`).
  client: { output: '__generated__/define-zod/src/client.ts' },
})
