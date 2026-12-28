// The defineHandler cases, as running apps.
//
// cases/define-<lib> generate the petstore with `defineHandler: { split: true }`: each handler file is a
// Hono with its routes, each handler a `defineHandler({...})(handler)` written in its route,
// whose options validate the request targets and the response, and src/index.ts mounts them on
// `app` as `api`. The stubs are filled by scripts/generate.mjs with a handler that
// answers, by target, the data `c.req.valid()` holds — what `defineHandler` validated and
// coerced — as a body Response, which a response schema lets through unvalidated. So a 200
// carries what reached the handler, and a 400 is `defineHandler`'s rejection, with the
// `{ error, issues }` body it writes. cases/define-handlers runs the same requests through
// `defineHandler: { split: 'handlers' }`: each handler file exports its handlers, and src/index.ts
// registers every route by name, the routes of each first path segment under their group.
import type { Hono } from 'hono'
import { describe, expect, it } from 'vite-plus/test'

const LIBRARIES = ['zod', 'valibot', 'arktype', 'effect'] as const

async function request(name: string, path: string, init?: RequestInit) {
  const mod = (await import(`../__app__/${name}/src/index.ts`)) as { default: Hono }
  return mod.default.request(path, init)
}

async function status(name: string, path: string, init?: RequestInit) {
  const res = await request(name, path, init)
  return res.status
}

async function validated(name: string, path: string, init?: RequestInit) {
  const res = await request(name, path, init)
  expect(res.status).toBe(200)
  return (await res.json()) as { readonly [target: string]: unknown }
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

describe.each([
  ...LIBRARIES.map((lib) => ({ name: `define-${lib}` })),
  { name: 'define-handlers' },
])('$name', ({ name }) => {
  it('coerces a query parameter, reads a cookie and a path parameter', async () => {
    const listed = await validated(name, '/api/pets?limit=5&tag=dog', {
      headers: { Cookie: 'session=s1' },
    })
    expect(listed['query']).toStrictEqual({ limit: 5, tag: 'dog' })
    expect(listed['cookie']).toStrictEqual({ session: 's1' })
    const got = await validated(name, '/api/pets/42')
    expect(got['param']).toStrictEqual({ petId: 42 })
  })

  it('validates a JSON body against the referenced request body schema', async () => {
    const created = await validated(name, '/api/pets', json({ name: 'Rex', tag: 'dog' }))
    expect(created['json']).toStrictEqual({ name: 'Rex', tag: 'dog' })
  })

  it.each([
    ['a non-integer query parameter', '/api/pets?limit=abc', undefined],
    ['a value outside the enum', '/api/pets?tag=fish', undefined],
    ['a path parameter below the minimum', '/api/pets/0', undefined],
    ['a JSON body below minLength', '/api/pets', json({ name: '' })],
  ])('rejects %s with defineHandler’s 400', async (_, path, init) => {
    const res = await request(name, path, init)
    expect(res.status).toBe(400)
    const body = (await res.json()) as { error: string; issues: { slot: string }[] }
    expect(body.error).toBe('Validation failed')
    expect(body.issues.length).toBeGreaterThan(0)
  })

  it('serves a HEAD request with the GET route, the root and a path starting with a digit', async () => {
    expect(await status(name, '/api/pets', { method: 'HEAD' })).toBe(200)
    expect(await status(name, '/api')).toBe(200)
    expect(await status(name, '/api/2024-01/reports')).toBe(200)
  })
})

// cases/define-success-schemas: an operation whose 200 and 201 answer different schemas (#203).
// `defineHandler` would validate both with one schema, unaware of the status, so the handler has no
// `response` and answers each by `c.json()` with its status: what it returns reaches the client.
describe('define-success-schemas', () => {
  it.each([
    ['the 201', '/pets', 201, { id: '7', name: 'Rex' }],
    ['the 200', '/pets?status=200', 200, { id: '7' }],
  ])('answers %s with the body the handler returned', async (_, path, code, body) => {
    const res = await request('define-success-schemas', path, { method: 'POST' })
    expect(res.status).toBe(code)
    expect(await res.json()).toStrictEqual(body)
  })
})

// cases/define-colliding-names: two component schemas whose names read as one identifier, `pet`
// with an id and `Pet` with a name beside it (#234). Both routes name `Pet`: the GET answers what
// `?answer=` says, and the POST what reached the handler.
const answering = (value: unknown) => `/pets?answer=${encodeURIComponent(JSON.stringify(value))}`

describe('define-colliding-names', () => {
  const pet = { id: 7, name: 'Rex' }

  it('hands the handler the whole body the reference names, and refuses one short of it', async () => {
    const res = await request('define-colliding-names', '/pets', json(pet))
    expect(res.status).toBe(200)
    expect(await res.json()).toStrictEqual(pet)
    expect(await status('define-colliding-names', '/pets', json({ id: 7 }))).toBe(400)
  })

  it('answers the whole value the handler returns, and with a 500 one short of it', async () => {
    const res = await request('define-colliding-names', answering(pet))
    expect(res.status).toBe(200)
    expect(await res.json()).toStrictEqual(pet)
    expect(await status('define-colliding-names', answering({ id: 7 }))).toBe(500)
  })
})

// Regeneration over hand-edited output of `defineHandler: { split: true }` (cases/define-merge): the
// user's handlers run behind the regenerated options, with the middleware they put before one,
// in its `defineHandler` or in front of it, on the Hono of the handler file and on the app.
describe('define-merge', () => {
  it('runs the hand-written handlers behind the regenerated validators', async () => {
    const empty = await request('define-merge', '/api/pets')
    expect(empty.status).toBe(200)
    expect(await empty.json()).toStrictEqual([])
    expect(empty.headers.get('X-Requests-Seen')).toBe('0')
    // The regenerated query validator runs in front of the user's handler, in place of theirs.
    expect(await status('define-merge', '/api/pets?limit=abc')).toBe(400)
    expect(await status('define-merge', '/api/pets?limit=1000')).toBe(400)

    const created = await request('define-merge', '/api/pets', json({ name: 'Rex', tag: 'dog' }))
    expect(created.status).toBe(201)
    expect(await created.json()).toStrictEqual({ id: 1, name: 'Rex', tag: 'dog' })
    const listed = await request('define-merge', '/api/pets?limit=10')
    expect(await listed.json()).toStrictEqual([{ id: 1, name: 'Rex', tag: 'dog' }])
    expect(listed.headers.get('X-Requests-Seen')).toBe('1')
  })

  it('gives a handler written without options the options the spec has for it', async () => {
    const headers = { 'X-User': 'ann' }
    const missing = await request('define-merge', '/api/pets/7', { headers })
    expect(missing.status).toBe(404)
    expect(await missing.text()).toBe('no pet 7')
    expect(await status('define-merge', '/api/pets/0', { headers })).toBe(400)
  })

  it('answers nobody the middleware in front of a handler, or on the Hono of its file, turns away', async () => {
    const anonymous = await request('define-merge', '/api/pets/7')
    expect(anonymous.status).toBe(401)
    expect(await anonymous.text()).toBe('who are you?')
    // An operation the spec added, behind the `.use(...)` that was there.
    const photo = { method: 'POST', body: new URLSearchParams({ caption: 'Rex' }) }
    expect(await status('define-merge', '/api/pets/7/photos', photo)).toBe(401)
    const uploaded = await request('define-merge', '/api/pets/7/photos', {
      ...photo,
      headers: { 'X-User': 'ann' },
    })
    expect(uploaded.status).toBe(200)
    expect(await uploaded.json()).toStrictEqual({ param: { petId: 7 }, form: { caption: 'Rex' } })
  })

  it('serves an operation the spec added with its generated stub', async () => {
    const deleted = await request('define-merge', '/api/pets/7', { method: 'DELETE' })
    expect(deleted.status).toBe(200)
    expect(await deleted.json()).toStrictEqual({ param: { petId: 7 } })
  })

  it('answers with the not-found handler the entry kept, behind its last route', async () => {
    const res = await request('define-merge', '/api/nothing')
    expect(res.status).toBe(404)
    expect(await res.text()).toBe('custom not found')
  })
})

// Regeneration over hand-edited output of 0.13's `layout: 'single'`, whose handler files declared
// each handler for the entry to register by name: with `defineHandler: { split: true }`
// (cases/define-split-from-single) each runs in its route now, and with `{ split: 'handlers' }`
// (cases/define-handlers-merge) it stays declared in its file and registered by the entry. Either
// way it runs behind the regenerated validators, with the middleware the user gave it, the
// `.respondWith(...)` they put behind it, and the middleware of the app.
describe.each([{ name: 'define-split-from-single' }, { name: 'define-handlers-merge' }])(
  '$name',
  ({ name }) => {
    it('runs the handlers the handler files declared, behind the regenerated validators', async () => {
      const root = await request(name, '/api')
      expect(await root.json()).toStrictEqual({ status: 'ok' })
      const empty = await request(name, '/api/pets')
      expect(empty.status).toBe(200)
      expect(await empty.json()).toStrictEqual([])
      expect(empty.headers.get('X-Requests-Seen')).toBe('0')
      expect(await status(name, '/api/pets?limit=abc')).toBe(400)

      const created = await request(name, '/api/pets', json({ name: 'Rex', tag: 'dog' }))
      expect(created.status).toBe(201)
      expect(await created.json()).toStrictEqual({ id: 1, name: 'Rex', tag: 'dog' })
      const listed = await request(name, '/api/pets?limit=10')
      expect(await listed.json()).toStrictEqual([{ id: 1, name: 'Rex', tag: 'dog' }])
      expect(listed.headers.get('X-Requests-Seen')).toBe('1')

      const missing = await request(name, '/api/pets/7')
      expect(missing.status).toBe(404)
      expect(await missing.text()).toBe('no pet 7')
    })

    it('answers with the respondWith the user put behind the handler', async () => {
      const reports = await request(name, '/api/2024-01/reports')
      expect(reports.status).toBe(200)
      expect(reports.headers.get('Cache-Control')).toBe('max-age=86400')
      expect(await reports.json()).toStrictEqual(['2024-01'])
    })

    it('serves a route whose declared handler was the stub with the generated stub', async () => {
      const deleted = await request(name, '/api/pets/7', { method: 'DELETE' })
      expect(deleted.status).toBe(200)
      expect(await deleted.json()).toStrictEqual({ param: { petId: 7 } })
    })

    it('answers with the not-found handler the entry kept, behind its last route', async () => {
      const res = await request(name, '/api/nothing')
      expect(res.status).toBe(404)
      expect(await res.text()).toBe('custom not found')
    })
  },
)

// cases/define-inline (`defineHandler: {}`): a single Hono instance in src/index.ts, every
// route registered on it by the handler declared for it in that file.
describe.each([{ name: 'define-inline', base: '' }])('$name', ({ name, base }) => {
  it('serves the routes, validated by the defineHandler of each', async () => {
    const listed = await validated(name, `${base}/pets?limit=5`)
    expect(listed['query']).toStrictEqual({ limit: 5 })
    expect(await status(name, `${base}/pets?limit=abc`)).toBe(400)
    const got = await validated(name, `${base}/pets/42`)
    expect(got['param']).toStrictEqual({ petId: 42 })
    expect(await status(name, `${base}/2024-01/reports`)).toBe(200)
  })
})
