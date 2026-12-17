// A required key whose schema has `x-required-message` (cases/required-message-valibot,
// specs/required-message.yaml, #175). Valibot reports a missing key with the message of the
// object, never with the message of the key's schema, so the object takes the message of each
// required key: a request without the key gets the message, as one whose key holds no string
// does.
import type { Hono } from 'hono'
import { describe, expect, it } from 'vite-plus/test'

const name = 'required-message-valibot'

async function post(body: unknown) {
  const mod = (await import(`../__app__/${name}/src/index.ts`)) as { default: Hono }
  return mod.default.request('/surveys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** The status and the message of each issue the validator answered with. */
async function rejected(body: unknown) {
  const res = await post(body)
  const json = (await res.json()) as { readonly error: readonly { readonly message: string }[] }
  return { status: res.status, messages: json.error.map((issue) => issue.message) }
}

describe('required-message-valibot', () => {
  it('answers a missing title with the x-required-message of Title', async () => {
    expect(await rejected({})).toStrictEqual({ status: 400, messages: ['Enter a title'] })
  })

  it('answers a title that is no string with the same message', async () => {
    expect(await rejected({ title: 1 })).toStrictEqual({ status: 400, messages: ['Enter a title'] })
  })

  it('lets a title through', async () => {
    const res = await post({ title: 'ok' })
    expect(res.status).toBe(200)
    expect(await res.json()).toStrictEqual({ json: { title: 'ok' } })
  })
})
