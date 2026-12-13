import { describe, expect, it } from 'vite-plus/test'

import {
  collectRoutes,
  collectWebhookRoutes,
  makeHandlerFileName,
  nameHandlerFiles,
  pathItemsOf,
  resolveRef,
} from './operations.js'

const ok = { responses: { '200': { description: 'ok' } } }

const openapi = {
  openapi: '3.1.0',
  info: { title: 't', version: '1' },
  paths: {
    '/': { get: ok },
    '/users': { get: ok, post: ok },
    '/users/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      get: ok,
      head: ok,
      summary: 'not an operation',
    },
    '/shared': { $ref: '#/components/pathItems/Shared' },
    '/empty': { summary: 'no operations' },
  },
  webhooks: { newUser: { post: ok } },
  components: { pathItems: { Shared: { delete: ok } } },
} as never

describe('collectRoutes', () => {
  // `/users/{id}` declares `head` beside `get`: Hono answers HEAD with the GET route, so no
  // route is written for it.
  it('groups operations by first path segment, with Hono paths and Path Item parameters', () => {
    expect([...collectRoutes(openapi)]).toStrictEqual([
      ['__root', [{ method: 'get', path: '/', operation: ok, parameters: [] }]],
      [
        'users',
        [
          { method: 'get', path: '/users', operation: ok, parameters: [] },
          { method: 'post', path: '/users', operation: ok, parameters: [] },
          {
            method: 'get',
            path: '/users/:id',
            operation: ok,
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          },
        ],
      ],
      ['shared', [{ method: 'delete', path: '/shared', operation: ok, parameters: [] }]],
    ])
  })
})

describe('pathItemsOf', () => {
  it('reads no Path Item from a document that has webhooks and no paths', () => {
    expect(
      pathItemsOf({
        openapi: '3.1.0',
        info: { title: 't', version: '1' },
        webhooks: { ping: { post: ok } },
      } as never),
    ).toStrictEqual({})
  })

  it('leaves out the extensions of paths, whatever they hold', () => {
    expect(
      pathItemsOf({
        openapi: '3.0.0',
        info: { title: 't', version: '1' },
        paths: {
          'x-an-extension-null': null,
          'x-context-root': '/apis/registry/v2',
          'x-internal': { get: ok },
          '/thing': { get: ok },
        },
      } as never),
    ).toStrictEqual({ '/thing': { get: ok } })
  })
})

describe('collectRoutes: a document with no Path Item to read', () => {
  it('collects no route from a document without paths', () => {
    expect([
      ...collectRoutes({
        openapi: '3.1.0',
        info: { title: 't', version: '1' },
        webhooks: { ping: { post: ok } },
      } as never),
    ]).toStrictEqual([])
  })

  it('collects the routes beside an extension of paths', () => {
    expect([
      ...collectRoutes({
        openapi: '3.0.0',
        info: { title: 't', version: '1' },
        paths: {
          'x-an-extension-null': null,
          'x-context-root': '/apis/registry/v2',
          '/thing': { get: ok },
        },
      } as never),
    ]).toStrictEqual([
      ['thing', [{ method: 'get', path: '/thing', operation: ok, parameters: [] }]],
    ])
  })
})

describe('collectWebhookRoutes', () => {
  it('serves each webhook as /<name>', () => {
    expect(collectWebhookRoutes(openapi)).toStrictEqual([
      { method: 'post', path: '/newUser', operation: ok, parameters: [] },
    ])
  })
})

function document(paths: readonly string[]) {
  return { paths: Object.fromEntries(paths.map((path) => [path, { get: ok }])) } as never
}

describe('nameHandlerFiles', () => {
  it('keeps a first-segment parameter out of the group of a static segment of its name', () => {
    const paths = ['/{user}', '/user', '/{org_id}/items', '/org-id', '/{slug}', '/realTimeEvents']
    const nameOf = nameHandlerFiles(document(paths))
    expect(paths.map(nameOf)).toStrictEqual([
      '{user}',
      'user',
      '{org_id}',
      'org-id',
      'slug',
      'real-time-events',
    ])
    expect([...collectRoutes(document(paths)).keys()]).toStrictEqual(paths.map(nameOf))
  })
})

describe('makeHandlerFileName', () => {
  it.each([
    ['/', '__root'],
    ['/realTimeEvents', 'real-time-events'],
    ['/user_profiles/{id}', 'user-profiles'],
    ['/userAPIKeys', 'user-api-keys'],
    ['/Users', 'users'],
    ['/{org_id}/items', 'org-id'],
    ['/2010-04-01/calls', '2010-04-01'],
    ['/ユーザー/{id}', 'ユーザー'],
    ['/{}/x', '{}'],
  ])('%s → %s', (path, expected) => {
    expect(makeHandlerFileName(path)).toBe(expected)
  })
})

describe('resolveRef', () => {
  const map = { A: { name: 'a' } }

  it.each([
    [{ $ref: '#/components/parameters/A' }, { name: 'a' }],
    [{ $ref: '#/components/parameters/Missing' }, undefined],
    [{ name: 'inline' }, { name: 'inline' }],
    [undefined, undefined],
  ])('%j', (value, expected) => {
    expect(resolveRef(value as never, map)).toStrictEqual(expected)
  })
})
