import { defineConfig } from 'takibi-hono/config'

// A client that is not an `index.ts` (src/lib/client.ts): the `index.ts` beside it re-exports it,
// as hono-takibi writes one, and rpc (src/rpc.ts) imports the client through it. The seed's
// src/lib/index.ts re-exports a module of the user's: it keeps that export and gains the
// client's. Run by runtime/client-barrel.test.ts.
export default defineConfig({
  input: 'specs/petstore.yaml',
  schema: 'zod',
  openapi: true,
  basePath: '/api',
  output: '__generated__/client-barrel/src/handlers',
  components: { output: '__generated__/client-barrel/src/components/index.ts' },
  client: { output: '__generated__/client-barrel/src/lib/client.ts' },
  rpc: { output: '__generated__/client-barrel/src/rpc.ts', parseResponse: true },
})
