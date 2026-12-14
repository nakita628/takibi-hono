import { defineConfig } from 'takibi-hono/config'

// `defineHandler: { split: true }` beside components split by kind, imported under the path alias of the
// tsconfig, with the client and the rpc functions of its `api`.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { split: true },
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
