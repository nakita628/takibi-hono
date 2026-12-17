import { defineConfig } from 'takibi-hono/config'

// specs/content-parameter.yaml (#145), run by runtime/content-parameter.test.ts.
export default defineConfig({
  input: 'specs/content-parameter.yaml',
  schema: 'valibot',
  output: '__generated__/content-parameter-valibot/src/handlers',
  components: { output: '__generated__/content-parameter-valibot/src/components/index.ts' },
})
