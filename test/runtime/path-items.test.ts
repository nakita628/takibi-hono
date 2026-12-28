// Paths behind a `$ref` (cases/path-items, specs/path-items.yaml, #235). `/pets` is an alias of a
// Path Item of the components, with a parameter and a POST beside the reference; `/cats` and
// `/dogs` are one file. The handler answers what the validators let through
// (scripts/generate.mjs).
import type { Hono } from 'hono'
import { describe, expect, it } from 'vite-plus/test'

async function answer(path: string, method = 'GET') {
  const mod = (await import('../__app__/path-items/src/index.ts')) as { default: Hono }
  const res = await mod.default.request(path, { method })
  return { status: res.status, body: res.status === 200 ? await res.json() : undefined }
}

describe('path-items', () => {
  it.each([
    ['the operation the $ref names', '/pets?tenant=a&limit=5', 'GET', { tenant: 'a', limit: 5 }],
    ['the operation beside the $ref', '/pets?tenant=a&limit=5', 'POST', { tenant: 'a', limit: 5 }],
    ['the first path of a shared file', '/cats?age=3', 'GET', { age: 3 }],
    ['the second path of a shared file', '/dogs?age=3', 'GET', { age: 3 }],
  ])('serves %s', async (_, path, method, query) => {
    expect(await answer(path, method)).toStrictEqual({ status: 200, body: { query } })
  })

  it.each([
    ['the parameter beside the $ref', '/pets?limit=5'],
    ['the parameter of the Path Item it names', '/pets?tenant=a&limit=many'],
  ])('checks %s', async (_, path) => {
    expect(await answer(path)).toStrictEqual({ status: 400, body: undefined })
    expect(await answer(path, 'POST')).toStrictEqual({ status: 400, body: undefined })
  })
})
