import { defineConfig } from 'takibi-hono/config'

// `defineHandler: { layout: 'single' }`: a single Hono instance. Each handler file of
// src/handlers exports the handlers of its routes (`export const getPetsHandler =
// defineHandler({...})(handler)`), and src/index.ts registers every route on `app` by the
// name of its handler (`export const api = app.get('/pets', getPetsHandler)`).
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { layout: 'single' },
  output: '__generated__/define-single/src/handlers',
  components: { output: '__generated__/define-single/src/components/index.ts' },
  // The client of the app, created once with the type of `api` (`hc<typeof api>`).
  client: { output: '__generated__/define-single/src/client.ts' },
})
