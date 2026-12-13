// The clients and rpc of a split app, against the app they are typed by: cases/client-split
// (`split: true`, each handler file a Hono the entry mounts as its group) and
// cases/define-split (`defineHandler` with `split`, the routes of each group chained on the
// one instance), and the same under each other layout: cases/define-split-mount (`layout:
// 'split'`) and cases/define-split-single (`layout: 'single'`).
//
// Each group has a client of its own, but every group is registered on the one app, so a call
// through any of them reaches it. `fetch` is replaced by the app's own `request`, as in
// client.test.ts.
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test'

// Both cases are generated from one document, so their rpc modules export the same functions.
import type * as Rpc from '../__app__/client-split/src/rpc.ts'

const urls: string[] = []

describe.each(['client-split', 'define-split', 'define-split-mount', 'define-split-single'])(
  '%s',
  (name) => {
    beforeAll(async () => {
      urls.length = 0
      const mod = (await import(`../__app__/${name}/src/index.ts`)) as { default: Hono }
      vi.stubGlobal('fetch', (...[input, init]: Parameters<typeof fetch>) => {
        urls.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
        return mod.default.request(input, init)
      })
    })

    // cspell:ignore unstub -- vitest's `unstubAllGlobals`
    afterAll(() => {
      vi.unstubAllGlobals()
    })

    it('reaches the one app through the client of each group', async () => {
      const { get, get202401Reports, getPetsPetId } = (await import(
        `../__app__/${name}/src/rpc.ts`
      )) as typeof Rpc
      expect(await getPetsPetId({ param: { petId: '7' } })).toStrictEqual({ param: { petId: 7 } })
      expect(await get202401Reports()).toStrictEqual({})
      expect(await get()).toStrictEqual({})
      expect(urls).toStrictEqual(['/api/pets/7', '/api/2024-01/reports', '/api'])
    })
  },
)
