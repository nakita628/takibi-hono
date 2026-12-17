import { defineConfig } from 'takibi-hono/config'

// Regeneration with `defineHandler: { split: 'handlers' }` over hand-edited output of
// `defineHandler: { layout: 'single' }`, as takibi-hono 0.13 wrote it (seed/): the same layout,
// each handler file exporting the handlers of its routes for the entry to register by name. Each
// handler keeps what the user gave it — the middleware and the handler — under the options of
// the spec, with the JSDoc above it; the helpers and imports of the files stay, and so do the
// middleware on the app and the not-found handler of the entry.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { split: 'handlers' },
  basePath: '/api',
  output: '__generated__/define-handlers-merge/src/handlers',
  components: { output: '__generated__/define-handlers-merge/src/components/index.ts' },
})
