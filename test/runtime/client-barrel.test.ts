// The rpc of cases/client-barrel, which imports the client through the `index.ts` beside it
// (src/lib/index.ts), against the app the client is typed by. That `index.ts` was the user's
// (seed/): it keeps what it exported and re-exports the client too. `fetch` is replaced by the
// app's own `request`, as in runtime/client.test.ts.
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test'

beforeAll(async () => {
  const mod = (await import('../__app__/client-barrel/src/index.ts')) as { default: Hono }
  vi.stubGlobal('fetch', (...[input, init]: Parameters<typeof fetch>) =>
    mod.default.request(input, init),
  )
})

// cspell:ignore unstub -- vitest's `unstubAllGlobals`
afterAll(() => {
  vi.unstubAllGlobals()
})

describe('client-barrel', () => {
  it('re-exports the client from the index.ts beside it, which keeps what the user exported', async () => {
    const lib = await import('../__app__/client-barrel/src/lib/index.ts')
    const { client } = await import('../__app__/client-barrel/src/lib/client.ts')
    expect(lib.client).toBe(client)
    expect(lib.formatPrice(1999)).toBe('$19.99')
  })

  it('calls the app through the client rpc imports from that index.ts', async () => {
    const { getPets } = await import('../__app__/client-barrel/src/rpc.ts')
    // listPets also validates its header and cookie parameters, which this call leaves out.
    expect(await getPets({ query: { limit: '5' }, header: {}, cookie: {} })).toStrictEqual({
      query: { limit: 5 },
      header: {},
      cookie: {},
    })
  })
})
