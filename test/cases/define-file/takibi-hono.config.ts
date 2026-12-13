import { defineConfig } from 'takibi-hono/config'

// `defineHandler: { output }` and nothing else: one file holding the components and the inline
// app, as the one-shot `-o` writes it.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  defineHandler: { output: '__generated__/define-file/src/app.ts' },
})
