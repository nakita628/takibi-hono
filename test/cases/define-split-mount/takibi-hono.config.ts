import { defineConfig } from 'takibi-hono/config'

// `split` beside `defineHandler: { layout: 'split' }`: each handler file is a Hono with its
// routes, and src/index.ts mounts each as a group of its own in place of `api`
// (`export const pets = app.route('/', petsHandler)`). The client is one client per group
// (`petsClient`), each resolving the routes of its group alone, and rpc calls the client of the
// group an operation belongs to.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { layout: 'split' },
  split: true,
  basePath: '/api',
  output: '__generated__/define-split-mount/src/handlers',
  components: { output: '__generated__/define-split-mount/src/components/index.ts' },
  client: { output: '__generated__/define-split-mount/src/client.ts' },
  rpc: { output: '__generated__/define-split-mount/src/rpc.ts', parseResponse: true },
})
