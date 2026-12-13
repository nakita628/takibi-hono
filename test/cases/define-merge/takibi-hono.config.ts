import { defineConfig } from 'takibi-hono/config'

// Regeneration over hand-edited output of `defineHandler: 'handlers'` (seed/): in a handler file, what
// the user gave each `defineHandler`, their helpers, their JSDoc and their imports survive, and
// the options of each `defineHandler` are the spec's again; in the entry, the middleware on the
// app, the not-found handler and the code beside the app survive, and an operation the spec
// added is a route registered with its stub.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: 'handlers',
  basePath: '/api',
  output: '__generated__/define-merge/src/handlers',
  components: { output: '__generated__/define-merge/src/components/index.ts' },
})
