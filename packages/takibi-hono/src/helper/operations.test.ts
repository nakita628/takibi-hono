import { describe, expect, it } from 'vite-plus/test'

import {
  collectRoutes,
  collectWebhookRoutes,
  makeHandlerFileName,
  nameHandlerFiles,
  pathItemsOf,
  resolvePathItem,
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

/** A document with `pathItems` among its components, and `paths`. */
function documentOf(
  paths: Readonly<{ [path: string]: unknown }>,
  pathItems: Readonly<{ [name: string]: unknown }> = {},
) {
  return {
    openapi: '3.1.1',
    info: { title: 't', version: '1' },
    paths,
    components: { pathItems, schemas: { Pet: { type: 'object', description: 'a pet' } } },
  } as never
}

describe('a Path Item behind a $ref (#235)', () => {
  const created = { responses: { '201': { description: 'created' } } }
  const page = { name: 'page', in: 'query', schema: { type: 'integer' } }
  const tenant = { name: 'X-Tenant', in: 'header', required: true, schema: { type: 'string' } }

  it.each([
    ['one of the components', '#/components/pathItems/Pets'],
    ['an alias with a description of its own', '#/components/pathItems/Alias'],
    ['an alias of the alias', '#/components/pathItems/Again'],
    [
      'one under a name with a space, a slash and a percent sign',
      '#/components/pathItems/100%25%20of~1it',
    ],
    ['one under a name whose percent sign is not encoded', '#/components/pathItems/100%'],
    ['the one of another path, as a file two paths share is', '#/paths/~1animals'],
  ])('is the one it names: %s', (_, $ref) => {
    const Pets = { get: ok }
    const pathItems = {
      Pets,
      Alias: { $ref: '#/components/pathItems/Pets', description: 'Shared' },
      Again: { $ref: '#/components/pathItems/Alias', summary: 'Shared again' },
      '100% of/it': Pets,
      '100%': Pets,
    }
    const doc = documentOf({ '/pets': { $ref }, '/animals': Pets }, pathItems)
    expect(collectRoutes(doc).get('pets')).toStrictEqual([
      { method: 'get', path: '/pets', operation: ok, parameters: [] },
    ])
  })

  it('keeps what stands beside the $ref, in place of what it names of the same method, or of the same name and location', () => {
    const own = { ...tenant, name: 'x-tenant', required: false }
    const doc = documentOf(
      {
        '/pets': {
          $ref: '#/components/pathItems/Alias',
          summary: 'Pets',
          put: created,
          parameters: [own],
        },
      },
      {
        Pets: { get: ok, put: ok, summary: 'Shared', parameters: [page, tenant] },
        Alias: { $ref: '#/components/pathItems/Pets', post: created },
      },
    )
    expect(pathItemsOf(doc)).toStrictEqual({
      '/pets': { get: ok, put: created, summary: 'Pets', parameters: [own, page], post: created },
    })
  })

  it('serves the operations of a webhook', () => {
    expect(
      collectWebhookRoutes({
        openapi: '3.1.1',
        info: { title: 't', version: '1' },
        webhooks: { newPet: { $ref: '#/components/pathItems/Alias' } },
        components: {
          pathItems: {
            Pets: { post: ok },
            Alias: { $ref: '#/components/pathItems/Pets', description: 'Shared' },
          },
        },
      } as never),
    ).toStrictEqual([{ method: 'post', path: '/newPet', operation: ok, parameters: [] }])
  })

  it.each([
    [
      '#/components/pathItems/Self',
      'Cyclic path item reference: #/components/pathItems/Self -> #/components/pathItems/Self',
    ],
    [
      '#/components/pathItems/One',
      'Cyclic path item reference: #/components/pathItems/One -> #/components/pathItems/Two -> #/components/pathItems/One',
    ],
    ['#/components/schemas/Pet', 'Not a Path Item Object: #/components/schemas/Pet'],
    ['#/paths/~1animals/get', 'Not a Path Item Object: #/paths/~1animals/get'],
    ['#/info/title', 'Not a Path Item Object: #/info/title'],
    ['#/components/pathItems/None', 'Not a Path Item Object: #/components/pathItems/None'],
    ['pets.yaml', 'Not a Path Item Object: pets.yaml'],
  ])('does not follow %s, and says why', ($ref, error) => {
    const doc = documentOf(
      { '/animals': { get: ok }, '/pets': { $ref } },
      {
        Self: { $ref: '#/components/pathItems/Self' },
        One: { $ref: '#/components/pathItems/Two' },
        Two: { $ref: '#/components/pathItems/One', description: 'two' },
      },
    )
    expect(resolvePathItem({ $ref } as never, doc)).toStrictEqual({ ok: false, error })
    expect(pathItemsOf(doc)).toStrictEqual({ '/animals': { get: ok }, '/pets': { $ref } })
  })
})

describe('pathItemsOf', () => {
  it('reads no Path Item from a document that has webhooks and no paths', () => {
    expect(
      pathItemsOf({
        openapi: '3.1.0',
        info: { title: 't', version: '1' },
        webhooks: { ping: { post: ok } },
      }),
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
      }),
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
