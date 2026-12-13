import { defineConfig } from 'takibi-hono/config'

// `defineHandler: 'handlers'` beside components split by kind, imported under the path alias of the
// tsconfig, with the client and the rpc functions of its `AppType`.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: 'handlers',
  basePath: '/api',
  pathAlias: '@/',
  output: '__generated__/define-alias/src/handlers',
  components: {
    schemas: { output: '__generated__/define-alias/src/components/schemas', split: true },
    responses: { output: '__generated__/define-alias/src/components/responses.ts' },
  },
  client: { output: '__generated__/define-alias/src/client.ts' },
  rpc: { output: '__generated__/define-alias/src/rpc.ts' },
})
