import { defineConfig } from 'takibi-hono/config'

// Hono's `defineHandler` (hono/handler) in place of the validator middleware, as Hono's best
// practices write an app, with `defineHandler: { split: true }`: each handler file of
// src/handlers is a Hono with the routes of its first path segment, each handler written in
// its route as `defineHandler({...})(handler)`, validating the request and the response, and
// src/index.ts mounts them on `app` as `api`.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'arktype',
  defineHandler: { split: true },
  basePath: '/api',
  output: '__generated__/define-arktype/src/handlers',
  components: { output: '__generated__/define-arktype/src/components/index.ts' },
})
