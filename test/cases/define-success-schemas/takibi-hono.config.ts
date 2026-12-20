import { defineConfig } from 'takibi-hono/config'

// An operation whose success responses answer different schemas, a 200 and a 201 (#203).
// `defineHandler` validates what a handler returns without the status `c.status()` set, so the
// handler has no `response`, and answers each success by `c.json()` with its status.
export default defineConfig({
  input: 'specs/success-schemas.yaml',
  schema: 'zod',
  defineHandler: {},
  output: '__generated__/define-success-schemas/src/handlers',
  client: { output: '__generated__/define-success-schemas/src/client.ts' },
})
