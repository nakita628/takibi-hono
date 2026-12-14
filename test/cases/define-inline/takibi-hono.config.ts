import { defineConfig } from 'takibi-hono/config'

// `defineHandler: {}`: the handlers inline. src/index.ts is the one Hono instance and declares
// the handler of every route (`const getPetsHandler = defineHandler({...})(handler)`) in front
// of the routes that register them (`export const api = app.get('/pets', getPetsHandler)`);
// no handler file is written.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: {},
  output: '__generated__/define-inline/src/handlers',
  components: { output: '__generated__/define-inline/src/components/index.ts' },
  // The client of the app, created once with the type of `api` (`hc<typeof api>`).
  client: { output: '__generated__/define-inline/src/client.ts' },
})
