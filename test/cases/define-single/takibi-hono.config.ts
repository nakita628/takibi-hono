import { defineConfig } from 'takibi-hono/config'

// `defineHandler: { layout: 'single' }`: the whole app in src/index.ts, every route with its
// `defineHandler` declared apart and registered by name and the components above it, with no handler file. `output`
// only says where: index.ts stands beside the handlers directory it names. It is what the
// one-shot `takibi-hono <input> -o src/index.ts` writes.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { layout: 'single' },
  output: '__generated__/define-single/src/handlers',
  // The client of the app, created once with the type of `api` (`hc<typeof api>`).
  client: { output: '__generated__/define-single/src/client.ts' },
})
