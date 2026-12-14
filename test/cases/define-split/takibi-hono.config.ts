import { defineConfig } from 'takibi-hono/config'

// The top-level `split` beside `defineHandler: { split: true }`, as hono-takibi splits an app: each handler file is a Hono with
// its routes, and src/index.ts mounts each on `app` under the name of its group
// (`export const pets = app.route('/', petsHandler)`) in place of `api`. Every route is still
// registered on the one app; what is divided is the type, so the client is one client per group
// (`petsClient`), each resolving the routes of its group alone, and rpc calls the client of the
// group an operation belongs to.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { split: true },
  split: true,
  basePath: '/api',
  output: '__generated__/define-split/src/handlers',
  components: { output: '__generated__/define-split/src/components/index.ts' },
  client: { output: '__generated__/define-split/src/client.ts' },
  rpc: { output: '__generated__/define-split/src/rpc.ts', parseResponse: true },
})
