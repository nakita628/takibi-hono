import { defineConfig } from 'takibi-hono/config'

// specs/required-message.yaml (#175), run by runtime/required-message.test.ts.
export default defineConfig({
  input: 'specs/required-message.yaml',
  schema: 'valibot',
  output: '__generated__/required-message-valibot/src/handlers',
  components: { output: '__generated__/required-message-valibot/src/components/index.ts' },
})
