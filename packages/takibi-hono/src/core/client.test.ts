import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import { Effect } from 'effect'
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test'

import { parseOpenAPI } from '../openapi/index.js'
import { ClientError, makeClients } from './client.js'
import type { ClientConfig, ClientOptions, Layout } from './layout.js'
import { HOOK_LIBRARIES, resolveLayout } from './layout.js'

const MINI_YAML = `openapi: 3.0.3
info:
  title: Mini
  version: 1.0.0
paths:
  /ping:
    get:
      summary: Ping
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                properties:
                  message:
                    type: string
                required:
                  - message
`

let tempBase: string
let specPath: `${string}.yaml` = 'spec.yaml'

beforeAll(async () => {
  tempBase = fs.mkdtempSync(path.join(os.tmpdir(), 'takibi-hono-client-test-'))
  specPath = `${path.join(tempBase, 'spec')}.yaml`
  await fsp.writeFile(specPath, MINI_YAML)
})

const tmpDirs: string[] = []
afterAll(async () => {
  await Promise.all(tmpDirs.map((d) => fsp.rm(d, { recursive: true, force: true }).catch(() => {})))
  if (tempBase) await fsp.rm(tempBase, { recursive: true, force: true }).catch(() => {})
})

/** The hooks of the one operation of a split app, by library: each calls the client of its group. */
const SPLIT_HOOKS: { readonly [library in (typeof HOOK_LIBRARIES)[number]]: string } = {
  swr: `import useSWR from 'swr'
import useSWRImmutable from 'swr/immutable'
import type { Key, SWRConfiguration } from 'swr'
import type { ClientRequestOptions } from 'hono/client'
import { parseResponse } from 'hono/client'
import { pingClient } from './client'

export function getPingKey() {
  return ['ping'] as const
}

export function getGetPingKey() {
  return ['ping', '/ping'] as const
}

export function useGetPing<TError = unknown>(options?: {
  swr?: SWRConfiguration<
    Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
    TError
  > & { swrKey?: Key; enabled?: boolean }
  options?: ClientRequestOptions
}) {
  const { swr: swrOptions, options: clientOptions } = options ?? {}
  const { swrKey: customKey, enabled, ...restSwrOptions } = swrOptions ?? {}
  const swrKey = enabled !== false ? (customKey === undefined ? getGetPingKey() : customKey) : null
  return {
    swrKey,
    ...useSWR<
      Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
      TError
    >(
      swrKey,
      async () => parseResponse(pingClient.ping.$get(undefined, clientOptions)),
      restSwrOptions,
    ),
  }
}

export function useImmutableGetPing<TError = unknown>(options?: {
  swr?: SWRConfiguration<
    Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
    TError
  > & { swrKey?: Key; enabled?: boolean }
  options?: ClientRequestOptions
}) {
  const { swr: swrOptions, options: clientOptions } = options ?? {}
  const { swrKey: customKey, enabled, ...restSwrOptions } = swrOptions ?? {}
  const swrKey = enabled !== false ? (customKey === undefined ? getGetPingKey() : customKey) : null
  return {
    swrKey,
    ...useSWRImmutable<
      Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
      TError
    >(
      swrKey,
      async () => parseResponse(pingClient.ping.$get(undefined, clientOptions)),
      restSwrOptions,
    ),
  }
}
`,
  'tanstack-query': `import { useQuery, useSuspenseQuery, queryOptions } from '@tanstack/react-query'
import type {
  UseQueryOptions,
  UseSuspenseQueryOptions,
  DefaultError,
  QueryClient,
} from '@tanstack/react-query'
import type { ClientRequestOptions } from 'hono/client'
import { parseResponse } from 'hono/client'
import { pingClient } from './client'

export function getPingKey() {
  return ['ping'] as const
}

export function getPingQueryKey() {
  return ['ping', '/ping'] as const
}

export function getPingQueryOptions<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(options?: ClientRequestOptions) {
  return queryOptions<
    Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
    TError,
    TData,
    ReturnType<typeof getPingQueryKey>
  >({
    queryKey: getPingQueryKey(),
    queryFn({ signal }) {
      return parseResponse(
        pingClient.ping.$get(undefined, { ...options, init: { ...options?.init, signal } }),
      )
    },
  })
}

export function usePing<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(
  options?: {
    query?: Omit<
      UseQueryOptions<
        Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
        TError,
        TData,
        ReturnType<typeof getPingQueryKey>
      >,
      'queryKey' | 'queryFn'
    >
    options?: ClientRequestOptions
  },
  queryClient?: QueryClient,
) {
  const { query: queryOptions, options: clientOptions } = options ?? {}
  return useQuery(
    { ...getPingQueryOptions<TData, TError>(clientOptions), ...queryOptions },
    queryClient,
  )
}

export function useSuspensePing<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(
  options?: {
    query?: Omit<
      UseSuspenseQueryOptions<
        Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
        TError,
        TData,
        ReturnType<typeof getPingQueryKey>
      >,
      'queryKey' | 'queryFn'
    >
    options?: ClientRequestOptions
  },
  queryClient?: QueryClient,
) {
  const { query: queryOptions, options: clientOptions } = options ?? {}
  return useSuspenseQuery(
    { ...getPingQueryOptions<TData, TError>(clientOptions), ...queryOptions },
    queryClient,
  )
}
`,
  'preact-query': `import { useQuery, useSuspenseQuery, queryOptions } from '@tanstack/preact-query'
import type {
  UseQueryOptions,
  UseSuspenseQueryOptions,
  DefaultError,
  QueryClient,
} from '@tanstack/preact-query'
import type { ClientRequestOptions } from 'hono/client'
import { parseResponse } from 'hono/client'
import { pingClient } from './client'

export function getPingKey() {
  return ['ping'] as const
}

export function getPingQueryKey() {
  return ['ping', '/ping'] as const
}

export function getPingQueryOptions<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(options?: ClientRequestOptions) {
  return queryOptions<
    Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
    TError,
    TData,
    ReturnType<typeof getPingQueryKey>
  >({
    queryKey: getPingQueryKey(),
    queryFn({ signal }) {
      return parseResponse(
        pingClient.ping.$get(undefined, { ...options, init: { ...options?.init, signal } }),
      )
    },
  })
}

export function usePing<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(
  options?: {
    query?: Omit<
      UseQueryOptions<
        Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
        TError,
        TData,
        ReturnType<typeof getPingQueryKey>
      >,
      'queryKey' | 'queryFn'
    >
    options?: ClientRequestOptions
  },
  queryClient?: QueryClient,
) {
  const { query: queryOptions, options: clientOptions } = options ?? {}
  return useQuery(
    { ...getPingQueryOptions<TData, TError>(clientOptions), ...queryOptions },
    queryClient,
  )
}

export function useSuspensePing<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(
  options?: {
    query?: Omit<
      UseSuspenseQueryOptions<
        Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
        TError,
        TData,
        ReturnType<typeof getPingQueryKey>
      >,
      'queryKey' | 'queryFn'
    >
    options?: ClientRequestOptions
  },
  queryClient?: QueryClient,
) {
  const { query: queryOptions, options: clientOptions } = options ?? {}
  return useSuspenseQuery(
    { ...getPingQueryOptions<TData, TError>(clientOptions), ...queryOptions },
    queryClient,
  )
}
`,
  'solid-query': `import { createQuery, queryOptions } from '@tanstack/solid-query'
import type { UndefinedInitialDataOptions, DefaultError, QueryClient } from '@tanstack/solid-query'
import type { ClientRequestOptions } from 'hono/client'
import { parseResponse } from 'hono/client'
import { pingClient } from './client'

export function getPingKey() {
  return ['ping'] as const
}

export function getPingQueryKey() {
  return ['ping', '/ping'] as const
}

export function getPingQueryOptions<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(options?: ClientRequestOptions) {
  return queryOptions<
    Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
    TError,
    TData,
    ReturnType<typeof getPingQueryKey>
  >({
    queryKey: getPingQueryKey(),
    queryFn({ signal }) {
      return parseResponse(
        pingClient.ping.$get(undefined, { ...options, init: { ...options?.init, signal } }),
      )
    },
  })
}

export function createPing<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(
  options?: () => {
    query?: Omit<
      ReturnType<
        UndefinedInitialDataOptions<
          Awaited<
            ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
          >,
          TError,
          TData,
          ReturnType<typeof getPingQueryKey>
        >
      >,
      'queryKey' | 'queryFn'
    >
    options?: ClientRequestOptions
  },
  queryClient?: () => QueryClient,
) {
  return createQuery(() => {
    const { query, options: clientOptions } = options?.() ?? {}
    return { ...getPingQueryOptions<TData, TError>(clientOptions), ...query }
  }, queryClient)
}
`,
  'vue-query': `import { useQuery } from '@tanstack/vue-query'
import type {
  UseQueryOptions,
  QueryFunctionContext,
  DefaultError,
  QueryClient,
} from '@tanstack/vue-query'
import type { ClientRequestOptions } from 'hono/client'
import { parseResponse } from 'hono/client'
import { pingClient } from './client'

export function getPingKey() {
  return ['ping'] as const
}

export function getPingQueryKey() {
  return ['ping', '/ping'] as const
}

export function getPingQueryOptions(options?: ClientRequestOptions) {
  return {
    queryKey: getPingQueryKey(),
    queryFn({ signal }: QueryFunctionContext) {
      return parseResponse(
        pingClient.ping.$get(undefined, { ...options, init: { ...options?.init, signal } }),
      )
    },
  }
}

export function usePing<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(
  options?: {
    query?: Omit<
      Extract<
        UseQueryOptions<
          Awaited<
            ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
          >,
          TError,
          TData,
          Awaited<
            ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
          >,
          ReturnType<typeof getPingQueryKey>
        >,
        { queryKey: unknown }
      >,
      'queryKey' | 'queryFn'
    >
    options?: ClientRequestOptions
  },
  queryClient?: QueryClient,
) {
  const { query: queryOptions, options: clientOptions } = options ?? {}
  return useQuery<
    Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
    TError,
    TData,
    ReturnType<typeof getPingQueryKey>
  >(
    {
      ...queryOptions,
      queryKey: getPingQueryKey(),
      queryFn({ signal }) {
        return parseResponse(
          pingClient.ping.$get(undefined, {
            ...clientOptions,
            init: { ...clientOptions?.init, signal },
          }),
        )
      },
    },
    queryClient,
  )
}
`,
  'svelte-query': `import { createQuery, queryOptions } from '@tanstack/svelte-query'
import type { CreateQueryOptions, DefaultError, QueryClient } from '@tanstack/svelte-query'
import type { ClientRequestOptions } from 'hono/client'
import { parseResponse } from 'hono/client'
import { pingClient } from './client'

export function getPingKey() {
  return ['ping'] as const
}

export function getPingQueryKey() {
  return ['ping', '/ping'] as const
}

export function getPingQueryOptions<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(options?: ClientRequestOptions) {
  return queryOptions<
    Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
    TError,
    TData,
    ReturnType<typeof getPingQueryKey>
  >({
    queryKey: getPingQueryKey(),
    queryFn({ signal }) {
      return parseResponse(
        pingClient.ping.$get(undefined, { ...options, init: { ...options?.init, signal } }),
      )
    },
  })
}

export function createPing<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(
  options?: () => {
    query?: Omit<
      CreateQueryOptions<
        Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
        TError,
        TData,
        ReturnType<typeof getPingQueryKey>
      >,
      'queryKey' | 'queryFn'
    >
    options?: ClientRequestOptions
  },
  queryClient?: () => QueryClient,
) {
  return createQuery(() => {
    const { query, options: clientOptions } = options?.() ?? {}
    return { ...getPingQueryOptions<TData, TError>(clientOptions), ...query }
  }, queryClient)
}
`,
  'angular-query': `import { injectQuery, queryOptions } from '@tanstack/angular-query'
import type { CreateQueryOptions, DefaultError } from '@tanstack/angular-query'
import type { ClientRequestOptions } from 'hono/client'
import { parseResponse } from 'hono/client'
import { pingClient } from './client'

export function getPingKey() {
  return ['ping'] as const
}

export function getPingQueryKey() {
  return ['ping', '/ping'] as const
}

export function getPingQueryOptions<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(options?: ClientRequestOptions) {
  return queryOptions<
    Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
    TError,
    TData,
    ReturnType<typeof getPingQueryKey>
  >({
    queryKey: getPingQueryKey(),
    queryFn({ signal }) {
      return parseResponse(
        pingClient.ping.$get(undefined, { ...options, init: { ...options?.init, signal } }),
      )
    },
  })
}

export function injectPing<
  TData = Awaited<
    ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>
  >,
  TError = DefaultError,
>(
  options?: () => {
    query?: Omit<
      CreateQueryOptions<
        Awaited<ReturnType<typeof parseResponse<Awaited<ReturnType<typeof pingClient.ping.$get>>>>>,
        TError,
        TData,
        ReturnType<typeof getPingQueryKey>
      >,
      'queryKey' | 'queryFn'
    >
    options?: ClientRequestOptions
  },
) {
  return injectQuery(() => {
    const { query, options: clientOptions } = options?.() ?? {}
    return { ...getPingQueryOptions<TData, TError>(clientOptions), ...query }
  })
}
`,
}

function tmpDir(label: string): string {
  const d = path.join(os.tmpdir(), `takibi-hono-client-__test_${label}_${Date.now()}`)
  tmpDirs.push(d)
  return d
}

function openapi() {
  return Effect.runPromise(Effect.provide(parseOpenAPI(specPath), NodeFileSystem.layer))
}

function escapes(output: string) {
  return new ClientError({
    message: `Client output path "${output}" escapes the project directory. Use a path inside the project (remove leading "/" or "..").`,
  })
}

/**
 * `makeClients` over a config with the client-side keys (the app entry at `src/index.ts`) and
 * its layout. `packageOf` names the package a path is written into; by default there is one.
 */
async function generate(
  dir: string,
  keys: ClientConfig,
  options: {
    readonly basePath?: string
    readonly split?: boolean
    readonly packageOf?: (file: string) => string
  } = {},
) {
  const config = {
    input: specPath,
    schema: 'zod',
    ...keys,
    ...(options.basePath !== undefined && { basePath: options.basePath }),
    ...(options.split !== undefined && { split: options.split }),
  } as const
  const { packageOf } = options
  const layout: Layout = {
    ...resolveLayout(config),
    packageRoot: (file) => packageOf?.(path.relative(dir, path.resolve(dir, file))),
  }
  return makeClients(await openapi(), config, layout, dir)
}

/** The typed client at `output`, created for the same origin unless the test says otherwise. */
const client = (output: string, rest: Partial<ClientOptions> = {}): ClientOptions => ({
  output,
  baseUrl: '/',
  ...rest,
})

const read = (dir: string, file: string) => fsp.readFile(path.join(dir, file), 'utf8')

// Two packages: `web/` and everything else.
const packageOf = (file: string) => (file.startsWith('web') ? 'web' : 'root')

describe('makeClients', () => {
  it.concurrent('generates every configured client target inside the base dir', async () => {
    const d = tmpDir('all')
    await Effect.runPromise(
      Effect.provide(
        await generate(d, {
          client: client('client.ts'),
          rpc: { output: 'rpc.ts' },
          swr: { output: 'swr.ts' },
          'tanstack-query': { output: 'tanstack.ts' },
          'svelte-query': { output: 'svelte.ts' },
          'vue-query': { output: 'vue.ts' },
          'preact-query': { output: 'preact.ts' },
          'solid-query': { output: 'solid.ts' },
          'angular-query': { output: 'angular.ts' },
          type: { output: 'types.ts' },
          docs: { output: 'docs.md', curl: false },
        }),
        NodeFileSystem.layer,
      ),
    )
    for (const file of [
      'client.ts',
      'rpc.ts',
      'swr.ts',
      'tanstack.ts',
      'svelte.ts',
      'vue.ts',
      'preact.ts',
      'solid.ts',
      'angular.ts',
      'types.ts',
      'docs.md',
    ]) {
      expect(fs.existsSync(path.join(d, file))).toBe(true)
    }
  })

  it.concurrent('writes the typed client of the app entry, below the base path', async () => {
    const d = tmpDir('typed_client')
    await Effect.runPromise(
      Effect.provide(
        await generate(
          d,
          { client: client('client.ts', { credentials: 'include' }) },
          { basePath: '/v1' },
        ),
        NodeFileSystem.layer,
      ),
    )
    await expect(read(d, 'client.ts')).resolves.toBe(`import { hc } from 'hono/client'
import type { api } from './src'

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType('/', { init: { credentials: 'include' } }).v1
`)
  })

  it.concurrent('reads the base URL of the client from the environment', async () => {
    const d = tmpDir('env_client')
    await Effect.runPromise(
      Effect.provide(
        await generate(d, {
          client: client('src/client.ts', {
            baseUrl: { env: 'VITE_API_URL', source: 'import.meta.env' },
          }),
        }),
        NodeFileSystem.layer,
      ),
    )
    await expect(read(d, 'src/client.ts')).resolves.toBe(`import { hc } from 'hono/client'
import type { api } from '.'

const baseUrl = import.meta.env.VITE_API_URL!

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType(baseUrl)
`)
  })

  it.concurrent('delegated rpc output imports the generated client through the index.ts beside it', async () => {
    const d = tmpDir('rpc_content')
    await Effect.runPromise(
      Effect.provide(
        await generate(d, { client: client('lib/client.ts'), rpc: { output: 'rpc.ts' } }),
        NodeFileSystem.layer,
      ),
    )
    await expect(read(d, 'lib/index.ts')).resolves.toBe("export * from './client'\n")
    await expect(read(d, 'rpc.ts')).resolves
      .toBe(`import type { ClientRequestOptions } from 'hono/client'
import { client } from './lib'

export async function getPing(options?: ClientRequestOptions) {
  return await client.ping.$get(undefined, options)
}
`)
  })

  it.concurrent('writes a client per group of a split app, which rpc calls', async () => {
    const d = tmpDir('split')
    await Effect.runPromise(
      Effect.provide(
        await generate(
          d,
          { client: client('client.ts'), rpc: { output: 'rpc.ts' } },
          { basePath: '/api', split: true },
        ),
        NodeFileSystem.layer,
      ),
    )
    await expect(read(d, 'client.ts')).resolves.toBe(`import { hc } from 'hono/client'
import type { ping } from './src'

type PingClient = ReturnType<typeof hc<typeof ping>>

const hcPingWithType = (...args: Parameters<typeof hc>): PingClient => hc<typeof ping>(...args)

export const pingClient = hcPingWithType('/').api
`)
    await expect(read(d, 'rpc.ts')).resolves
      .toBe(`import type { ClientRequestOptions } from 'hono/client'
import { pingClient } from './client'

export async function getPing(options?: ClientRequestOptions) {
  return await pingClient.ping.$get(undefined, options)
}
`)
  })

  it.concurrent.each(HOOK_LIBRARIES)(
    'calls the client of the group of each operation from the %s hooks of a split app',
    async (library) => {
      const d = tmpDir(`split_${library}`)
      await Effect.runPromise(
        Effect.provide(
          await generate(
            d,
            { client: client('client.ts'), [library]: { output: 'hooks.ts' } },
            { basePath: '/api', split: true },
          ),
          NodeFileSystem.layer,
        ),
      )
      const hooks = await read(d, 'hooks.ts')
      expect(hooks).toBe(SPLIT_HOOKS[library])
    },
  )

  it.concurrent('delegated type output declares the app type derived from the spec', async () => {
    const d = tmpDir('type_content')
    await Effect.runPromise(
      Effect.provide(await generate(d, { type: { output: 'types.ts' } }), NodeFileSystem.layer),
    )
    await expect(read(d, 'types.ts')).resolves
      .toBe(`declare const routes: import('@hono/zod-openapi').OpenAPIHono<
  import('hono/types').Env,
  {
    '/ping': { $get: { input: {}; output: { message: string }; outputFormat: 'json'; status: 200 } }
  },
  '/'
>
export default routes
`)
  })

  it.concurrent('hands the base path and parseResponse to the rpc generator', async () => {
    const d = tmpDir('rpc_base_path')
    await Effect.runPromise(
      Effect.provide(
        await generate(
          d,
          { client: client('client.ts'), rpc: { output: 'rpc.ts', parseResponse: true } },
          { basePath: '/v1' },
        ),
        NodeFileSystem.layer,
      ),
    )
    // The client is handed out below the base path, so rpc addresses the document's paths.
    await expect(read(d, 'rpc.ts')).resolves
      .toBe(`import type { ClientRequestOptions } from 'hono/client'
import { parseResponse } from 'hono/client'
import { client } from './client'

export async function getPing(options?: ClientRequestOptions) {
  return await parseResponse(client.ping.$get(undefined, options))
}
`)
  })

  it.concurrent('imports the client of another package by client.package', async () => {
    const d = tmpDir('client_package')
    await Effect.runPromise(
      Effect.provide(
        await generate(
          d,
          {
            client: client('client.ts', { package: '@acme/client' }),
            rpc: { output: 'web/rpc.ts' },
          },
          { packageOf },
        ),
        NodeFileSystem.layer,
      ),
    )
    await expect(read(d, 'web/rpc.ts')).resolves
      .toBe(`import type { ClientRequestOptions } from 'hono/client'
import { client } from '@acme/client'

export async function getPing(options?: ClientRequestOptions) {
  return await client.ping.$get(undefined, options)
}
`)
  })

  it.concurrent('fails when rpc imports the client of another package that names none', async () => {
    const d = tmpDir('client_package_missing')
    const error = await Effect.runPromise(
      Effect.flip(
        Effect.provide(
          await generate(
            d,
            { client: client('client.ts'), rpc: { output: 'web/rpc.ts' } },
            { packageOf },
          ),
          NodeFileSystem.layer,
        ),
      ),
    )
    expect(error).toStrictEqual(
      new ClientError({
        message:
          'rpc imports the client from another package: set client.package to the name of the package client.ts is written into.',
      }),
    )
    expect(fs.existsSync(path.join(d, 'web', 'rpc.ts'))).toBe(false)
  })

  it.concurrent('imports the app of another package by client.import', async () => {
    const d = tmpDir('app_import')
    await Effect.runPromise(
      Effect.provide(
        await generate(
          d,
          { client: client('web/client.ts', { import: '@acme/api' }) },
          { packageOf },
        ),
        NodeFileSystem.layer,
      ),
    )
    await expect(read(d, 'web/client.ts')).resolves.toBe(`import { hc } from 'hono/client'
import type { api } from '@acme/api'

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType('/')
`)
  })

  it.concurrent('fails when the client imports the app of another package unnamed', async () => {
    const d = tmpDir('app_import_missing')
    const error = await Effect.runPromise(
      Effect.flip(
        Effect.provide(
          await generate(d, { client: client('web/client.ts') }, { packageOf }),
          NodeFileSystem.layer,
        ),
      ),
    )
    expect(error).toStrictEqual(
      new ClientError({
        message:
          'client imports the app from another package: set client.import to the name of the package src/index.ts is written into.',
      }),
    )
  })

  it.concurrent('writes nothing and returns ok when no client target is configured', async () => {
    const d = tmpDir('empty')
    await Effect.runPromise(Effect.provide(await generate(d, {}), NodeFileSystem.layer))
    expect(fs.existsSync(d)).toBe(false)
  })

  it.concurrent.each([
    [
      'a relative output that traverses outside',
      { client: client('client.ts'), rpc: { output: '../escape.ts' } },
      '../escape.ts',
    ],
    ['a typed client that traverses outside', { client: client('../client.ts') }, '../client.ts'],
    ['an output that is exactly the parent (..)', { docs: { output: '..', curl: false } }, '..'],
    [
      'an absolute output outside',
      {
        client: client('client.ts'),
        'tanstack-query': { output: path.join(os.tmpdir(), 'takibi-hono-escape-abs.ts') },
      },
      path.join(os.tmpdir(), 'takibi-hono-escape-abs.ts'),
    ],
  ] as const)('rejects %s the base dir', async (_, keys, output) => {
    const d = tmpDir('traversal')
    const error = await Effect.runPromise(
      Effect.flip(Effect.provide(await generate(d, keys), NodeFileSystem.layer)),
    )
    expect(error).toStrictEqual(escapes(output))
    expect(fs.existsSync(path.resolve(d, output))).toBe(output === '..')
  })

  it.concurrent('allows a normal name that merely begins with ".." (..foo)', async () => {
    const d = tmpDir('dot_dot_prefix')
    await Effect.runPromise(
      Effect.provide(
        await generate(d, { docs: { output: '..foo/api.md', curl: false } }),
        NodeFileSystem.layer,
      ),
    )
    expect(fs.existsSync(path.join(d, '..foo', 'api.md'))).toBe(true)
  })

  it.concurrent('rejects a type output that is not a .ts file', async () => {
    const d = tmpDir('type_not_ts')
    const error = await Effect.runPromise(
      Effect.flip(
        Effect.provide(await generate(d, { type: { output: 'types.txt' } }), NodeFileSystem.layer),
      ),
    )
    expect(error).toStrictEqual(
      new ClientError({ message: 'type output "types.txt" must end with ".ts".' }),
    )
  })

  it.concurrent('fails with ClientError when the delegated generator cannot write', async () => {
    const d = tmpDir('delegate_fail')
    fs.mkdirSync(d, { recursive: true })
    // A file blocks the directory the generator needs to create.
    fs.writeFileSync(path.join(d, 'blocker'), 'not a directory')
    const error = await Effect.runPromise(
      Effect.flip(
        Effect.provide(
          await generate(d, {
            client: client('client.ts'),
            'tanstack-query': { output: 'blocker/q.ts' },
          }),
          NodeFileSystem.layer,
        ),
      ),
    )
    expect(error._tag).toBe('ClientError')
  })

  it.concurrent('allows an absolute output that stays inside the base dir', async () => {
    const d = tmpDir('abs_inside')
    await Effect.runPromise(
      Effect.provide(
        await generate(d, { docs: { output: path.join(d, 'api.md'), curl: false } }),
        NodeFileSystem.layer,
      ),
    )
    expect(fs.existsSync(path.join(d, 'api.md'))).toBe(true)
  })
})
