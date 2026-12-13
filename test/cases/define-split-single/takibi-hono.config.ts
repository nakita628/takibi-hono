import { defineConfig } from 'takibi-hono/config'

// `split` beside `defineHandler: { layout: 'single' }`: the whole app in src/index.ts, the
// routes of each first path segment chained on `app` under the name of the group in place of
// `api`, the handlers of a group declared in front of its chain. The client is one client per group
// (`petsClient`), each resolving the routes of its group alone, and rpc calls the client of the
// group an operation belongs to.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { layout: 'single' },
  split: true,
  basePath: '/api',
  output: '__generated__/define-split-single/src/handlers',
  client: { output: '__generated__/define-split-single/src/client.ts' },
  rpc: { output: '__generated__/define-split-single/src/rpc.ts', parseResponse: true },
})
