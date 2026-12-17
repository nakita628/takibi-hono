import { defineConfig } from 'takibi-hono/config'

// `defineHandler: { split: 'handlers' }` beside the top-level `split`: each handler file exports
// the handler of each of its routes (`export const getPetsHandler = defineHandler({...})(handler)`),
// and src/index.ts registers every route on the one app by that name, the routes of each first
// path segment chained under the name of their group (`export const pets = app.get('/pets',
// getPetsHandler)`) in place of `api`. The client is one client per group, and rpc calls the
// client of the group an operation belongs to.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { split: 'handlers' },
  split: true,
  basePath: '/api',
  output: '__generated__/define-handlers/src/handlers',
  components: { output: '__generated__/define-handlers/src/components/index.ts' },
  client: { output: '__generated__/define-handlers/src/client.ts' },
  rpc: { output: '__generated__/define-handlers/src/rpc.ts', parseResponse: true },
})
