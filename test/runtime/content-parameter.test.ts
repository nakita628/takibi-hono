// A query parameter given by `content: application/json` over the Path Item's string
// parameter of the same name (cases/content-parameter-<lib>, specs/content-parameter.yaml,
// #145). The operation's parameter is the one validated: `filter` is required, its text is
// parsed as JSON and the document checked, so the handler gets the decoded object. The
// handler answers, by validation target, what the validators let through (scripts/generate.mjs).
//
// TypeBox is left out: it reads no content type, so such a parameter is not validated there.
import type { Hono } from 'hono'
import { describe, expect, it } from 'vite-plus/test'

const LIBRARIES = ['zod', 'valibot', 'arktype', 'effect'] as const

async function request(lib: string, query: string) {
  const mod = (await import(`../__app__/content-parameter-${lib}/src/index.ts`)) as {
    default: Hono
  }
  return mod.default.request(`/items${query}`)
}

async function status(lib: string, query: string) {
  const res = await request(lib, query)
  return res.status
}

describe.each(LIBRARIES.map((lib) => ({ lib })))('content-parameter-$lib', ({ lib }) => {
  it('rejects a request without filter, which the operation requires', async () => {
    expect(await status(lib, '')).toBe(400)
  })

  it('rejects a filter that is not JSON', async () => {
    expect(await status(lib, `?filter=${encodeURIComponent('{bad')}`)).toBe(400)
  })

  it('rejects a document whose q is empty', async () => {
    expect(await status(lib, `?filter=${encodeURIComponent('{"q":""}')}`)).toBe(400)
  })

  it('rejects the plain string the Path Item declared', async () => {
    expect(await status(lib, '?filter=ok')).toBe(400)
  })

  it('hands the handler the document it decoded', async () => {
    const res = await request(lib, `?filter=${encodeURIComponent('{"q":"ok"}')}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toStrictEqual({ query: { filter: { q: 'ok' } } })
  })
})
