import { defineConfig } from 'takibi-hono/config'

// `split` on the one Hono instance of `defineHandler: 'handlers'`, as hono-takibi splits an
// app: src/index.ts chains the routes of each first path segment on `app` under the name of
// the group (`export const pets = app.get('/pets', getPetsHandler)...`) in place of `api`. Every
// route is still registered on the one instance; what is divided is the type, so the client is
// one client per group (`petsClient`), each resolving the routes of its group alone, and rpc
// calls the client of the group an operation belongs to.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: 'handlers',
  split: true,
  basePath: '/api',
  output: '__generated__/define-split/src/handlers',
  components: { output: '__generated__/define-split/src/components/index.ts' },
  client: { output: '__generated__/define-split/src/client.ts' },
  rpc: { output: '__generated__/define-split/src/rpc.ts', parseResponse: true },
})
