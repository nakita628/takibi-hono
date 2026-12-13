import { defineConfig } from 'takibi-hono/config'

// `defineHandler: 'inline'`, as Hono's best practices write an app: each handler file is a Hono
// with the routes of its first path segment, every handler written in its route as
// `defineHandler({...})(handler)`; src/index.ts is `export const app = new Hono()` and mounts
// them, `export const api = app.route('/', petsHandler)`, which the client is typed by.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: 'inline',
  basePath: '/api',
  output: '__generated__/define-inline/src/handlers',
  components: { output: '__generated__/define-inline/src/components/index.ts' },
  client: { output: '__generated__/define-inline/src/client.ts' },
})
