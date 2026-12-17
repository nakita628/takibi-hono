import { defineConfig } from 'takibi-hono/config'

// Regeneration with `defineHandler: { split: true }` over hand-edited output of
// `defineHandler: { layout: 'single' }`, as takibi-hono 0.13 wrote it (seed/): each handler file
// declared the handlers of its routes, exported for the entry to register by name. Each handler
// moves into its route in the file's Hono, with what the user gave it — the middleware and the
// handler, and `.respondWith(...)` behind it — under the options of the spec, and with the JSDoc
// above it; the helpers and imports
// of the file stay. The entry mounts the handler files, keeping the middleware on the app and
// the not-found handler.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { split: true },
  basePath: '/api',
  output: '__generated__/define-split-from-single/src/handlers',
  components: { output: '__generated__/define-split-from-single/src/components/index.ts' },
})
