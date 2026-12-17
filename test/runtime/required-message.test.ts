// A required key whose schema has `x-required-message` (cases/required-message-valibot,
// specs/required-message.yaml, #175, #196). Valibot reports a missing key with the message of
// the object, never with the message of the key's schema, so the object takes the message of
// each required key: a request without the key gets the message, as one whose key holds no
// string does. The message is read through a `$ref`, through the `allOf` of a documented
// property, and for a header parameter.
import type { Hono } from 'hono'
import { describe, expect, it } from 'vite-plus/test'

const name = 'required-message-valibot'

const KEY = { 'X-Delete-Key': 'k' }

async function post(body: unknown, headers: Readonly<Record<string, string>> = KEY) {
  const mod = (await import(`../__app__/${name}/src/index.ts`)) as { default: Hono }
  return mod.default.request('/surveys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

/** The status and the message of each issue the validator answered with. */
async function rejected(body: unknown, headers?: Readonly<Record<string, string>>) {
  const res = await post(body, headers)
  const json = (await res.json()) as { readonly error: readonly { readonly message: string }[] }
  return { status: res.status, messages: json.error.map((issue) => issue.message) }
}

describe('required-message-valibot', () => {
  it('answers a missing title with the x-required-message of Title', async () => {
    expect(await rejected({ summary: 's' })).toStrictEqual({
      status: 400,
      messages: ['Enter a title'],
    })
  })

  it('answers a title that is no string with the same message', async () => {
    expect(await rejected({ title: 1, summary: 's' })).toStrictEqual({
      status: 400,
      messages: ['Enter a title'],
    })
  })

  it('answers a missing documented summary, an allOf of Title, with its message (#196)', async () => {
    expect(await rejected({ title: 't' })).toStrictEqual({
      status: 400,
      messages: ['Enter a title'],
    })
  })

  it('answers a missing header of Title with its message (#196)', async () => {
    expect(await rejected({ title: 't', summary: 's' }, {})).toStrictEqual({
      status: 400,
      messages: ['Enter a title'],
    })
  })

  it('lets a title, a summary and a key through', async () => {
    const res = await post({ title: 'ok', summary: 's' })
    expect(res.status).toBe(200)
    expect(await res.json()).toStrictEqual({
      header: { 'x-delete-key': 'k' },
      json: { title: 'ok', summary: 's' },
    })
  })
})
