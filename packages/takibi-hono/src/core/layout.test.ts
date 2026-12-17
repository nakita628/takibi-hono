import { describe, expect, it } from 'vite-plus/test'

import type { TakibiHonoConfig } from './layout.js'
import { makeAppSpecifier, makeHandlersSpecifier, makeSpecifier, resolveLayout } from './layout.js'

const base = { input: 'openapi.yaml', schema: 'zod' } as const

const aggregateTarget = (file: string) => ({ output: file, split: false, package: undefined })

describe('resolveLayout', () => {
  it('puts every component kind in src/components/index.ts by default', () => {
    const layout = resolveLayout(base)
    expect(layout.handlersDir).toBe('src/handlers')
    expect(layout.appDir).toBe('src')
    expect(layout.aggregate).toBe('src/components/index.ts')
    expect(layout.targets.schemas).toStrictEqual({
      ...aggregateTarget('src/components/index.ts'),
      exportTypes: true,
    })
    expect(layout.targets.responses).toStrictEqual({
      ...aggregateTarget('src/components/index.ts'),
      exportTypes: false,
    })
  })

  it.each([
    ['src/api/components.ts', 'src/api/components.ts'],
    ['src/api/components', 'src/api/components/index.ts'],
  ])('aggregates into components.output %s', (output, file) => {
    const { handlersDir, appDir, aggregate } = resolveLayout({
      ...base,
      output: 'app/routes',
      components: { output },
    })
    expect({ handlersDir, appDir, aggregate }).toStrictEqual({
      handlersDir: 'app/routes',
      appDir: 'app',
      aggregate: file,
    })
  })

  it('places only the configured kinds (schemas always) in per-kind mode', () => {
    const layout = resolveLayout({
      ...base,
      components: {
        responses: { output: 'src/responses', split: true, package: '@acme/responses' },
        parameters: { output: 'src/parameters.ts', split: true, exportTypes: true },
      },
    })
    expect(layout.aggregate).toBeUndefined()
    expect(layout.targets).toStrictEqual({
      schemas: {
        output: 'src/components/index.ts',
        split: false,
        exportTypes: false,
        package: undefined,
      },
      responses: {
        output: 'src/responses',
        split: true,
        exportTypes: false,
        package: '@acme/responses',
      },
      parameters: {
        output: 'src/parameters.ts',
        split: false,
        exportTypes: true,
        package: undefined,
      },
    })
  })
})

/** What `defineHandler` decides of a layout. */
function flags(layout: ReturnType<typeof resolveLayout>) {
  return {
    single: layout.single,
    inline: layout.inline,
    registered: layout.registered,
    app: layout.app,
    handlersDir: layout.handlersDir,
    aggregate: layout.aggregate,
  }
}

describe('resolveLayout: defineHandler', () => {
  it.each([
    [
      'without defineHandler: handler files the entry mounts',
      {},
      { single: false, inline: false, registered: false, app: 'src/server/index.ts' },
    ],
    [
      'split: handler files with each handler in its route, which the entry mounts',
      { defineHandler: { split: true } },
      { single: false, inline: true, registered: false, app: 'src/server/index.ts' },
    ],
    [
      "split 'handlers': handler files that export the handlers, which the entry registers",
      { defineHandler: { split: 'handlers' } },
      { single: false, inline: false, registered: true, app: 'src/server/index.ts' },
    ],
    [
      'no split: the handlers inline in the entry, and no handler file',
      { defineHandler: {} },
      { single: true, inline: false, registered: false, app: 'src/server/index.ts' },
    ],
    [
      'split false, the same as none',
      { defineHandler: { split: false } },
      { single: true, inline: false, registered: false, app: 'src/server/index.ts' },
    ],
    [
      'true, the same as no split',
      { defineHandler: true },
      { single: true, inline: false, registered: false, app: 'src/server/index.ts' },
    ],
  ] as const)('%s', (_, config, expected) => {
    const layout = resolveLayout({ ...base, ...config, output: 'src/server/handlers' })
    expect(flags(layout)).toStrictEqual({
      ...expected,
      handlersDir: 'src/server/handlers',
      aggregate: 'src/components/index.ts',
    })
  })

  it('makes the file the one-shot mode names the whole app, which holds the components', () => {
    const layout = resolveLayout({ ...base, defineHandler: { output: 'src/server/app.ts' } })
    expect(flags(layout)).toStrictEqual({
      single: true,
      inline: false,
      registered: false,
      app: 'src/server/app.ts',
      handlersDir: 'src/handlers',
      aggregate: 'src/server/app.ts',
    })
    expect(layout.targets.schemas?.output).toBe('src/server/app.ts')
  })

  it('keeps the components apart when components names a module', () => {
    const layout = resolveLayout({
      ...base,
      defineHandler: { output: 'src/app.ts' },
      components: { output: 'src/components.ts' },
    })
    expect(layout.app).toBe('src/app.ts')
    expect(layout.aggregate).toBe('src/components.ts')
  })
})

// `packages/` is a package of its own; everything else is the app's.
const twoPackages = (file: string) => (/(?:^|\/)packages\//u.test(file) ? '/pkg' : '/app')

describe('makeSpecifier', () => {
  const layout = resolveLayout(base)
  const target = {
    output: 'src/components/index.ts',
    split: false,
    exportTypes: false,
    package: undefined,
  }

  it.each([
    ['src/handlers', target, '../components'],
    ['src/components', target, '.'],
    ['src/handlers', { ...target, output: 'src/schemas', split: true }, '../schemas'],
    // `package` is for other packages: inside the same one the import stays relative.
    ['src/handlers', { ...target, package: '@acme/components' }, '../components'],
  ])('from %s', (fromDir, t, expected) => {
    expect(makeSpecifier(layout, fromDir, t)).toBe(expected)
  })

  it('imports a target of another package by its package name', () => {
    expect(
      makeSpecifier({ ...layout, packageRoot: twoPackages }, 'src/handlers', {
        ...target,
        output: 'packages/components/src/index.ts',
        package: '@acme/components',
      }),
    ).toBe('@acme/components')
  })

  it.each([
    ['a target in the app directory', target, '@/components'],
    [
      'a split target in the app directory',
      { ...target, output: 'src/schemas', split: true },
      '@/schemas',
    ],
    [
      'a target outside the app directory',
      { ...target, output: 'shared/components.ts' },
      '../../shared/components',
    ],
  ])('resolves %s through the path alias only inside the app directory', (_, t, expected) => {
    expect(makeSpecifier({ ...layout, pathAlias: '@/' }, 'src/handlers', t)).toBe(expected)
  })

  it('does not use the path alias from a file of another package', () => {
    const layoutWithAlias = { ...layout, pathAlias: '@/', packageRoot: twoPackages }
    expect(makeSpecifier(layoutWithAlias, 'packages/kit/src', target)).toBe(
      '../../../src/components',
    )
  })
})

// What hono-takibi writes for the same layout and `pathAlias` (#174): the client imports the app
// entry under the alias, and the entry the files of its directory.
const appTarget = (output: string) => ({
  output,
  split: false,
  exportTypes: false,
  package: undefined,
})

describe('makeAppSpecifier', () => {
  it.each([
    ['no path alias', 'src/handlers', undefined, '..'],
    ['an alias that names a root', 'src/handlers', '@/', '@/index'],
    ['a # alias that names a root', 'src/handlers', '#/', '#/index'],
    ['an alias that names the directory of the entry', 'src/api/handlers', '@/api/', '@/api'],
    ['no path alias, the entry in src/api', 'src/api/handlers', undefined, '../api'],
  ])('imports the app entry with %s', (_, output, pathAlias, expected) => {
    const layout = { ...resolveLayout({ ...base, output }), pathAlias }
    expect(makeAppSpecifier(layout, 'src/lib', appTarget(layout.app))).toBe(expected)
  })

  it('does not use the path alias from a file of another package', () => {
    const layout = { ...resolveLayout(base), pathAlias: '@/', packageRoot: twoPackages }
    expect(makeAppSpecifier(layout, 'packages/web/src', appTarget(layout.app))).toBe('../../../src')
  })
})

describe('makeHandlersSpecifier', () => {
  it.each([
    ['src/handlers', undefined, './handlers'],
    ['src/handlers', '@/', '@/handlers'],
    ['src/handlers', '#/', '#/handlers'],
    ['src/api/handlers', '@/api/', '@/api/handlers'],
  ])('imports %s with the path alias %s', (output, pathAlias, expected) => {
    expect(makeHandlersSpecifier({ ...resolveLayout({ ...base, output }), pathAlias })).toBe(
      expected,
    )
  })
})

// The `index.ts` beside the client re-exports it, as hono-takibi writes one, unless the client is
// that file or another output is: the app entry, the barrel of the handlers, a components
// module, rpc, a query hook, the types.
const CLIENT_BARRELS: readonly (readonly [
  string,
  Partial<TakibiHonoConfig>,
  string | undefined,
])[] = [
  [
    'a client in a directory of its own',
    { client: { output: 'src/lib/client.ts', baseUrl: '/' } },
    'src/lib/index.ts',
  ],
  [
    'a client written to an index.ts',
    { client: { output: 'src/lib/index.ts', baseUrl: '/' } },
    undefined,
  ],
  [
    'a client beside the app entry',
    { client: { output: 'src/client.ts', baseUrl: '/' } },
    undefined,
  ],
  [
    'a client in the handlers directory',
    { client: { output: 'src/handlers/client.ts', baseUrl: '/' } },
    undefined,
  ],
  [
    'a client beside the module of the components',
    { client: { output: 'src/components/client.ts', baseUrl: '/' } },
    undefined,
  ],
  [
    'a client beside rpc written to an index.ts',
    { client: { output: 'src/lib/client.ts', baseUrl: '/' }, rpc: { output: 'src/lib/index.ts' } },
    undefined,
  ],
  [
    'a client beside a query hook written to an index.ts',
    { client: { output: 'src/lib/client.ts', baseUrl: '/' }, swr: { output: 'src/lib/index.ts' } },
    undefined,
  ],
  [
    'a client beside the types written to an index.ts',
    { client: { output: 'src/lib/client.ts', baseUrl: '/' }, type: { output: 'src/lib/index.ts' } },
    undefined,
  ],
  ['no client', {}, undefined],
]

describe('resolveLayout: the barrel of the client', () => {
  it.each(CLIENT_BARRELS)('%s', (_, config, barrel) => {
    expect(resolveLayout({ ...base, ...config }).clientBarrel).toBe(barrel)
  })
})
