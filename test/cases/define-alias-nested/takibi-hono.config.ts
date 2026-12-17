import { defineConfig } from 'takibi-hono/config'

// The layout of #174: the app entry in src/api, the components and the client beside it in src,
// and a tsconfig that maps `@/*` to src/*. `pathAlias` is the alias of the directory
// of the app entry, as in hono-takibi: `@/api/`. The entry imports its handlers as
// `@/api/handlers` and the client the app as `@/api`; the files outside src/api are imported
// relatively, as hono-takibi imports them.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'valibot',
  defineHandler: { split: true },
  basePath: '/api',
  pathAlias: '@/api/',
  output: '__generated__/define-alias-nested/src/api/handlers',
  components: { output: '__generated__/define-alias-nested/src/components/index.ts' },
  client: { output: '__generated__/define-alias-nested/src/lib/client.ts' },
})
