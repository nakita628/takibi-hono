import { defineConfig } from 'takibi-hono/config'

// `defineHandler: { layout: 'split' }`, as Hono's best practices write an app: each handler file is a Hono
// with the routes of its first path segment, every handler written in its route as
// `defineHandler({...})(handler)`; src/index.ts is `export const app = new Hono()` and mounts
// them, `export const api = app.route('/', petsHandler)`, which the client is typed by.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { layout: 'split' },
  basePath: '/api',
  output: '__generated__/define-layout-split/src/handlers',
  components: { output: '__generated__/define-layout-split/src/components/index.ts' },
  client: { output: '__generated__/define-layout-split/src/client.ts' },
})
