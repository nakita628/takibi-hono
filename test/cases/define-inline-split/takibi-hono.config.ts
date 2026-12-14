import { defineConfig } from 'takibi-hono/config'

// The top-level `split` beside `defineHandler: {}`, the handlers inline: src/index.ts chains
// the routes of each first path segment on the one `app` under the name of the group in place
// of `api` (`export const pets = app.get('/pets', getPetsHandler)`), the handlers of a group
// declared in front of its chain. The client is one client per group (`petsClient`), each
// resolving the routes of its group alone, and rpc calls the client of the group an operation
// belongs to.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: {},
  split: true,
  basePath: '/api',
  output: '__generated__/define-inline-split/src/handlers',
  components: { output: '__generated__/define-inline-split/src/components/index.ts' },
  client: { output: '__generated__/define-inline-split/src/client.ts' },
  rpc: { output: '__generated__/define-inline-split/src/rpc.ts', parseResponse: true },
})
