import { defineConfig } from 'takibi-hono/config'

// `split` beside `defineHandler: { layout: 'single' }`: src/index.ts chains the routes of each
// first path segment on the one `app` under the name of the group in place of `api`
// (`export const pets = app.get('/pets', getPetsHandler)`), the handlers exported by the
// handler files. The client is one client per group (`petsClient`), each resolving the routes
// of its group alone, and rpc calls the client of the group an operation belongs to.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { layout: 'single' },
  split: true,
  basePath: '/api',
  output: '__generated__/define-split-single/src/handlers',
  components: { output: '__generated__/define-split-single/src/components/index.ts' },
  client: { output: '__generated__/define-split-single/src/client.ts' },
  rpc: { output: '__generated__/define-split-single/src/rpc.ts', parseResponse: true },
})
