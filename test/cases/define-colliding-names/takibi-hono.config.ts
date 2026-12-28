import { defineConfig } from 'takibi-hono/config'

// Two component schemas whose names read as one identifier, `pet` and `Pet` (#234): they are
// declared apart, `PetSchema` and `Pet2Schema`, and both operations name the second.
export default defineConfig({
  input: 'specs/colliding-names.yaml',
  schema: 'zod',
  defineHandler: {},
  output: '__generated__/define-colliding-names/src/handlers',
  components: { output: '__generated__/define-colliding-names/src/components/index.ts' },
})
