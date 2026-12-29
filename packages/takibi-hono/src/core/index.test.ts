import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import { Effect } from 'effect'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'

import { OpenAPIError } from '../openapi/index.js'
import { hono } from './index.js'
import { LayoutError } from './layout.js'

const SLUGS = `openapi: 3.1.0
info: { title: Slugs, version: 1.0.0 }
paths:
  /{slug}:
    get:
      parameters:
        - { name: slug, in: path, required: true, schema: { type: string } }
      responses: { '200': { description: ok } }
  /pets:
    get:
      responses:
        '200':
          description: ok
          content:
            application/json:
              schema: { type: array, items: { $ref: '#/components/schemas/Pet' } }
    post:
      requestBody:
        content:
          application/json:
            schema: { $ref: '#/components/schemas/Pet' }
      responses: { '201': { $ref: '#/components/responses/Created' } }
    head:
      responses: { '200': { description: ok } }
components:
  schemas:
    Pet: { type: object, required: [name], properties: { name: { type: string } } }
  responses:
    Created: { description: created }
    NotFound: { description: Not found }
`

const SPEC = `openapi: 3.1.0
info: { title: Pets, version: 1.0.0 }
paths:
  /pets:
    get:
      summary: List pets
      parameters:
        - { name: limit, in: query, schema: { type: integer } }
      responses:
        '200':
          description: ok
          content:
            application/json:
              schema: { type: array, items: { $ref: '#/components/schemas/Pet' } }
        '404':
          $ref: '#/components/responses/NotFound'
    post:
      requestBody:
        content:
          application/json:
            schema: { $ref: '#/components/schemas/Pet' }
      responses:
        '201': { description: created }
  /users/{id}:
    get:
      parameters:
        - { name: id, in: path, required: true, schema: { type: string } }
      responses:
        '200': { description: ok }
webhooks:
  petAdded:
    post:
      requestBody:
        content:
          application/json:
            schema: { $ref: '#/components/schemas/Pet' }
      responses:
        '200': { description: ok }
components:
  schemas:
    Pet:
      type: object
      required: [name]
      properties:
        name: { type: string }
  responses:
    NotFound:
      description: not found
`

const cwd = process.cwd()

beforeEach(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'takibi-hono-core-'))
  await fsp.writeFile(path.join(dir, 'openapi.yaml'), SPEC)
  process.chdir(dir)
})

afterEach(async () => {
  const dir = process.cwd()
  process.chdir(cwd)
  await fsp.rm(dir, { recursive: true, force: true })
})

function read(file: string) {
  return fs.readFileSync(file, 'utf8')
}

function list(dir: string) {
  return fs
    .readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .sort()
}

/** A TypeSpec program with a GET of `route` and one of `/users`. */
function petsProgram(route: string) {
  return `import "@typespec/http";

using Http;

@service(#{ title: "Pets" })
namespace Pets;

@route("${route}")
@get
op list(): string[];

@route("/users")
@get
op users(): string[];
`
}

/** A document of `/health`, and of `/pets` as `Alias`, an entry of the components, has it. */
function aliasSpec(alias: string) {
  return `openapi: 3.1.1
info: { title: Store, version: 1.0.0 }
paths:
  /pets: { $ref: '#/components/pathItems/Alias' }
  /health:
    get: { responses: { '200': { description: ok } } }
components:
  pathItems:
    Pets:
      get: { responses: { '200': { description: ok } } }
    Alias: { ${alias} }
`
}

/** Gives the handler of `/realTimeEvents` a body, whatever file it is in. */
async function implement(file: string) {
  await fsp.writeFile(file, read(file).replace('(c) => {})', "(c) => c.text('live'))"))
}

/** Gives the handler of `route` in `file` a body, and puts `prologue` after the imports. */
async function fill(file: string, route: string, body: string, prologue = '') {
  const code = read(file)
  const at = code.indexOf(route)
  const filled = `${code.slice(0, at)}${code.slice(at).replace('(c) => {}', body)}`
  const end = filled.indexOf('\n\n')
  await fsp.writeFile(file, `${filled.slice(0, end)}\n${prologue}${filled.slice(end)}`)
}

/**
 * The handler files of a project generated before kebab case, each named by the first segment
 * of its paths lowercased (`realtimeevents.ts`, `user_profiles.ts`, `{org_id}.ts`): the name
 * of each file, and the route calls of its chain.
 */
async function writeLegacy(files: { readonly [name: string]: string }) {
  await fsp.mkdir('src/handlers', { recursive: true })
  await Promise.all(
    Object.entries(files).map(([name, calls]) => {
      const [first = '', ...rest] = name
        .replaceAll(/[^A-Za-z0-9]+/gu, ' ')
        .trim()
        .split(' ')
      const exported = `${first}${rest.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('')}`
      return fsp.writeFile(
        `src/handlers/${name}.ts`,
        `import { Hono } from 'hono'\n\nexport const ${exported}Handler = new Hono()${calls}\n`,
      )
    }),
  )
}

function indexSpec(routes: readonly string[]) {
  return `openapi: 3.1.0
info: { title: Index, version: 1.0.0 }
paths:
${routes.map((route) => `  ${route}:\n    get: { responses: { '200': { description: ok } } }`).join('\n')}
`
}

describe('hono', () => {
  it('hono-openapi mode: components, handlers, webhooks and the app', async () => {
    await Effect.runPromise(
      Effect.provide(
        hono({ input: 'openapi.yaml', schema: 'zod', openapi: true, basePath: '/api' }),
        NodeFileSystem.layer,
      ),
    )
    expect(list('src')).toStrictEqual([
      'components/index.ts',
      'handlers/index.ts',
      'handlers/pets.ts',
      'handlers/users.ts',
      'handlers/webhooks.ts',
      'index.ts',
    ])
    expect(read('src/components/index.ts')).toBe(`import * as z from 'zod'

export const PetSchema = z.object({ name: z.string() }).meta({ ref: 'Pet' })

export type Pet = z.infer<typeof PetSchema>

export const NotFoundResponse = { description: 'not found' }
`)
    expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute, resolver, validator } from 'hono-openapi'
import * as z from 'zod'
import { PetSchema, NotFoundResponse } from '../components'

export const petsHandler = new Hono()
  .get(
    '/pets',
    describeRoute({
      summary: 'List pets',
      responses: {
        '200': {
          description: 'ok',
          content: { 'application/json': { schema: resolver(z.array(PetSchema)) } },
        },
        '404': NotFoundResponse,
      },
    }),
    validator(
      'query',
      z.object({
        limit: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
      }),
    ),
    (c) => {},
  )
  .post(
    '/pets',
    describeRoute({ responses: { '201': { description: 'created' } } }),
    validator('json', PetSchema),
    (c) => {},
  )
`)
    expect(read('src/handlers/webhooks.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import { PetSchema } from '../components'

export const webhooksHandler = new Hono().post(
  '/petAdded',
  describeRoute({ responses: { '200': { description: 'ok' } } }),
  validator('json', PetSchema),
  (c) => {},
)
`)
    expect(read('src/handlers/index.ts'))
      .toBe(`// webhooks.ts holds the webhooks, and is not exported here.
export * from './pets'
export * from './users'
`)
    expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { petsHandler, usersHandler } from './handlers'

const app = new Hono().basePath('/api')

export const api = app.route('/', petsHandler).route('/', usersHandler)

export default app
`)
  })

  it('per-kind layout: split schemas and a responses file, plain validators', async () => {
    await Effect.runPromise(
      Effect.provide(
        hono({
          input: 'openapi.yaml',
          schema: 'valibot',
          components: {
            schemas: { output: 'src/schemas', split: true, exportTypes: true },
            responses: { output: 'src/responses.ts' },
          },
        }),
        NodeFileSystem.layer,
      ),
    )
    expect(list('src')).toStrictEqual([
      'handlers/index.ts',
      'handlers/pets.ts',
      'handlers/users.ts',
      'index.ts',
      'responses.ts',
      'schemas/index.ts',
      'schemas/pet.ts',
    ])
    expect(read('src/schemas/pet.ts')).toBe(`import * as v from 'valibot'

export const PetSchema = v.object({ name: v.string() })

export type Pet = v.InferOutput<typeof PetSchema>
`)
    expect(read('src/schemas/index.ts')).toBe(`export * from './pet'
`)
    expect(read('src/responses.ts'))
      .toBe(`export const NotFoundResponse = { description: 'not found' }
`)
    expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as v from 'valibot'
import { PetSchema } from '../schemas'

export const petsHandler = new Hono()
  .get(
    '/pets',
    sValidator(
      'query',
      v.object({
        limit: v.exactOptional(
          v.pipe(
            v.string(),
            v.regex(/^-?(?:0|[1-9]\\d*)$/),
            v.metadata({ type: 'integer' }),
            v.transform((input) => globalThis.Number(input)),
            v.number(),
            v.safeInteger(),
          ),
        ),
      }),
    ),
    (c) => {},
  )
  .post('/pets', sValidator('json', PetSchema), (c) => {})
`)
  })

  it('regeneration keeps hand-written code and deletes handlers no path maps to', async () => {
    const config = { input: 'openapi.yaml', schema: 'zod' } as const
    await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
    await fsp.writeFile(
      'src/handlers/pets.ts',
      read('src/handlers/pets.ts')
        .replace(
          "import { Hono } from 'hono'",
          "import { Hono } from 'hono'\nimport { cache } from 'hono/cache'",
        )
        .replace('export const petsHandler', 'const LIMIT = 10\n\nexport const petsHandler')
        .replace('(c) => {},', '(c) => c.json([], 200),'),
    )
    await fsp.writeFile(
      'src/index.ts',
      read('src/index.ts')
        .replace(
          'import { petsHandler',
          "import { logger } from 'hono/logger'\nimport { petsHandler",
        )
        .replace('export const api', 'app.use(logger())\n\nexport const api'),
    )
    await fsp.writeFile(
      'src/handlers/old.ts',
      "import { Hono } from 'hono'\n\nexport const oldHandler = new Hono().get('/old', (c) => c.text('old'))\n",
    )

    await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
    expect(list('src/handlers')).toStrictEqual(['index.ts', 'pets.ts', 'users.ts'])
    expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'
import { PetSchema } from '../components'
import { cache } from 'hono/cache'

const LIMIT = 10

export const petsHandler = new Hono()
  .get(
    '/pets',
    sValidator(
      'query',
      z.object({
        limit: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
      }),
    ),
    (c) => c.json([], 200),
  )
  .post('/pets', sValidator('json', PetSchema), (c) => {})
`)
    expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { petsHandler, usersHandler } from './handlers'
import { logger } from 'hono/logger'

const app = new Hono()

app.use(logger())

export const api = app.route('/', petsHandler).route('/', usersHandler)

export default app
`)
  })

  it.each(
    (['zod', 'valibot', 'typebox', 'arktype', 'effect'] as const).flatMap((schema) =>
      [false, true].map((openapi) => ({ schema, openapi })),
    ),
  )(
    'regeneration keeps the middleware of a handler file beside the validators ($schema, openapi: $openapi)',
    async (options) => {
      const config = { input: 'openapi.yaml', ...options } as const
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      const guarded = read('src/handlers/pets.ts')
        .replace(
          "from '../components'\n",
          "from '../components'\nimport { auth, limit, report, type Env } from '../middleware'\n",
        )
        .replace('new Hono()', 'new Hono<Env>()\n  .use(auth)')
        .replace('    (c) => {},\n  )', '    limit,\n    (c) => {},\n  )')
        .replace(/\n$/u, '\n  .onError(report)\n')
      await fsp.writeFile('src/handlers/pets.ts', guarded)
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/handlers/pets.ts')).toBe(guarded)
    },
  )

  describe('a Path Item behind a $ref (#235)', () => {
    const plain = "$ref: '#/components/pathItems/Pets'"
    const described = `${plain}, description: Shared`

    it.each([
      ['a description is written beside the $ref of the alias', plain, described],
      ['the description is taken away again', described, plain],
    ])('keeps its handlers, and serves them, when %s', async (_, before, after) => {
      const config = { input: 'openapi.yaml', schema: 'zod' } as const
      await fsp.writeFile('openapi.yaml', aliasSpec(before))
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fill('src/handlers/pets.ts', "'/pets'", "(c) => c.text('KEEP')")

      await fsp.writeFile('openapi.yaml', aliasSpec(after))
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'

export const petsHandler = new Hono().get('/pets', (c) => c.text('KEEP'))
`)
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { petsHandler, healthHandler } from './handlers'

const app = new Hono()

export const api = app.route('/', petsHandler).route('/', healthHandler)

export default app
`)
    })

    it('calls every operation of it from rpc, those beside the $ref included', async () => {
      await fsp.writeFile(
        'openapi.yaml',
        aliasSpec(`${described}, put: { responses: { '204': { description: updated } } }`),
      )
      await Effect.runPromise(
        Effect.provide(
          hono({
            input: 'openapi.yaml',
            schema: 'zod',
            client: { output: 'src/client.ts', baseUrl: '/' },
            rpc: { output: 'src/rpc.ts' },
          }),
          NodeFileSystem.layer,
        ),
      )
      expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'

export const petsHandler = new Hono().get('/pets', (c) => {}).put('/pets', (c) => {})
`)
      expect([...read('src/rpc.ts').matchAll(/client\.\w+\.\$\w+/gu)].map(String)).toStrictEqual([
        'client.pets.$get',
        'client.pets.$put',
        'client.health.$get',
      ])
    })

    it.each([
      [
        'leads back to itself',
        "$ref: '#/paths/~1pets', description: Shared",
        'Cyclic path item reference: #/components/pathItems/Alias -> #/paths/~1pets -> #/components/pathItems/Alias',
      ],
      [
        'names an Object of another kind',
        "$ref: '#/paths/~1health/get', description: Shared",
        'Not a Path Item Object: #/paths/~1health/get',
      ],
    ])('stops at one whose $ref %s, and keeps its handlers', async (_, alias, cause) => {
      const config = { input: 'openapi.yaml', schema: 'zod' } as const
      await fsp.writeFile('openapi.yaml', aliasSpec(plain))
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fill('src/handlers/pets.ts', "'/pets'", "(c) => c.text('KEEP')")
      const files = list('.')
      const written = files.map(read)

      await fsp.writeFile('openapi.yaml', aliasSpec(alias))
      const error = await Effect.runPromise(
        Effect.flip(Effect.provide(hono(config), NodeFileSystem.layer)),
      )
      expect(error).toStrictEqual(
        new OpenAPIError({
          message: `/pets: ${cause}. Point the $ref at the Path Item it stands for: read without it, the path would have no route, and its handlers would be removed.`,
        }),
      )
      expect(list('.')).toStrictEqual(files)
      expect(files.map(read)).toStrictEqual(written)
    })

    it('stops at such a webhook only where the webhooks are written', async () => {
      await fsp.writeFile(
        'openapi.yaml',
        `openapi: 3.1.1
info: { title: Store, version: 1.0.0 }
webhooks:
  newPet: { $ref: '#/info' }
`,
      )
      const config = { input: 'openapi.yaml', schema: 'zod' } as const
      const error = await Effect.runPromise(
        Effect.flip(Effect.provide(hono({ ...config, openapi: true }), NodeFileSystem.layer)),
      )
      expect(error).toStrictEqual(
        new OpenAPIError({
          message:
            '/newPet: Not a Path Item Object: #/info. Point the $ref at the Path Item it stands for: read without it, the path would have no route, and its handlers would be removed.',
        }),
      )
      expect(list('.')).toStrictEqual([])
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(list('.')).toStrictEqual(['src/index.ts'])
    })
  })

  it('keeps a handler file no path maps to while it holds a value of the user’s named …Handler', async () => {
    const config = { input: 'openapi.yaml', schema: 'zod' } as const
    await fsp.mkdir('src/handlers', { recursive: true })
    await fsp.writeFile('src/handlers/old.ts', 'export const oldHandler = 1\n')

    await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
    expect(list('src/handlers')).toStrictEqual(['index.ts', 'old.ts', 'pets.ts', 'users.ts'])
    expect(read('src/handlers/old.ts')).toBe('export const oldHandler = 1\n')
  })

  describe('handler file names', () => {
    const KEBAB_SPEC = `openapi: 3.1.0
info: { title: Events, version: 1.0.0 }
paths:
  /realTimeEvents:
    get:
      responses:
        '200': { description: ok }
  /user_profiles/{id}:
    get:
      parameters:
        - { name: id, in: path, required: true, schema: { type: string } }
      responses:
        '200': { description: ok }
`
    const kebab = { input: 'events.yaml', schema: 'zod' } as const
    const legacy = {
      realtimeevents: ".get('/realTimeEvents', (c) => {})",
      user_profiles: ".get('/user_profiles/:id', (c) => {})",
    }

    beforeEach(async () => {
      await fsp.writeFile('events.yaml', KEBAB_SPEC)
    })

    it('names a fresh handler file in kebab case and keeps camelCase exports', async () => {
      await Effect.runPromise(Effect.provide(hono(kebab), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'real-time-events.ts',
        'user-profiles.ts',
      ])
      expect(read('src/handlers/real-time-events.ts')).toBe(`import { Hono } from 'hono'

export const realTimeEventsHandler = new Hono().get('/realTimeEvents', (c) => {})
`)
      expect(read('src/handlers/index.ts')).toBe(
        "export * from './real-time-events'\nexport * from './user-profiles'\n",
      )
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { realTimeEventsHandler, userProfilesHandler } from './handlers'

const app = new Hono()

export const api = app.route('/', realTimeEventsHandler).route('/', userProfilesHandler)

export default app
`)
    })

    it('keeps an implementation when it runs again', async () => {
      await Effect.runPromise(Effect.provide(hono(kebab), NodeFileSystem.layer))
      await implement('src/handlers/real-time-events.ts')
      await Effect.runPromise(Effect.provide(hono(kebab), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'real-time-events.ts',
        'user-profiles.ts',
      ])
      expect(read('src/handlers/real-time-events.ts')).toBe(`import { Hono } from 'hono'

export const realTimeEventsHandler = new Hono().get('/realTimeEvents', (c) => c.text('live'))
`)
    })

    it('keeps the files of a project generated before kebab case', async () => {
      await writeLegacy(legacy)
      await implement('src/handlers/realtimeevents.ts')
      await Effect.runPromise(Effect.provide(hono(kebab), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'realtimeevents.ts',
        'user_profiles.ts',
      ])
      expect(read('src/handlers/realtimeevents.ts')).toBe(`import { Hono } from 'hono'

export const realtimeeventsHandler = new Hono().get('/realTimeEvents', (c) => c.text('live'))
`)

      await fsp.rename('src/handlers/realtimeevents.ts', 'src/handlers/real-time-events.ts')
      await fsp.rename('src/handlers/user_profiles.ts', 'src/handlers/user-profiles.ts')
      await Effect.runPromise(Effect.provide(hono(kebab), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'real-time-events.ts',
        'user-profiles.ts',
      ])
      expect(read('src/handlers/real-time-events.ts')).toBe(`import { Hono } from 'hono'

export const realTimeEventsHandler = new Hono().get('/realTimeEvents', (c) => c.text('live'))
`)
    })

    it('regenerates a file renamed by hand in place', async () => {
      await Effect.runPromise(Effect.provide(hono(kebab), NodeFileSystem.layer))
      await implement('src/handlers/real-time-events.ts')
      await fsp.rename('src/handlers/real-time-events.ts', 'src/handlers/realTimeEvents.ts')
      await Effect.runPromise(Effect.provide(hono(kebab), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'realTimeEvents.ts',
        'user-profiles.ts',
      ])
      expect(read('src/handlers/realTimeEvents.ts')).toBe(`import { Hono } from 'hono'

export const realTimeEventsHandler = new Hono().get('/realTimeEvents', (c) => c.text('live'))
`)
      expect(read('src/handlers/index.ts')).toBe(`export * from './realTimeEvents'
export * from './user-profiles'
`)
    })

    const MOVED_SPEC = `openapi: 3.1.0
info: { title: Moved, version: 1.0.0 }
paths:
  /user_profiles:
    get:
      responses:
        '200': { description: ok }
  /user-profiles:
    get:
      responses:
        '200': { description: ok }
  /userProfiles:
    post:
      responses:
        '200': { description: ok }
  /userprofiles:
    post:
      responses:
        '200': { description: ok }
  /{org_id}/items:
    get:
      parameters:
        - { name: org_id, in: path, required: true, schema: { type: string } }
      responses:
        '200': { description: ok }
`
    const movedKebab = { input: 'moved.yaml', schema: 'zod' } as const
    const movedLegacy = {
      user_profiles: ".get('/user_profiles', (c) => {})",
      'user-profiles': ".get('/user-profiles', (c) => {})",
      userprofiles: ".post('/userProfiles', (c) => {}).post('/userprofiles', (c) => {})",
      '{org_id}': ".get('/:org_id/items', (c) => {})",
    }

    it('carries handlers, with their imports and helpers, to the file their route moved to', async () => {
      await fsp.writeFile('moved.yaml', MOVED_SPEC)
      await writeLegacy(movedLegacy)
      await fill(
        'src/handlers/user_profiles.ts',
        "'/user_profiles'",
        '(c) => c.text(greet(A))',
        "import { greet } from '../greet'\n\nexport const A = 'a'\n",
      )
      await fill('src/handlers/user-profiles.ts', "'/user-profiles'", "(c) => c.text('b')")
      await fill(
        'src/handlers/userprofiles.ts',
        "'/userProfiles'",
        '(c) => c.text(C)',
        "\nconst C = 'c'\n",
      )
      await fill('src/handlers/{org_id}.ts', "'/:org_id/items'", "(c) => c.text('org')")

      await Effect.runPromise(Effect.provide(hono(movedKebab), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'user-profiles.ts',
        'userprofiles.ts',
        '{org_id}.ts',
      ])
      const kebabFile = read('src/handlers/user-profiles.ts')
      expect(kebabFile).toBe(`import { Hono } from 'hono'
import { greet } from '../greet'

const C = 'c'

const A = 'a'

export const userProfilesHandler = new Hono()
  .get('/user_profiles', (c) => c.text(greet(A)))
  .get('/user-profiles', (c) => c.text('b'))
  .post('/userProfiles', (c) => c.text(C))
`)
      expect(read('src/handlers/userprofiles.ts')).toBe(`import { Hono } from 'hono'

const C = 'c'

export const userprofilesHandler = new Hono().post('/userprofiles', (c) => {})
`)
      expect(read('src/handlers/{org_id}.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const orgIdHandler = new Hono().get(
  '/:org_id/items',
  sValidator('param', z.object({ org_id: z.string() })),
  (c) => c.text('org'),
)
`)

      await Effect.runPromise(Effect.provide(hono(movedKebab), NodeFileSystem.layer))
      expect(read('src/handlers/user-profiles.ts')).toBe(kebabFile)
    })

    it('carries the middleware in front of a route to the file it moved to, whose own stays', async () => {
      await fsp.writeFile('moved.yaml', MOVED_SPEC)
      await writeLegacy(movedLegacy)
      await fsp.writeFile(
        'src/handlers/user_profiles.ts',
        `import { Hono } from 'hono'
import { auth, type Env } from '../auth'

const limit = createLimit(10)

export const userProfilesHandler = new Hono<Env>()
  .use(auth)
  .get('/user_profiles', limit, (c) => c.text('a'))
`,
      )
      await fsp.writeFile(
        'src/handlers/user-profiles.ts',
        `import { Hono } from 'hono'
import { report } from '../report'

export const userProfilesHandler = new Hono()
  .get('/user-profiles', (c) => c.text('b'))
  .onError(report)
`,
      )
      await Effect.runPromise(Effect.provide(hono(movedKebab), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'user-profiles.ts',
        'userprofiles.ts',
        '{org_id}.ts',
      ])
      const kebabFile = read('src/handlers/user-profiles.ts')
      expect(kebabFile).toBe(`import { Hono } from 'hono'
import { auth, type Env } from '../auth'
import { report } from '../report'

const limit = createLimit(10)

export const userProfilesHandler = new Hono<Env>()
  .use(auth)
  .get('/user_profiles', limit, (c) => c.text('a'))
  .get('/user-profiles', (c) => c.text('b'))
  .post('/userProfiles', (c) => {})
  .onError(report)
`)
      await Effect.runPromise(Effect.provide(hono(movedKebab), NodeFileSystem.layer))
      expect(read('src/handlers/user-profiles.ts')).toBe(kebabFile)
    })

    it('keeps the file of a group whose name differs from it in what is no letter or digit', async () => {
      await fsp.writeFile(
        'named.yaml',
        `openapi: 3.1.0
info: { title: Named, version: 1.0.0 }
paths:
  /v1.0/items:
    get: { responses: { '200': { description: ok } } }
  /.well-known/config:
    get: { responses: { '200': { description: ok } } }
  /{org_id}/items:
    get:
      parameters:
        - { name: org_id, in: path, required: true, schema: { type: string } }
      responses: { '200': { description: ok } }
`,
      )
      await writeLegacy({
        'v1.0': ".get('/v1.0/items', (c) => {})",
        '.well-known': ".get('/.well-known/config', (c) => {})",
        '{org_id}': ".get('/:org_id/items', (c) => {})",
      })
      await fill('src/handlers/v1.0.ts', "'/v1.0/items'", "(c) => c.text('v1')")

      await Effect.runPromise(
        Effect.provide(hono({ input: 'named.yaml', schema: 'zod' }), NodeFileSystem.layer),
      )
      expect(list('src/handlers')).toStrictEqual([
        '.well-known.ts',
        'index.ts',
        'v1.0.ts',
        '{org_id}.ts',
      ])
      expect(read('src/handlers/index.ts')).toBe(
        "export * from './v1.0'\nexport * from './.well-known'\nexport * from './{org_id}'\n",
      )
      expect(read('src/handlers/v1.0.ts')).toBe(`import { Hono } from 'hono'

export const v10Handler = new Hono().get('/v1.0/items', (c) => c.text('v1'))
`)
    })

    it('keeps a file no group takes while something of it is not carried', async () => {
      await fsp.writeFile('moved.yaml', MOVED_SPEC)
      await writeLegacy(movedLegacy)
      await fill(
        'src/handlers/user_profiles.ts',
        "'/user_profiles'",
        "(c) => c.text('a')",
        'const LIMIT = 10\n',
      )
      await fill(
        'src/handlers/user-profiles.ts',
        "'/user-profiles'",
        '(c) => c.text(String(LIMIT))',
        'const LIMIT = 50\n',
      )
      await Effect.runPromise(Effect.provide(hono(movedKebab), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'user-profiles.ts',
        'user_profiles.ts',
        'userprofiles.ts',
        '{org_id}.ts',
      ])
      const kebabFile = read('src/handlers/user-profiles.ts')
      expect(kebabFile).toBe(`import { Hono } from 'hono'

const LIMIT = 50

export const userProfilesHandler = new Hono()
  .get('/user_profiles', (c) => c.text('a'))
  .get('/user-profiles', (c) => c.text(String(LIMIT)))
  .post('/userProfiles', (c) => {})
`)
    })

    it('keeps the file a handler moves from while the file it moves to does not parse', async () => {
      await fsp.writeFile('moved.yaml', MOVED_SPEC)
      await writeLegacy(movedLegacy)
      await fill('src/handlers/user_profiles.ts', "'/user_profiles'", "(c) => c.text('a')")
      await fsp.writeFile(
        'src/handlers/user-profiles.ts',
        `${read('src/handlers/user-profiles.ts')}\nconst broken = (\n`,
      )
      await Effect.runPromise(Effect.flip(Effect.provide(hono(movedKebab), NodeFileSystem.layer)))
      expect(read('src/handlers/user_profiles.ts')).toBe(`import { Hono } from 'hono'


export const userProfilesHandler = new Hono().get('/user_profiles', (c) => c.text('a'))
`)
      expect(read('src/handlers/user-profiles.ts')).toBe(`import { Hono } from 'hono'

export const userProfilesHandler = new Hono().get('/user-profiles', (c) => {})

const broken = (
`)
    })

    it('does not give the root a file named root', async () => {
      await fsp.writeFile(
        'root.yaml',
        `openapi: 3.1.0
info: { title: Root, version: 1.0.0 }
paths:
  /:
    get:
      responses:
        '200': { description: ok }
`,
      )
      await fsp.mkdir('src/handlers', { recursive: true })
      await fsp.writeFile('src/handlers/root.ts', 'export const __rootHandler = 1\n')
      await Effect.runPromise(
        Effect.provide(hono({ input: 'root.yaml', schema: 'zod' }), NodeFileSystem.layer),
      )
      expect(list('src/handlers')).toStrictEqual(['__root.ts', 'index.ts'])
    })

    it('registers a group that starts at a path parameter after the static ones', async () => {
      await fsp.writeFile(
        'slug.yaml',
        `openapi: 3.1.0
info: { title: Slug, version: 1.0.0 }
paths:
  /users:
    get: { responses: { '200': { description: ok } } }
  /{slug}:
    get:
      parameters:
        - { name: slug, in: path, required: true, schema: { type: string } }
      responses: { '200': { description: ok } }
  /{org_id}/items:
    get:
      parameters:
        - { name: org_id, in: path, required: true, schema: { type: string } }
      responses: { '200': { description: ok } }
`,
      )
      const slug = { input: 'slug.yaml', schema: 'zod' } as const
      await writeLegacy({
        users: ".get('/users', (c) => {})",
        '{slug}': ".get('/:slug', (c) => {})",
        '{org_id}': ".get('/:org_id/items', (c) => {})",
      })
      await fill('src/handlers/{org_id}.ts', "'/:org_id/items'", "(c) => c.text('org')")
      await Effect.runPromise(Effect.provide(hono(slug), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'users.ts',
        '{org_id}.ts',
        '{slug}.ts',
      ])
      expect(read('src/handlers/{org_id}.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const orgIdHandler = new Hono().get(
  '/:org_id/items',
  sValidator('param', z.object({ org_id: z.string() })),
  (c) => c.text('org'),
)
`)
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { usersHandler, slugHandler, orgIdHandler } from './handlers'

const app = new Hono()

export const api = app.route('/', usersHandler).route('/', slugHandler).route('/', orgIdHandler)

export default app
`)
    })

    it('keeps a parameter route out of the file of a static route of its name', async () => {
      await fsp.writeFile(
        'tenant.yaml',
        `openapi: 3.1.0
info: { title: Tenant, version: 1.0.0 }
paths:
  /{tenant}/items:
    get:
      parameters:
        - { name: tenant, in: path, required: true, schema: { type: string } }
      responses: { '200': { description: ok } }
  /tenant:
    get: { responses: { '200': { description: ok } } }
  /{org}:
    get:
      parameters:
        - { name: org, in: path, required: true, schema: { type: string } }
      responses: { '200': { description: ok } }
  /zebra:
    get: { responses: { '200': { description: ok } } }
`,
      )
      await Effect.runPromise(
        Effect.provide(hono({ input: 'tenant.yaml', schema: 'zod' }), NodeFileSystem.layer),
      )
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'org.ts',
        'tenant.ts',
        'zebra.ts',
        '{tenant}.ts',
      ])
      expect(read('src/handlers/tenant.ts')).toBe(`import { Hono } from 'hono'

export const tenantHandler = new Hono().get('/tenant', (c) => {})
`)
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { tenantHandler, zebraHandler, tenantHandler2, orgHandler } from './handlers'

const app = new Hono()

export const api = app
  .route('/', tenantHandler)
  .route('/', zebraHandler)
  .route('/', tenantHandler2)
  .route('/', orgHandler)

export default app
`)
    })

    it('keeps a group named as the barrel out of index.ts', async () => {
      await fsp.writeFile(
        'index.yaml',
        `openapi: 3.1.0
info: { title: Index, version: 1.0.0 }
paths:
  /pets:
    get: { responses: { '200': { description: ok } } }
  /{index}/docs:
    get:
      parameters:
        - { name: index, in: path, required: true, schema: { type: string } }
      responses: { '200': { description: ok } }
`,
      )
      const index = { input: 'index.yaml', schema: 'zod' } as const
      await Effect.runPromise(Effect.provide(hono(index), NodeFileSystem.layer))
      await fill('src/handlers/__index.ts', "'/:index/docs'", "(c) => c.text('docs')")

      await Effect.runPromise(Effect.provide(hono(index), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual(['__index.ts', 'index.ts', 'pets.ts'])
      expect(read('src/handlers/__index.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const indexHandler = new Hono().get(
  '/:index/docs',
  sValidator('param', z.object({ index: z.string() })),
  (c) => c.text('docs'),
)
`)
      expect(read('src/handlers/index.ts')).toBe(
        "export * from './pets'\nexport * from './__index'\n",
      )
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { petsHandler, indexHandler } from './handlers'

const app = new Hono()

export const api = app.route('/', petsHandler).route('/', indexHandler)

export default app
`)

      await Effect.runPromise(Effect.provide(hono(index), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual(['__index.ts', 'index.ts', 'pets.ts'])
      expect(read('src/handlers/__index.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const indexHandler = new Hono().get(
  '/:index/docs',
  sValidator('param', z.object({ index: z.string() })),
  (c) => c.text('docs'),
)
`)
    })

    it('leaves the file of a reserved name to its group when a group of a like name is added', async () => {
      const index = { input: 'index.yaml', schema: 'zod' } as const
      await fsp.writeFile('index.yaml', indexSpec(['/index']))
      await Effect.runPromise(Effect.provide(hono(index), NodeFileSystem.layer))
      await fill('src/handlers/__index.ts', "'/index'", "(c) => c.text('index')")
      await fsp.writeFile('index.yaml', indexSpec(['/inDex', '/index']))
      await Effect.runPromise(Effect.provide(hono(index), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual(['__index.ts', 'in-dex.ts', 'index.ts'])
      expect(read('src/handlers/__index.ts')).toBe(`import { Hono } from 'hono'

export const indexHandler = new Hono().get('/index', (c) => c.text('index'))
`)
      expect(read('src/handlers/in-dex.ts')).toBe(`import { Hono } from 'hono'

export const inDexHandler = new Hono().get('/inDex', (c) => {})
`)
    })

    it('keeps a group named as the webhooks file out of webhooks.ts', async () => {
      await fsp.writeFile(
        'hooks.yaml',
        `openapi: 3.1.0
info: { title: Hooks, version: 1.0.0 }
paths:
  /webhooks:
    get: { responses: { '200': { description: ok } } }
  /index:
    get: { responses: { '200': { description: ok } } }
  /inDex:
    get: { responses: { '200': { description: ok } } }
webhooks:
  newUser:
    post: { responses: { '200': { description: ok } } }
`,
      )
      await Effect.runPromise(
        Effect.provide(
          hono({ input: 'hooks.yaml', schema: 'zod', openapi: true }),
          NodeFileSystem.layer,
        ),
      )
      expect(list('src/handlers')).toStrictEqual([
        '__index.ts',
        '__webhooks.ts',
        'in-dex.ts',
        'index.ts',
        'webhooks.ts',
      ])
      expect(read('src/handlers/webhooks.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

export const webhooksHandler = new Hono().post(
  '/newUser',
  describeRoute({ responses: { '200': { description: 'ok' } } }),
  (c) => {},
)
`)
      expect(read('src/handlers/__webhooks.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

export const webhooksHandler = new Hono().get(
  '/webhooks',
  describeRoute({ responses: { '200': { description: 'ok' } } }),
  (c) => {},
)
`)
      expect(read('src/handlers/__index.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

export const indexHandler = new Hono().get(
  '/index',
  describeRoute({ responses: { '200': { description: 'ok' } } }),
  (c) => {},
)
`)
      expect(read('src/handlers/in-dex.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

export const inDexHandler = new Hono().get(
  '/inDex',
  describeRoute({ responses: { '200': { description: 'ok' } } }),
  (c) => {},
)
`)
    })

    describe('webhooks.ts across a webhook named webhooks and the path /webhooks (#252)', () => {
      const items = `  /items:
    post: { responses: { '204': { description: Done } } }`
      const get = `get: { responses: { '204': { description: Done } } }`

      it('gives the path a stub of its own, not the handler of the webhook it replaces', async () => {
        await runItems(`paths:\n${items}\nwebhooks:\n  webhooks:\n    ${get}`)
        await fill('src/handlers/webhooks.ts', "'/webhooks'", "(c) => c.text('webhook-only')")
        await runItems(`paths:\n${items}\n  /webhooks:\n    ${get}`)
        expect(list('src/handlers')).toStrictEqual(['__webhooks.ts', 'index.ts', 'items.ts'])
        expect(read('src/handlers/__webhooks.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

export const webhooksHandler = new Hono().get(
  '/webhooks',
  describeRoute({ responses: { '204': { description: 'Done' } } }),
  (c) => {},
)
`)
        expect(read('src/handlers/index.ts')).toBe(`export * from './items'
export * from './__webhooks'
`)
      })

      it('stops where the file of the path would take the webhook, and writes nothing', async () => {
        await runItems(`paths:\n${items}\n  /webhooks:\n    ${get}`)
        await fill('src/handlers/webhooks.ts', "'/webhooks'", "(c) => c.text('api')")
        const before = read('src/handlers/webhooks.ts')
        const files = list('src')
        const error = await Effect.runPromise(
          Effect.flip(
            await generateItems(
              `paths:\n${items}\n  /webhooks:\n    ${get}\nwebhooks:\n  webhooks:\n    ${get}\ncomponents:\n  schemas:\n    Extra: { type: string }`,
            ),
          ),
        )
        expect(error).toStrictEqual(
          new LayoutError({
            message: `${path.join('src', 'handlers', 'webhooks.ts')} holds the handlers of the path group webhooks, and the document now has webhooks, whose handlers are written to that file. Rename it to __webhooks.ts, where the handlers of the group are written beside the webhooks, and run again. If it holds the webhooks, ${path.join('src', 'handlers', 'index.ts')} is not the barrel takibi-hono writes (an older version, or written by hand): remove it and run again.`,
          }),
        )
        expect(read('src/handlers/webhooks.ts')).toBe(before)
        expect(list('src')).toStrictEqual(files)
      })

      it('reads the webhooks of a document without paths as theirs after the groups are gone', async () => {
        await runItems(`paths:\n  /webhooks:\n    ${get}`)
        await runItems(`webhooks:\n  newUser:\n    ${get}`)
        await runItems(`webhooks:\n  webhooks:\n    ${get}`)
        await fill('src/handlers/webhooks.ts', "'/webhooks'", "(c) => c.text('webhook')")
        await runItems(`webhooks:\n  webhooks:\n    ${get}`)
        expect(list('src/handlers')).toStrictEqual(['index.ts', 'webhooks.ts'])
        expect(read('src/handlers/webhooks.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

export const webhooksHandler = new Hono().get(
  '/webhooks',
  describeRoute({ responses: { '204': { description: 'Done' } } }),
  (c) => c.text('webhook'),
)
`)
      })

      it('gives the path a stub of its own after a run with webhooks and no paths', async () => {
        await runItems(`webhooks:\n  webhooks:\n    ${get}`)
        await fill('src/handlers/webhooks.ts', "'/webhooks'", "(c) => c.text('webhook-only')")
        await runItems(`paths:\n  /webhooks:\n    ${get}`)
        expect(list('src/handlers')).toStrictEqual(['__webhooks.ts', 'index.ts'])
        expect(read('src/handlers/__webhooks.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

export const webhooksHandler = new Hono().get(
  '/webhooks',
  describeRoute({ responses: { '204': { description: 'Done' } } }),
  (c) => {},
)
`)
      })

      it('gives webhooks.ts to a webhook on no route of the group that left it', async () => {
        await runItems(`paths:\n${items}\n  /webhooks:\n    ${get}`)
        await fill('src/handlers/webhooks.ts', "'/webhooks'", "(c) => c.text('api')")
        await runItems(`paths:\n${items}\nwebhooks:\n  Webhooks:\n    ${get}`)
        expect(read('src/handlers/webhooks.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

export const webhooksHandler = new Hono().get(
  '/Webhooks',
  describeRoute({ responses: { '204': { description: 'Done' } } }),
  (c) => {},
)
`)
      })

      it('gives webhooks.ts back to the group that left it with a helper of the user', async () => {
        await runItems(`paths:\n${items}\n  /webhooks:\n    ${get}`)
        await fill(
          'src/handlers/webhooks.ts',
          "'/webhooks'",
          '(c) => c.text(greet())',
          "const greet = () => 'api'\n",
        )
        await runItems(`paths:\n${items}`)
        expect(list('src/handlers')).toStrictEqual(['index.ts', 'items.ts', 'webhooks.ts'])
        await runItems(`paths:\n${items}\n  /webhooks:\n    ${get}`)
        expect(list('src/handlers')).toStrictEqual(['index.ts', 'items.ts', 'webhooks.ts'])
        expect(read('src/handlers/webhooks.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

const greet = () => 'api'

export const webhooksHandler = new Hono().get(
  '/webhooks',
  describeRoute({ responses: { '204': { description: 'Done' } } }),
  (c) => c.text(greet()),
)
`)
      })

      it('gives webhooks.ts to the webhooks when a group of another spelling keeps its file', async () => {
        await runItems(`paths:\n  /web-hooks:\n    ${get}\n  /webhooks:\n    ${get}`)
        await runItems(`paths:\n  /web-hooks:\n    ${get}\nwebhooks:\n  newUser:\n    ${get}`)
        expect(list('src/handlers')).toStrictEqual(['index.ts', 'web-hooks.ts', 'webhooks.ts'])
      })

      it('stops where a webhook would take the handler a file of split handlers declares', async () => {
        const config = {
          input: 'openapi.yaml',
          schema: 'zod',
          openapi: true,
          defineHandler: { split: 'handlers' },
        } as const
        await writeItems(`paths:\n${items}\n  /webhooks:\n    ${get}`)
        await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
        await writeItems(`paths:\n${items}\nwebhooks:\n  webhooks:\n    ${get}`)
        const error = await Effect.runPromise(
          Effect.flip(Effect.provide(hono(config), NodeFileSystem.layer)),
        )
        expect(error).toStrictEqual(
          new LayoutError({
            message: `${path.join('src', 'handlers', 'webhooks.ts')} holds the handlers of the path group webhooks, and the document now has webhooks, whose handlers are written to that file. Rename it to __webhooks.ts, where the handlers of the group are written beside the webhooks, and run again. If it holds the webhooks, ${path.join('src', 'handlers', 'index.ts')} is not the barrel takibi-hono writes (an older version, or written by hand): remove it and run again.`,
          }),
        )
      })

      it('keeps the handlers of the path in webhooks.ts when there is no barrel to tell', async () => {
        await runItems(`paths:\n${items}\n  /webhooks:\n    ${get}`)
        await fill('src/handlers/webhooks.ts', "'/webhooks'", "(c) => c.text('api')")
        await fsp.unlink('src/handlers/index.ts')
        await runItems(`paths:\n${items}\n  /webhooks:\n    ${get}`)
        expect(list('src/handlers')).toStrictEqual(['index.ts', 'items.ts', 'webhooks.ts'])
        expect(read('src/handlers/webhooks.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

export const webhooksHandler = new Hono().get(
  '/webhooks',
  describeRoute({ responses: { '204': { description: 'Done' } } }),
  (c) => c.text('api'),
)
`)
      })
    })

    it('exports each group of a split app under its camelCase name', async () => {
      await Effect.runPromise(
        Effect.provide(
          hono({
            ...kebab,
            split: true,
            client: { output: 'src/client.ts', baseUrl: '/' },
            rpc: { output: 'src/rpc.ts' },
          }),
          NodeFileSystem.layer,
        ),
      )
      expect(read('src/client.ts')).toBe(`import { hc } from 'hono/client'
import type { realTimeEvents, userProfiles } from '.'

type RealTimeEventsClient = ReturnType<typeof hc<typeof realTimeEvents>>

const hcRealTimeEventsWithType = (...args: Parameters<typeof hc>): RealTimeEventsClient =>
  hc<typeof realTimeEvents>(...args)

export const realTimeEventsClient = hcRealTimeEventsWithType('/')

type UserProfilesClient = ReturnType<typeof hc<typeof userProfiles>>

const hcUserProfilesWithType = (...args: Parameters<typeof hc>): UserProfilesClient =>
  hc<typeof userProfiles>(...args)

export const userProfilesClient = hcUserProfilesWithType('/')
`)
      expect(read('src/rpc.ts'))
        .toBe(`import type { InferRequestType, ClientRequestOptions } from 'hono/client'
import { realTimeEventsClient, userProfilesClient } from './client'

export async function getRealTimeEvents(options?: ClientRequestOptions) {
  return await realTimeEventsClient.realTimeEvents.$get(undefined, options)
}

export async function getUserProfilesId(
  args: InferRequestType<(typeof userProfilesClient.user_profiles)[':id']['$get']>,
  options?: ClientRequestOptions,
) {
  return await userProfilesClient.user_profiles[':id'].$get(args, options)
}
`)
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { realTimeEventsHandler, userProfilesHandler } from './handlers'

const app = new Hono()

export const realTimeEvents = app.route('/', realTimeEventsHandler)

export const userProfiles = app.route('/', userProfilesHandler)

export default app
`)
    })
  })

  describe('a document with nothing under paths to route', () => {
    const EMPTY = "openapi: 3.0.0\ninfo: { title: Empty, version: '1' }\npaths: {}\n"
    const WEBHOOKS = `openapi: 3.1.0
info: { title: Webhooks only, version: 1.0.0 }
webhooks:
  ping:
    post:
      responses:
        '200': { description: ok }
`
    const EMPTY_APP = `import { Hono } from 'hono'

const app = new Hono()

export const api = app

export default app
`

    it.each([
      ['no operation', EMPTY],
      ['webhooks and no paths', WEBHOOKS],
    ])('writes an app that imports no handlers module (%s)', async (_, spec) => {
      await fsp.writeFile('doc.yaml', spec)
      await Effect.runPromise(
        Effect.provide(hono({ input: 'doc.yaml', schema: 'zod' }), NodeFileSystem.layer),
      )
      expect(list('src')).toStrictEqual(['index.ts'])
      expect(read('src/index.ts')).toBe(EMPTY_APP)
    })

    it('writes the webhooks of a document without paths, with hono-openapi', async () => {
      await fsp.writeFile('doc.yaml', WEBHOOKS)
      await Effect.runPromise(
        Effect.provide(
          hono({ input: 'doc.yaml', schema: 'zod', openapi: true }),
          NodeFileSystem.layer,
        ),
      )
      expect(list('src')).toStrictEqual(['handlers/index.ts', 'handlers/webhooks.ts', 'index.ts'])
      expect(read('src/handlers/index.ts')).toBe(
        '// webhooks.ts holds the webhooks, and is not exported here.\nexport {}\n',
      )
      expect(read('src/index.ts')).toBe(EMPTY_APP)
      expect(read('src/handlers/webhooks.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'

export const webhooksHandler = new Hono().post(
  '/ping',
  describeRoute({ responses: { '200': { description: 'ok' } } }),
  (c) => {},
)
`)
    })

    it('writes the one client of api for a split app with no group', async () => {
      await fsp.writeFile('doc.yaml', EMPTY)
      await Effect.runPromise(
        Effect.provide(
          hono({
            input: 'doc.yaml',
            schema: 'zod',
            split: true,
            client: { output: 'src/client.ts', baseUrl: '/' },
          }),
          NodeFileSystem.layer,
        ),
      )
      expect(read('src/index.ts')).toBe(EMPTY_APP)
      expect(read('src/client.ts')).toBe(`import { hc } from 'hono/client'
import type { api } from '.'

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType('/')
`)
    })

    it.each([
      ['handlers inline', {}],
      ['handler files', { split: true }],
    ] as const)('writes the app of defineHandler with no route (%s)', async (_, defineHandler) => {
      await fsp.writeFile('doc.yaml', EMPTY)
      await Effect.runPromise(
        Effect.provide(
          hono({ input: 'doc.yaml', schema: 'zod', defineHandler, split: true }),
          NodeFileSystem.layer,
        ),
      )
      expect(list('src')).toStrictEqual(['index.ts'])
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'

export const app = new Hono()

export const api = app

export default app
`)
    })

    it('reads the paths beside the extensions of paths', async () => {
      await fsp.writeFile(
        'doc.yaml',
        `openapi: 3.0.0
info: { title: Thing API, version: 0.0.0 }
paths:
  x-an-extension-null: null
  x-codegen-contextRoot: /apis/registry/v2
  /thing:
    get:
      responses:
        default: { description: ok }
`,
      )
      await Effect.runPromise(
        Effect.provide(
          hono({
            input: 'doc.yaml',
            schema: 'zod',
            client: { output: 'src/client.ts', baseUrl: '/' },
            rpc: { output: 'src/rpc.ts' },
          }),
          NodeFileSystem.layer,
        ),
      )
      expect(list('src')).toStrictEqual([
        'client.ts',
        'handlers/index.ts',
        'handlers/thing.ts',
        'index.ts',
        'rpc.ts',
      ])
      expect(read('src/handlers/thing.ts')).toBe(`import { Hono } from 'hono'

export const thingHandler = new Hono().get('/thing', (c) => {})
`)
    })
  })

  describe('two components whose keys read as one identifier', () => {
    it('declares each under a name of its own, and refers to a response by its key', async () => {
      await fsp.writeFile(
        'same.yaml',
        `openapi: 3.0.0
info: { title: Same, version: '1' }
paths:
  /a/{id}:
    get:
      parameters:
        - $ref: '#/components/parameters/Id'
      responses:
        '404': { $ref: '#/components/responses/notFound' }
        '410': { $ref: '#/components/responses/NotFound' }
components:
  parameters:
    id: { name: id, in: path, required: true, schema: { type: string, format: uuid } }
    Id: { name: id, in: path, required: true, schema: { type: string } }
  responses:
    notFound: { description: not found }
    NotFound: { description: gone }
`,
      )
      await Effect.runPromise(
        Effect.provide(
          hono({ input: 'same.yaml', schema: 'zod', openapi: true }),
          NodeFileSystem.layer,
        ),
      )
      expect(read('src/components/index.ts')).toBe(`import { resolver } from 'hono-openapi'
import * as z from 'zod'

export const IdParamsSchema = resolver(z.uuid())

export const Id2ParamsSchema = resolver(z.string())

export const NotFoundResponse = { description: 'not found' }

export const NotFound2Response = { description: 'gone' }
`)
      expect(read('src/handlers/a.ts')).toBe(`import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import * as z from 'zod'
import { NotFoundResponse, NotFound2Response } from '../components'

export const aHandler = new Hono().get(
  '/a/:id',
  describeRoute({ responses: { '404': NotFoundResponse, '410': NotFound2Response } }),
  validator('param', z.object({ id: z.string() })),
  (c) => {},
)
`)
    })
  })

  describe('a path with a quote', () => {
    const QUOTED = `openapi: 3.0.0
info: { title: Quoted, version: '1' }
paths:
  /Packages(Id='{id}'):
    get:
      operationId: getPackage
      parameters:
        - { name: id, in: path, required: true, schema: { type: string } }
      responses:
        '200': { description: OK }
`

    it('writes the route with its quote, and keeps its handler on the next run', async () => {
      await fsp.writeFile('quoted.yaml', QUOTED)
      const config = { input: 'quoted.yaml', schema: 'zod' } as const
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      const file = 'src/handlers/packages-id-id.ts'
      expect(read(file)).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const packagesIdIdHandler = new Hono().get(
  "/Packages(Id=':id')",
  sValidator('param', z.object({ id: z.string() })),
  (c) => {},
)
`)
      await fsp.writeFile(file, read(file).replace('(c) => {}', "(c) => c.text('kept')"))
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read(file)).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const packagesIdIdHandler = new Hono().get(
  "/Packages(Id=':id')",
  sValidator('param', z.object({ id: z.string() })),
  (c) => c.text('kept'),
)
`)
    })

    it('registers the route by the handler declared for it, with the handlers of defineHandler inline', async () => {
      await fsp.writeFile('quoted.yaml', QUOTED)
      await Effect.runPromise(
        Effect.provide(
          hono({ input: 'quoted.yaml', schema: 'zod', defineHandler: {} }),
          NodeFileSystem.layer,
        ),
      )
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const app = new Hono()

const getPackagesIdIdHandler = defineHandler({ param: z.object({ id: z.string() }) })(async (
  c,
  { param },
) => {})

export const api = app.get("/Packages(Id=':id')", getPackagesIdIdHandler)

export default app
`)
    })
  })

  describe('a handler file with thousands of routes', () => {
    // One call per route in one chain: reading the file back for its imports and for the
    // merge walks a tree as deep as the chain.
    it('is generated, and merged on the next run', async () => {
      const paths = Object.fromEntries(
        Array.from({ length: 2500 }, (_, i) => [
          `/api/r${i}`,
          { get: { operationId: `get${i}`, responses: { '200': { description: 'OK' } } } },
        ]),
      )
      await fsp.writeFile(
        'many.json',
        JSON.stringify({ openapi: '3.0.0', info: { title: 'Many', version: '1' }, paths }),
      )
      const config = { input: 'many.json', schema: 'zod' } as const
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      const file = 'src/handlers/api.ts'
      await fsp.writeFile(file, read(file).replace('(c) => {}', "(c) => c.text('kept')"))
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      const lines = read(file).split('\n')
      expect(lines.slice(0, 4)).toStrictEqual([
        "import { Hono } from 'hono'",
        '',
        'export const apiHandler = new Hono()',
        "  .get('/api/r0', (c) => c.text('kept'))",
      ])
      expect(lines).toHaveLength(2504)
    })
  })

  describe('a HEAD operation', () => {
    it('writes no route for it: Hono answers HEAD with the GET route of the path', async () => {
      await fsp.writeFile(
        'head.yaml',
        `openapi: 3.1.0
info: { title: Head, version: 1.0.0 }
paths:
  /pets:
    get: { responses: { '200': { description: ok } } }
    head: { responses: { '200': { description: ok } } }
  /ping:
    head: { responses: { '200': { description: ok } } }
`,
      )
      await Effect.runPromise(
        Effect.provide(
          hono({
            input: 'head.yaml',
            schema: 'zod',
            client: { output: 'src/client.ts', baseUrl: '/' },
            rpc: { output: 'src/rpc.ts' },
          }),
          NodeFileSystem.layer,
        ),
      )
      expect(list('src/handlers')).toStrictEqual(['index.ts', 'pets.ts'])
      expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'

export const petsHandler = new Hono().get('/pets', (c) => {})
`)
      expect(read('src/rpc.ts')).toBe(`import type { ClientRequestOptions } from 'hono/client'
import { client } from './client'

export async function getPets(options?: ClientRequestOptions) {
  return await client.pets.$get(undefined, options)
}
`)
    })
  })

  describe("a '#' pathAlias", () => {
    const config = {
      input: 'openapi.yaml',
      schema: 'zod',
      pathAlias: '#/',
      components: { schemas: { output: 'src/components/schemas', split: true } },
      client: { output: 'src/lib/client.ts', baseUrl: '/' },
      rpc: { output: 'src/lib/rpc.ts' },
    } as const

    it('names every generated file an import refers to by its file, as Node resolves it', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/components/schemas/index.ts')).toBe("export * from './pet.ts'\n")
      expect(read('src/handlers/index.ts')).toBe(
        "export * from './pets.ts'\nexport * from './users.ts'\n",
      )
      expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'
import { PetSchema } from '#/components/schemas/index.ts'

export const petsHandler = new Hono()
  .get(
    '/pets',
    sValidator(
      'query',
      z.object({
        limit: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
      }),
    ),
    (c) => {},
  )
  .post('/pets', sValidator('json', PetSchema), (c) => {})
`)
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { petsHandler, usersHandler } from '#/handlers/index.ts'

const app = new Hono()

export const api = app.route('/', petsHandler).route('/', usersHandler)

export default app
`)
      expect(read('src/lib/client.ts')).toBe(`import { hc } from 'hono/client'
import type { api } from '#/index.ts'

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType('/')
`)
      expect(read('src/lib/rpc.ts'))
        .toBe(`import type { InferRequestType, ClientRequestOptions } from 'hono/client'
import { client } from '#/lib/client.ts'

export async function getPets(
  args: InferRequestType<typeof client.pets.$get>,
  options?: ClientRequestOptions,
) {
  return await client.pets.$get(args, options)
}

export async function postPets(
  args: InferRequestType<typeof client.pets.$post>,
  options?: ClientRequestOptions,
) {
  return await client.pets.$post(args, options)
}

export async function getUsersId(
  args: InferRequestType<(typeof client.users)[':id']['$get']>,
  options?: ClientRequestOptions,
) {
  return await client.users[':id'].$get(args, options)
}
`)
    })

    it('writes the same files when it runs again, and keeps a handler', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fsp.writeFile(
        'src/handlers/users.ts',
        read('src/handlers/users.ts').replace('(c) => {}', "(c) => c.req.valid('param').id"),
      )
      const files = ['src/index.ts', 'src/handlers/pets.ts', 'src/lib/rpc.ts']
      const before = files.map(read)
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(files.map(read)).toStrictEqual(before)
      expect(read('src/handlers/users.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const usersHandler = new Hono().get(
  '/users/:id',
  sValidator('param', z.object({ id: z.string() })),
  (c) => c.req.valid('param').id,
)
`)
    })

    it('completes the imports of a project generated without the alias', async () => {
      const { pathAlias: _, ...relative } = config
      await Effect.runPromise(Effect.provide(hono(relative), NodeFileSystem.layer))
      expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'
import { PetSchema } from '../components/schemas'

export const petsHandler = new Hono()
  .get(
    '/pets',
    sValidator(
      'query',
      z.object({
        limit: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
      }),
    ),
    (c) => {},
  )
  .post('/pets', sValidator('json', PetSchema), (c) => {})
`)
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'
import { PetSchema } from '#/components/schemas/index.ts'

export const petsHandler = new Hono()
  .get(
    '/pets',
    sValidator(
      'query',
      z.object({
        limit: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
      }),
    ),
    (c) => {},
  )
  .post('/pets', sValidator('json', PetSchema), (c) => {})
`)
    })

    it('leaves the specifiers as they are under an alias of the tsconfig', async () => {
      await Effect.runPromise(
        Effect.provide(hono({ ...config, pathAlias: '@/' }), NodeFileSystem.layer),
      )
      expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'
import { PetSchema } from '@/components/schemas'

export const petsHandler = new Hono()
  .get(
    '/pets',
    sValidator(
      'query',
      z.object({
        limit: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
      }),
    ),
    (c) => {},
  )
  .post('/pets', sValidator('json', PetSchema), (c) => {})
`)
      expect(read('src/handlers/index.ts')).toBe(
        "export * from './pets'\nexport * from './users'\n",
      )
    })

    it('completes the imports of the one-file app of defineHandler, and of its client', async () => {
      await Effect.runPromise(
        Effect.provide(
          hono({ ...config, defineHandler: { output: 'src/index.ts' } }),
          NodeFileSystem.layer,
        ),
      )
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '#/components/schemas/index.ts'

export const app = new Hono()

const getPetsHandler = defineHandler({
  query: z.object({
    limit: z
      .preprocess(
        (val) =>
          typeof val === 'string' && /^-?(?:0|[1-9]\\d*)$/.test(val) ? globalThis.Number(val) : val,
        z.number().int(),
      )
      .exactOptional(),
  }),
  response: z.array(PetSchema),
})(async (c, { query }) => {})

const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})

const getUsersIdHandler = defineHandler({ param: z.object({ id: z.string() }) })(async (
  c,
  { param },
) => {})

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/users/:id', getUsersIdHandler)

export default app
`)
      expect(read('src/lib/client.ts')).toBe(`import { hc } from 'hono/client'
import type { api } from '#/index.ts'

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType('/')
`)
      expect(fs.existsSync('src/handlers')).toBe(false)
    })

    it('completes the imports of the entry that holds the handlers of defineHandler', async () => {
      await Effect.runPromise(
        Effect.provide(hono({ ...config, defineHandler: {} }), NodeFileSystem.layer),
      )
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '#/components/schemas/index.ts'

export const app = new Hono()

const getPetsHandler = defineHandler({
  query: z.object({
    limit: z
      .preprocess(
        (val) =>
          typeof val === 'string' && /^-?(?:0|[1-9]\\d*)$/.test(val) ? globalThis.Number(val) : val,
        z.number().int(),
      )
      .exactOptional(),
  }),
  response: z.array(PetSchema),
})(async (c, { query }) => {})

const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})

const getUsersIdHandler = defineHandler({ param: z.object({ id: z.string() }) })(async (
  c,
  { param },
) => {})

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/users/:id', getUsersIdHandler)

export default app
`)
      expect(read('src/lib/client.ts')).toBe(`import { hc } from 'hono/client'
import type { api } from '#/index.ts'

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType('/')
`)
      expect(fs.existsSync('src/handlers')).toBe(false)
    })

    it('completes the imports of the entry and the handler files of defineHandler.split', async () => {
      await Effect.runPromise(
        Effect.provide(hono({ ...config, defineHandler: { split: true } }), NodeFileSystem.layer),
      )
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { petsHandler, usersHandler } from '#/handlers/index.ts'

export const app = new Hono()

export const api = app.route('/', petsHandler).route('/', usersHandler)

export default app
`)
      expect(read('src/handlers/index.ts')).toBe(
        "export * from './pets.ts'\nexport * from './users.ts'\n",
      )
      expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '#/components/schemas/index.ts'

export const petsHandler = new Hono()
  .get(
    '/pets',
    defineHandler({
      query: z.object({
        limit: z
          .preprocess(
            (val) =>
              typeof val === 'string' && /^-?(?:0|[1-9]\\d*)$/.test(val)
                ? globalThis.Number(val)
                : val,
            z.number().int(),
          )
          .exactOptional(),
      }),
      response: z.array(PetSchema),
    })(async (c, { query }) => {}),
  )
  .post(
    '/pets',
    defineHandler({ json: PetSchema })(async (c, { json }) => {}),
  )
`)
    })
  })

  // The handler files and the entry `defineHandler: { layout: 'single' }` wrote for SLUGS up to
  // 0.13: each handler declared in its file under the name of its route, for the entry to
  // register by that name.
  const SINGLE = {
    'src/handlers/index.ts': "export * from './slug'\nexport * from './pets'\n",
    'src/handlers/pets.ts': `import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '../components'

export const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(async (c) => {})

export const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})
`,
    'src/handlers/slug.ts': `import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const getSlugHandler = defineHandler({ param: z.object({ slug: z.string() }) })(async (
  c,
  { param },
) => {})
`,
    'src/index.ts': `import { Hono } from 'hono'
import { getPetsHandler, postPetsHandler, getSlugHandler } from './handlers'

export const app = new Hono().basePath('/api')

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/:slug', getSlugHandler)

export default app
`,
  } as const

  /** Writes the output of `layout: 'single'`, each file as `edit` makes it (`null`: not written). */
  async function seedSingle(
    edit: (code: string, file: keyof typeof SINGLE) => string | null = (code) => code,
  ) {
    await fsp.mkdir('src/handlers', { recursive: true })
    await Promise.all(
      Object.entries(SINGLE).map(async ([file, code]) => {
        const edited = edit(code, file as keyof typeof SINGLE)
        if (edited !== null) await fsp.writeFile(file, edited)
      }),
    )
  }

  /** The files of `SINGLE` as they are on disk. */
  function readSingle() {
    return Object.fromEntries(Object.keys(SINGLE).map((file) => [file, read(file)]))
  }

  /**
   * The files of `layout: 'single'` as a user edits them: a pets handler given middleware and
   * a body, with a helper and a JSDoc, and the middleware of the app.
   */
  function editSingle(code: string, file: keyof typeof SINGLE) {
    if (file === 'src/handlers/pets.ts') {
      return code
        .replace(
          "import { PetSchema } from '../components'\n",
          "import { PetSchema } from '../components'\nimport { auth } from '../auth'\n\n// kept in memory\nconst pets = [{ name: 'Rex' }]\n",
        )
        .replace(
          'export const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(async (c) => {})',
          '/** Lists the pets. */\nexport const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(\n  auth,\n  async () => pets,\n)',
        )
    }
    return file === 'src/index.ts'
      ? code
          .replace(
            "from './handlers'\n",
            "from './handlers'\nimport { logger } from 'hono/logger'\n",
          )
          .replace('\nexport const api', '\napp.use(logger())\n\nexport const api')
      : code
  }

  describe("defineHandler: { split: 'handlers' }", () => {
    const config = {
      input: 'slugs.yaml',
      schema: 'zod',
      defineHandler: { split: 'handlers' },
      basePath: '/api',
    } as const

    beforeEach(async () => {
      await fsp.writeFile('slugs.yaml', SLUGS)
    })

    it('writes the handler files that export the handlers and the entry that registers each route by name, as layout: single did', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(list('src')).toStrictEqual([
        'components/index.ts',
        'handlers/index.ts',
        'handlers/pets.ts',
        'handlers/slug.ts',
        'index.ts',
      ])
      expect(readSingle()).toStrictEqual(SINGLE)
    })

    it('keeps what the handlers of the files of layout: single were given, and the middleware of the app', async () => {
      await seedSingle(editSingle)
      const before = readSingle()
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(readSingle()).toStrictEqual(before)
    })

    it('takes the handler of each route of the files of split: true into its declaration', async () => {
      await Effect.runPromise(
        Effect.provide(hono({ ...config, defineHandler: { split: true } }), NodeFileSystem.layer),
      )
      await fsp.writeFile(
        'src/handlers/pets.ts',
        read('src/handlers/pets.ts')
          .replace('(async (c) => {})', '(auth, async () => [])')
          .replace('  .post(', '  /** Adds a pet. */\n  .post(')
          .replace(
            "import { PetSchema } from '../components'\n",
            "import { PetSchema } from '../components'\nimport { auth } from '../auth'\n",
          ),
      )
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/handlers/pets.ts')).toBe(`import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '../components'
import { auth } from '../auth'

export const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(auth, async () => [])

/** Adds a pet. */
export const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})
`)
      expect(read('src/index.ts')).toBe(SINGLE['src/index.ts'])
    })

    it('hands the middleware in front of a handler of split: true to its defineHandler', async () => {
      await Effect.runPromise(
        Effect.provide(hono({ ...config, defineHandler: { split: true } }), NodeFileSystem.layer),
      )
      await fsp.writeFile(
        'src/handlers/pets.ts',
        read('src/handlers/pets.ts')
          .replace("    '/pets',\n", "    '/pets',\n    auth,\n")
          .replace(
            "import { PetSchema } from '../components'\n",
            "import { PetSchema } from '../components'\nimport { auth } from '../auth'\n",
          ),
      )
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/handlers/pets.ts')).toBe(`import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '../components'
import { auth } from '../auth'

export const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(auth, async (c) => {})

export const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})
`)
    })

    it('refuses to drop what is chained on the Hono of a handler file, and writes nothing', async () => {
      await Effect.runPromise(
        Effect.provide(hono({ ...config, defineHandler: { split: true } }), NodeFileSystem.layer),
      )
      await fsp.writeFile(
        'src/handlers/pets.ts',
        read('src/handlers/pets.ts')
          .replace('new Hono()', 'new Hono()\n  .use(auth)')
          .replace(/\n$/u, '\n  .use(log)\n  .onError(report)\n'),
      )
      await fsp.writeFile(
        'src/handlers/slug.ts',
        read('src/handlers/slug.ts').replace('new Hono()', 'createApp()'),
      )
      const files = list('src')
      const before = files.map((file) => read(`src/${file}`))
      const error = await Effect.runPromise(
        Effect.flip(Effect.provide(hono(config), NodeFileSystem.layer)),
      )
      expect(error).toBeInstanceOf(LayoutError)
      expect(error.message).toBe(
        "defineHandler: { split: 'handlers' } writes handler files that export their handlers and have no Hono, and src/handlers holds files with more than routes on theirs (pets.ts: .use(...), .onError(...); slug.ts: createApp()), which would be lost. Move that to src/index.ts, in front of the routes it is for, or set defineHandler: { split: true } to keep a Hono per handler file.",
      )
      expect(list('src')).toStrictEqual(files)
      expect(files.map((file) => read(`src/${file}`))).toStrictEqual(before)
    })

    it('exports a group per handler file under the top-level split, and a client per group', async () => {
      await Effect.runPromise(
        Effect.provide(
          hono({ ...config, split: true, client: { output: 'src/client.ts', baseUrl: '/' } }),
          NodeFileSystem.layer,
        ),
      )
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { getPetsHandler, postPetsHandler, getSlugHandler } from './handlers'

export const app = new Hono().basePath('/api')

export const pets = app.get('/pets', getPetsHandler).post('/pets', postPetsHandler)

export const slug = app.get('/:slug', getSlugHandler)

export default app
`)
      expect(read('src/client.ts')).toBe(`import { hc } from 'hono/client'
import type { pets, slug } from '.'

type PetsClient = ReturnType<typeof hc<typeof pets>>

const hcPetsWithType = (...args: Parameters<typeof hc>): PetsClient => hc<typeof pets>(...args)

export const petsClient = hcPetsWithType('/').api

type SlugClient = ReturnType<typeof hc<typeof slug>>

const hcSlugWithType = (...args: Parameters<typeof hc>): SlugClient => hc<typeof slug>(...args)

export const slugClient = hcSlugWithType('/').api
`)
    })
  })

  describe('a route the document puts in front of one whose handler name it shares (#199)', () => {
    const before = `openapi: 3.1.0
info: { title: Reports, version: '1' }
paths:
  /reports/daily_stats:
    get: { responses: { '200': { description: OK } } }
`
    const after = `openapi: 3.1.0
info: { title: Reports, version: '1' }
paths:
  /reports/daily-stats:
    get: { responses: { '200': { description: OK } } }
  /reports/daily_stats:
    get: { responses: { '200': { description: OK } } }
`

    /** Generates `before`, gives the handler a body in `file`, then generates `after`. */
    async function prepend(config: Parameters<typeof hono>[0], file: string) {
      await fsp.writeFile('reports.yaml', before)
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fsp.writeFile(file, read(file).replace('async (c) => {}', "async (c) => c.text('B')"))
      await fsp.writeFile('reports.yaml', after)
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
    }

    it("keeps the name and the handler of the route there before, with split: 'handlers'", async () => {
      const config = {
        input: 'reports.yaml',
        schema: 'zod',
        defineHandler: { split: 'handlers' },
      } as const
      await prepend(config, 'src/handlers/reports.ts')
      const handlers = `import { defineHandler } from 'hono/handler'

export const getReportsDailyStatsHandler2 = defineHandler(async (c) => {})

export const getReportsDailyStatsHandler = defineHandler(async (c) => c.text('B'))
`
      const entry = `import { Hono } from 'hono'
import { getReportsDailyStatsHandler2, getReportsDailyStatsHandler } from './handlers'

export const app = new Hono()

export const api = app
  .get('/reports/daily-stats', getReportsDailyStatsHandler2)
  .get('/reports/daily_stats', getReportsDailyStatsHandler)

export default app
`
      expect(read('src/handlers/reports.ts')).toBe(handlers)
      expect(read('src/index.ts')).toBe(entry)
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/handlers/reports.ts')).toBe(handlers)
      expect(read('src/index.ts')).toBe(entry)
    })

    it('keeps the name and the handler of the route there before, with the handlers inline', async () => {
      const config = { input: 'reports.yaml', schema: 'zod', defineHandler: {} } as const
      await prepend(config, 'src/index.ts')
      const entry = `import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'

export const app = new Hono()

const getReportsDailyStatsHandler2 = defineHandler(async (c) => {})

const getReportsDailyStatsHandler = defineHandler(async (c) => c.text('B'))

export const api = app
  .get('/reports/daily-stats', getReportsDailyStatsHandler2)
  .get('/reports/daily_stats', getReportsDailyStatsHandler)

export default app
`
      expect(read('src/index.ts')).toBe(entry)
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/index.ts')).toBe(entry)
    })
  })

  describe('defineHandler: { split: true }', () => {
    const config = {
      input: 'slugs.yaml',
      schema: 'zod',
      defineHandler: { split: true },
      basePath: '/api',
    } as const

    beforeEach(async () => {
      await fsp.writeFile('slugs.yaml', SLUGS)
    })

    const PETS = `import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '../components'

export const petsHandler = new Hono()
  .get(
    '/pets',
    defineHandler({ response: z.array(PetSchema) })(async (c) => {}),
  )
  .post(
    '/pets',
    defineHandler({ json: PetSchema })(async (c, { json }) => {}),
  )
`

    const ENTRY = `import { Hono } from 'hono'
import { petsHandler, slugHandler } from './handlers'

export const app = new Hono().basePath('/api')

export const api = app.route('/', petsHandler).route('/', slugHandler)

export default app
`

    it('writes handler files that are a Hono with each handler in its route, and the entry that mounts them', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(list('src')).toStrictEqual([
        'components/index.ts',
        'handlers/index.ts',
        'handlers/pets.ts',
        'handlers/slug.ts',
        'index.ts',
      ])
      expect(read('src/index.ts')).toBe(ENTRY)
      expect(read('src/handlers/pets.ts')).toBe(PETS)
    })

    it('keeps what each defineHandler is called with under the options the document has now, and the middleware of the app', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fsp.writeFile(
        'src/handlers/pets.ts',
        PETS.replace(
          "import { PetSchema } from '../components'\n",
          "import { PetSchema } from '../components'\nimport { auth } from '../auth'\n\nconst loader = defineHandler(() => [])\n",
        )
          .replace('(async (c) => {})', '(auth, () => [])')
          .replace('  .post(', '  /** Adds a pet. */\n  .post(')
          .replace('(async (c, { json }) => {})', '((c, { json }) => json)'),
      )
      await fsp.writeFile(
        'src/index.ts',
        ENTRY.replace('\nexport const api', '\napp.use(logger())\n\nexport const api'),
      )
      await fsp.writeFile(
        'slugs.yaml',
        read('slugs.yaml').replace(
          "responses: { '201': { $ref: '#/components/responses/Created' } }",
          `responses:
        '201':
          description: created
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Pet' }`,
        ),
      )
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '../components'
import { auth } from '../auth'

const loader = defineHandler(() => [])

export const petsHandler = new Hono()
  .get(
    '/pets',
    defineHandler({ response: z.array(PetSchema) })(auth, () => []),
  )
  /** Adds a pet. */
  .post(
    '/pets',
    defineHandler({ json: PetSchema, response: PetSchema })((c, { json }) => json),
  )
`)
      expect(read('src/index.ts')).toBe(
        ENTRY.replace('\nexport const api', '\napp.use(logger())\n\nexport const api'),
      )
    })

    it('keeps the middleware on the Hono of a handler file and in front of a handler, over a change of the document', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      const guarded = PETS.replace(
        "import { PetSchema } from '../components'\n",
        "import { PetSchema } from '../components'\nimport { auth, limit, type Env } from '../auth'\n",
      )
        .replace('new Hono()', 'new Hono<Env>()\n  .use(auth)')
        .replaceAll("    '/pets',\n", "    '/pets',\n    limit,\n")
      await fsp.writeFile('src/handlers/pets.ts', guarded)
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/handlers/pets.ts')).toBe(guarded)
      await fsp.writeFile(
        'slugs.yaml',
        read('slugs.yaml').replace(
          '    post:\n',
          "    put:\n      responses: { '204': { description: replaced } }\n    post:\n",
        ),
      )
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/handlers/pets.ts')).toBe(
        guarded.replace(
          '  .post(\n',
          "  .put(\n    '/pets',\n    defineHandler(async (c) => {}),\n  )\n  .post(\n",
        ),
      )
    })

    it('refuses to drop the handlers an entry of inline handlers holds, and writes nothing', async () => {
      await Effect.runPromise(
        Effect.provide(hono({ ...config, defineHandler: {} }), NodeFileSystem.layer),
      )
      const inline = read('src/index.ts').replace(
        'defineHandler({ json: PetSchema })(async (c, { json }) => {})',
        'defineHandler({ json: PetSchema })(async (c, { json }) => json)',
      )
      await fsp.writeFile('src/index.ts', inline)
      const error = await Effect.runPromise(
        Effect.flip(Effect.provide(hono(config), NodeFileSystem.layer)),
      )
      expect(error).toBeInstanceOf(LayoutError)
      expect(error.message).toBe(
        'The handlers are written in handler files in src/handlers, and src/index.ts holds handlers written inline (postPetsHandler), which it would no longer declare. Set defineHandler: {} to keep them inline, or empty them (async (c) => {}) and run again to have the handler files, then move what they held into them.',
      )
      expect(list('src')).toStrictEqual(['components/index.ts', 'index.ts'])
      expect(read('src/index.ts')).toBe(inline)
    })

    it('writes the handler files over an entry whose inline handlers are still the stubs', async () => {
      await Effect.runPromise(
        Effect.provide(hono({ ...config, defineHandler: {} }), NodeFileSystem.layer),
      )
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(list('src')).toStrictEqual([
        'components/index.ts',
        'handlers/index.ts',
        'handlers/pets.ts',
        'handlers/slug.ts',
        'index.ts',
      ])
      expect(read('src/index.ts')).toBe(ENTRY)
      expect(read('src/handlers/pets.ts')).toBe(PETS)
    })

    it('exports a group per handler file under the top-level split', async () => {
      await Effect.runPromise(
        Effect.provide(hono({ ...config, split: true }), NodeFileSystem.layer),
      )
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { petsHandler, slugHandler } from './handlers'

export const app = new Hono().basePath('/api')

export const pets = app.route('/', petsHandler)

export const slug = app.route('/', slugHandler)

export default app
`)
    })

    it('keeps what the user chained on api beside the mounts', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fsp.writeFile(
        'src/index.ts',
        read('src/index.ts').replace(
          '\n\nexport default app',
          "\n  .notFound((c) => c.text('nothing here', 404))\n\nexport default app",
        ),
      )
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { petsHandler, slugHandler } from './handlers'

export const app = new Hono().basePath('/api')

export const api = app
  .route('/', petsHandler)
  .route('/', slugHandler)
  .notFound((c) => c.text('nothing here', 404))

export default app
`)
    })

    it('moves each handler of the handler files of layout: single into its route, with what it was given', async () => {
      await seedSingle((code, file) => {
        if (file === 'src/handlers/pets.ts') {
          return code
            .replace(
              "import { PetSchema } from '../components'\n",
              "import { PetSchema } from '../components'\nimport { auth } from '../auth'\n\nconst pets: z.infer<typeof PetSchema>[] = []\n",
            )
            .replace(
              '\nexport const getPetsHandler',
              '\n/** Lists the pets. */\nexport const getPetsHandler',
            )
            .replace('(async (c) => {})', '(auth, async (c) => pets)')
            .replace(
              '(async (c, { json }) => {})',
              '(async (c, { json }) => {\n  pets.push(json)\n  return json\n})',
            )
        }
        if (file === 'src/index.ts') {
          return code
            .replace(
              "from './handlers'\n",
              "from './handlers'\nimport { logger } from 'hono/logger'\n",
            )
            .replace('\nexport const api', '\napp.use(logger())\n\nexport const api')
        }
        return code
      })
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(list('src')).toStrictEqual([
        'components/index.ts',
        'handlers/index.ts',
        'handlers/pets.ts',
        'handlers/slug.ts',
        'index.ts',
      ])
      expect(read('src/handlers/pets.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '../components'
import { auth } from '../auth'

const pets: z.infer<typeof PetSchema>[] = []

export const petsHandler = new Hono()
  /** Lists the pets. */
  .get(
    '/pets',
    defineHandler({ response: z.array(PetSchema) })(auth, async (c) => pets),
  )
  .post(
    '/pets',
    defineHandler({ json: PetSchema })(async (c, { json }) => {
      pets.push(json)
      return json
    }),
  )
`)
      expect(read('src/handlers/slug.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const slugHandler = new Hono().get(
  '/:slug',
  defineHandler({ param: z.object({ slug: z.string() }) })(async (c, { param }) => {}),
)
`)
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { petsHandler, slugHandler } from './handlers'
import { logger } from 'hono/logger'

export const app = new Hono().basePath('/api')

app.use(logger())

export const api = app.route('/', petsHandler).route('/', slugHandler)

export default app
`)
    })

    it('creates the client with the type of api', async () => {
      await Effect.runPromise(
        Effect.provide(
          hono({ ...config, client: { output: 'src/client.ts', baseUrl: '/' } }),
          NodeFileSystem.layer,
        ),
      )
      expect(read('src/client.ts')).toBe(`import { hc } from 'hono/client'
import type { api } from '.'

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType('/').api
`)
    })
  })

  describe.each([
    ['{}', {}],
    ['true', true],
    ['{ split: false }', { split: false }],
  ] as const)('defineHandler: %s', (_, defineHandler) => {
    const config = { input: 'slugs.yaml', schema: 'zod', defineHandler, basePath: '/api' } as const

    beforeEach(async () => {
      await fsp.writeFile('slugs.yaml', SLUGS)
    })

    const ENTRY = `import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from './components'

export const app = new Hono().basePath('/api')

const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(async (c) => {})

const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})

const getSlugHandler = defineHandler({ param: z.object({ slug: z.string() }) })(async (
  c,
  { param },
) => {})

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/:slug', getSlugHandler)

export default app
`

    it('writes the handlers inline in the entry, the components in their module, and no handler file', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(list('src')).toStrictEqual(['components/index.ts', 'index.ts'])
      expect(read('src/index.ts')).toBe(ENTRY)
    })

    it('writes the same files when it runs again, and keeps a handler', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      const edited = ENTRY.replace('(async (c) => {})', '(async () => [])')
      await fsp.writeFile('src/index.ts', edited)
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(list('src')).toStrictEqual(['components/index.ts', 'index.ts'])
      expect(read('src/index.ts')).toBe(edited)
    })

    describe.each([
      ['a file', { output: 'src' }],
      ['a split directory, by its barrel', { output: 'src', split: true }],
    ] as const)('components.schemas of %s that is the app entry (#217)', (_kind, schemas) => {
      const NO_SCHEMA = `openapi: 3.1.0
info: { title: Pets, version: '1' }
paths:
  /pets:
    get:
      responses:
        '204': { description: Done }
`
      const overlapping = { ...config, input: 'pets.yaml', components: { schemas } } as const

      it('refuses the layout while the document has no schema, and writes nothing', async () => {
        await fsp.writeFile('pets.yaml', NO_SCHEMA)
        const error = await Effect.runPromise(
          Effect.flip(Effect.provide(hono(overlapping), NodeFileSystem.layer)),
        )
        expect(error).toBeInstanceOf(LayoutError)
        expect(error.message).toBe(
          'components.schemas.output is the app entry, src/index.ts: the components would be written over the handlers and the middleware of the entry. Set components.schemas.output to another file or directory.',
        )
        expect(fs.existsSync('src')).toBe(false)
      })

      it('keeps the handler of an entry when the document gets its first schema', async () => {
        await fsp.writeFile('pets.yaml', NO_SCHEMA)
        await Effect.runPromise(
          Effect.provide(hono({ ...config, input: 'pets.yaml' }), NodeFileSystem.layer),
        )
        const written = `import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'

export const app = new Hono().basePath('/api')

const getPetsHandler = defineHandler(async (c) => {})

export const api = app.get('/pets', getPetsHandler)

export default app
`
        expect(read('src/index.ts')).toBe(written)
        const edited = written.replace('(async (c) => {})', '(async (c) => c.body(null, 204))')
        await fsp.writeFile('src/index.ts', edited)
        await fsp.writeFile(
          'pets.yaml',
          `${NO_SCHEMA}components:\n  schemas:\n    Pet: { type: string }\n`,
        )
        const error = await Effect.runPromise(
          Effect.flip(Effect.provide(hono(overlapping), NodeFileSystem.layer)),
        )
        expect(error).toBeInstanceOf(LayoutError)
        expect(list('src')).toStrictEqual(['index.ts'])
        expect(read('src/index.ts')).toBe(edited)
      })
    })

    it('refuses a file of a split kind that would be written over a named app entry (#217)', async () => {
      await fsp.writeFile(
        'pets.yaml',
        `openapi: 3.1.0
info: { title: Pets, version: '1' }
paths:
  /pets:
    get:
      responses:
        '204': { description: Done }
components:
  schemas:
    App: { type: string }
`,
      )
      const error = await Effect.runPromise(
        Effect.flip(
          Effect.provide(
            hono({
              ...config,
              input: 'pets.yaml',
              defineHandler: { output: 'src/app.ts' },
              components: { schemas: { output: 'src', split: true } },
            }),
            NodeFileSystem.layer,
          ),
        ),
      )
      expect(error).toBeInstanceOf(LayoutError)
      expect(error.message).toBe(
        'A component would be written over the app entry, src/app.ts. Set the output of its kind to another directory.',
      )
      expect(fs.existsSync('src')).toBe(false)
    })

    it('chains the routes of each group on the one instance under the top-level split, and writes a client per group', async () => {
      await Effect.runPromise(
        Effect.provide(
          hono({ ...config, split: true, client: { output: 'src/client.ts', baseUrl: '/' } }),
          NodeFileSystem.layer,
        ),
      )
      expect(list('src')).toStrictEqual(['client.ts', 'components/index.ts', 'index.ts'])
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from './components'

export const app = new Hono().basePath('/api')

const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(async (c) => {})

const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})

export const pets = app.get('/pets', getPetsHandler).post('/pets', postPetsHandler)

const getSlugHandler = defineHandler({ param: z.object({ slug: z.string() }) })(async (
  c,
  { param },
) => {})

export const slug = app.get('/:slug', getSlugHandler)

export default app
`)
      expect(read('src/client.ts')).toBe(`import { hc } from 'hono/client'
import type { pets, slug } from '.'

type PetsClient = ReturnType<typeof hc<typeof pets>>

const hcPetsWithType = (...args: Parameters<typeof hc>): PetsClient => hc<typeof pets>(...args)

export const petsClient = hcPetsWithType('/').api

type SlugClient = ReturnType<typeof hc<typeof slug>>

const hcSlugWithType = (...args: Parameters<typeof hc>): SlugClient => hc<typeof slug>(...args)

export const slugClient = hcSlugWithType('/').api
`)
    })

    it('refuses to start from stubs beside the handler files of an app generated with them', async () => {
      await Effect.runPromise(
        Effect.provide(hono({ ...config, defineHandler: { split: true } }), NodeFileSystem.layer),
      )
      const before = read('src/index.ts')
      const error = await Effect.runPromise(
        Effect.flip(Effect.provide(hono(config), NodeFileSystem.layer)),
      )
      expect(error).toBeInstanceOf(LayoutError)
      expect(error.message).toBe(
        "defineHandler writes the handlers inline in src/index.ts, and src/handlers holds handler files (pets.ts, slug.ts). Set defineHandler: { split: true } or { split: 'handlers' } to keep a handler file per first path segment, or move their handlers and delete the files to have them inline.",
      )
      expect(read('src/index.ts')).toBe(before)
    })

    it('refuses to start from stubs beside the handler files of layout: single, which declare the handler of each route', async () => {
      await seedSingle()
      const error = await Effect.runPromise(
        Effect.flip(Effect.provide(hono(config), NodeFileSystem.layer)),
      )
      expect(error).toBeInstanceOf(LayoutError)
      expect(error.message).toBe(
        "defineHandler writes the handlers inline in src/index.ts, and src/handlers holds handler files (pets.ts, slug.ts). Set defineHandler: { split: true } or { split: 'handlers' } to keep a handler file per first path segment, or move their handlers and delete the files to have them inline.",
      )
      expect(list('src')).toStrictEqual([
        'handlers/index.ts',
        'handlers/pets.ts',
        'handlers/slug.ts',
        'index.ts',
      ])
      expect(read('src/index.ts')).toBe(SINGLE['src/index.ts'])
    })

    it('declares the handlers the entry of layout: single imported, once their files are gone', async () => {
      await seedSingle((code, file) => (file === 'src/index.ts' ? code : null))
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/index.ts')).toBe(ENTRY)
    })

    it('creates the client with the type of api', async () => {
      await Effect.runPromise(
        Effect.provide(
          hono({ ...config, client: { output: 'src/client.ts', baseUrl: '/' } }),
          NodeFileSystem.layer,
        ),
      )
      expect(read('src/client.ts')).toBe(`import { hc } from 'hono/client'
import type { api } from '.'

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType('/').api
`)
    })
  })

  describe('the one-shot app, in one file', () => {
    const config = {
      input: 'slugs.yaml',
      schema: 'zod',
      defineHandler: { output: 'src/index.ts' },
    } as const

    beforeEach(async () => {
      await fsp.writeFile('slugs.yaml', SLUGS)
    })

    const APP = `import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const PetSchema = z.object({ name: z.string() })

export type Pet = z.infer<typeof PetSchema>

export const CreatedResponse = { description: 'created' }

export const NotFoundResponse = { description: 'Not found' }

export const app = new Hono()

const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(async (c) => {})

const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})

const getSlugHandler = defineHandler({ param: z.object({ slug: z.string() }) })(async (
  c,
  { param },
) => {})

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/:slug', getSlugHandler)

export default app
`

    it('writes one app: one Hono instance, the handler of each route declared and registered by name, a route at a path parameter last', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(list('src')).toStrictEqual(['index.ts'])
      expect(read('src/index.ts')).toBe(APP)
    })

    it('keeps the handlers, the middleware and the code of the user when it runs again', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      const edited = APP.replace(
        "import { Hono } from 'hono'",
        "import { Hono } from 'hono'\nimport { logger } from 'hono/logger'",
      )
        .replace(
          'export const app = new Hono()\n',
          '// The pets, in memory.\nconst pets: Pet[] = []\n\nexport const app = new Hono<{ Variables: { user: string } }>()\n\napp.use(logger())\n',
        )
        .replace('(async (c) => {})\n', '(() => pets)\n')
        .replace(
          'const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})',
          '/** Adds a pet. */\nconst postPetsHandler = defineHandler({ json: PetSchema })(logger(), (c, { json }) => {\n  pets.push(json)\n  return c.body(null, 201)\n})',
        )
        .replace("  .post('/pets', postPetsHandler)", "  .post('/pets', logger(), postPetsHandler)")
        .replace(
          '\nexport default app',
          "  .notFound((c) => c.text('nothing here', 404))\n\nexport default app",
        )
      await fsp.writeFile('src/index.ts', edited)
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/index.ts')).toBe(
        edited
          .replace(
            "import * as z from 'zod'\n",
            "import * as z from 'zod'\nimport { logger } from 'hono/logger'\n",
          )
          .replace(
            "import { Hono } from 'hono'\nimport { logger } from 'hono/logger'",
            "import { Hono } from 'hono'",
          ),
      )
    })

    it('divides the routes into groups on the one instance with split, the handlers with them', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fsp.writeFile(
        'src/index.ts',
        APP.replace('(async (c) => {})\n', '(() => [])\n').replace(
          '\nexport default app',
          "  .notFound((c) => c.text('nothing here', 404))\n\nexport default app",
        ),
      )
      await Effect.runPromise(
        Effect.provide(hono({ ...config, split: true }), NodeFileSystem.layer),
      )
      expect(read('src/index.ts').slice(read('src/index.ts').indexOf('export const app'))).toBe(
        `export const app = new Hono()

const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(() => [])

const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})

export const pets = app.get('/pets', getPetsHandler).post('/pets', postPetsHandler)

const getSlugHandler = defineHandler({ param: z.object({ slug: z.string() }) })(async (
  c,
  { param },
) => {})

export const slug = app.get('/:slug', getSlugHandler).notFound((c) => c.text('nothing here', 404))

export default app
`,
      )
    })

    it('writes the options of a defineHandler again from the document, around the handler', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fsp.writeFile(
        'src/index.ts',
        APP.replace('(async (c, { json }) => {})', '((c, { json }) => json)'),
      )
      await fsp.writeFile(
        'slugs.yaml',
        read('slugs.yaml').replace(
          "responses: { '201': { $ref: '#/components/responses/Created' } }",
          `responses:
        '201':
          description: created
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Pet' }`,
        ),
      )
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const PetSchema = z.object({ name: z.string() })

export type Pet = z.infer<typeof PetSchema>

export const CreatedResponse = { description: 'created' }

export const NotFoundResponse = { description: 'Not found' }

export const app = new Hono()

const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(async (c) => {})

const postPetsHandler = defineHandler({ json: PetSchema, response: PetSchema })(
  (c, { json }) => json,
)

const getSlugHandler = defineHandler({ param: z.object({ slug: z.string() }) })(async (
  c,
  { param },
) => {})

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/:slug', getSlugHandler)

export default app
`)
    })

    it('drops the route of an operation the document no longer has', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fsp.writeFile(
        'slugs.yaml',
        read('slugs.yaml').replace(/ {2}\/\{slug\}:[\s\S]*? {2}\/pets:/u, '  /pets:'),
      )
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const PetSchema = z.object({ name: z.string() })

export type Pet = z.infer<typeof PetSchema>

export const CreatedResponse = { description: 'created' }

export const NotFoundResponse = { description: 'Not found' }

export const app = new Hono()

const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(async (c) => {})

const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})

export const api = app.get('/pets', getPetsHandler).post('/pets', postPetsHandler)

export default app
`)
    })

    it('leaves a handler of the user registered in place of the declared one, without the declaration', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fsp.writeFile(
        'src/index.ts',
        APP.replace("  .get('/:slug', getSlugHandler)", "  .get('/:slug', showSlug)").replace(
          'export const app = new Hono()\n',
          "import { showSlug } from './slug'\n\nexport const app = new Hono()\n",
        ),
      )
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { showSlug } from './slug'

export const PetSchema = z.object({ name: z.string() })

export type Pet = z.infer<typeof PetSchema>

export const CreatedResponse = { description: 'created' }

export const NotFoundResponse = { description: 'Not found' }

export const app = new Hono()

const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(async (c) => {})

const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/:slug', showSlug)

export default app
`)
    })

    it('declares the handler an app written before had in its route, with what it was given', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fsp.writeFile(
        'src/index.ts',
        `${APP.slice(
          0,
          APP.indexOf('const getPetsHandler'),
        )}const auth = async (_c: unknown, next: () => Promise<void>) => next()

export const api = app
  .get('/pets', defineHandler({ response: z.array(PetSchema) })(auth, () => []))
  .post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {}))
  .get('/:slug', (c) => c.text(c.req.param('slug')))

export default app
`,
      )
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/index.ts').slice(read('src/index.ts').indexOf('export const app'))).toBe(
        `export const app = new Hono()

const auth = async (_c: unknown, next: () => Promise<void>) => next()

const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(auth, () => [])

const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})

const getSlugHandler = defineHandler({ param: z.object({ slug: z.string() }) })((c) =>
  c.text(c.req.param('slug')),
)

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/:slug', getSlugHandler)

export default app
`,
      )
    })

    it('imports the components from their module when components names one', async () => {
      await Effect.runPromise(
        Effect.provide(
          hono({ ...config, components: { output: 'src/components.ts' } }),
          NodeFileSystem.layer,
        ),
      )
      expect(list('src')).toStrictEqual(['components.ts', 'index.ts'])
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from './components'

export const app = new Hono()

const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(async (c) => {})

const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})

const getSlugHandler = defineHandler({ param: z.object({ slug: z.string() }) })(async (
  c,
  { param },
) => {})

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/:slug', getSlugHandler)

export default app
`)
    })

    it('creates the client with the type of the app', async () => {
      await Effect.runPromise(
        Effect.provide(
          hono({ ...config, client: { output: 'src/client.ts', baseUrl: '/' } }),
          NodeFileSystem.layer,
        ),
      )
      expect(read('src/client.ts')).toBe(`import { hc } from 'hono/client'
import type { api } from '.'

type Client = ReturnType<typeof hc<typeof api>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<typeof api>(...args)

export const client = hcWithType('/')
`)
    })
  })

  describe('handler files of one export name', () => {
    const config = { input: 'profiles.yaml', schema: 'zod' } as const

    beforeEach(async () => {
      await fsp.writeFile(
        'profiles.yaml',
        `openapi: 3.1.0
info: { title: Profiles, version: 1.0.0 }
paths:
  /{user_profiles}:
    get:
      parameters:
        - { name: user_profiles, in: path, required: true, schema: { type: string } }
      responses: { '200': { description: ok } }
  /user-profiles:
    get: { responses: { '200': { description: ok } } }
  /:
    get: { responses: { '200': { description: ok } } }
  /root:
    get: { responses: { '200': { description: ok } } }
`,
      )
    })

    it('numbers the export of the later file', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(list('src/handlers')).toStrictEqual([
        '__root.ts',
        'index.ts',
        'root.ts',
        'user-profiles.ts',
        '{user_profiles}.ts',
      ])
      expect(read('src/handlers/user-profiles.ts')).toBe(`import { Hono } from 'hono'

export const userProfilesHandler = new Hono().get('/user-profiles', (c) => {})
`)
      expect(read('src/handlers/{user_profiles}.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const userProfilesHandler2 = new Hono().get(
  '/:user_profiles',
  sValidator('param', z.object({ user_profiles: z.string() })),
  (c) => {},
)
`)
      expect(read('src/handlers/root.ts')).toBe(`import { Hono } from 'hono'

export const rootHandler = new Hono().get('/root', (c) => {})
`)
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { userProfilesHandler, __rootHandler, rootHandler, userProfilesHandler2 } from './handlers'

const app = new Hono()

export const api = app
  .route('/', userProfilesHandler)
  .route('/', __rootHandler)
  .route('/', rootHandler)
  .route('/', userProfilesHandler2)

export default app
`)
    })

    it('keeps the handlers of both files when run again', async () => {
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      await fill('src/handlers/user-profiles.ts', "'/user-profiles'", "(c) => c.text('kebab')")
      await fill('src/handlers/{user_profiles}.ts', "'/:user_profiles'", "(c) => c.text('snake')")
      await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
      expect(read('src/handlers/user-profiles.ts')).toBe(`import { Hono } from 'hono'

export const userProfilesHandler = new Hono().get('/user-profiles', (c) => c.text('kebab'))
`)
      expect(read('src/handlers/{user_profiles}.ts')).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const userProfilesHandler2 = new Hono().get(
  '/:user_profiles',
  sValidator('param', z.object({ user_profiles: z.string() })),
  (c) => c.text('snake'),
)
`)
    })
  })

  it('imports components of another package by its package name', async () => {
    await fsp.mkdir('apps/api', { recursive: true })
    await fsp.mkdir('packages/components', { recursive: true })
    await fsp.writeFile('apps/api/package.json', '{ "name": "api" }\n')
    await fsp.writeFile('packages/components/package.json', '{ "name": "@acme/components" }\n')
    const config = {
      input: 'openapi.yaml',
      schema: 'zod',
      output: 'apps/api/src/handlers',
      components: { output: 'packages/components/src/index.ts', package: '@acme/components' },
    } as const
    await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
    expect(read('apps/api/src/handlers/pets.ts').split('\n\n')[0]).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'
import { PetSchema } from '@acme/components'`)

    // The same layout without the package name has no way to write that import, and
    // nothing is written before that is known.
    await fsp.rm('apps', { recursive: true })
    await fsp.rm('packages/components/src', { recursive: true })
    const error = await Effect.runPromise(
      Effect.flip(
        Effect.provide(
          hono({ ...config, components: { output: config.components.output } }),
          NodeFileSystem.layer,
        ),
      ),
    )
    expect(error).toStrictEqual(
      new LayoutError({
        message:
          'handlers imports components.schemas from another package: set components.schemas.package to the name of the package packages/components/src/index.ts is written into.',
      }),
    )
    expect(list('.')).toStrictEqual([])
  })

  it.each([
    [
      'a parameter that names a schema',
      `  /pets:
    get:
      parameters:
        - $ref: '#/components/schemas/Limit'
      responses: { '200': { description: ok } }
components:
  schemas:
    Limit: { type: integer }`,
      'GET /pets: Not a Parameter Object: #/components/schemas/Limit',
    ],
    [
      'a request body that names itself',
      `  /pets:
    post:
      requestBody: { $ref: '#/components/requestBodies/Self' }
      responses: { '201': { description: created } }
components:
  requestBodies:
    Self: { $ref: '#/components/requestBodies/Self' }`,
      'POST /pets: Cyclic request body reference: #/components/requestBodies/Self -> #/components/requestBodies/Self',
    ],
    [
      'a response that names itself',
      `  /pets:
    get:
      responses: { '200': { $ref: '#/components/responses/Self' } }
components:
  responses:
    Self: { $ref: '#/components/responses/Self' }`,
      'GET /pets: Cyclic response reference: #/components/responses/Self -> #/components/responses/Self',
    ],
  ])(
    'stops at %s, which the route could not check, and writes nothing',
    async (_, paths, cause) => {
      await fsp.writeFile(
        'openapi.yaml',
        `openapi: 3.1.0\ninfo: { title: Pets, version: 1.0.0 }\npaths:\n${paths}\n`,
      )
      const error = await Effect.runPromise(
        Effect.flip(
          Effect.provide(hono({ input: 'openapi.yaml', schema: 'zod' }), NodeFileSystem.layer),
        ),
      )
      expect(error).toStrictEqual(
        new OpenAPIError({
          message: `${cause}. Point the $ref at the Object it stands for: written without it, the route would not check it.`,
        }),
      )
      expect(list('.')).toStrictEqual([])
    },
  )

  it.each([
    [
      'two JSON types, the string first',
      `'application/vnd.text+json': { schema: { type: string } }
          'application/vnd.count+json': { schema: { type: integer } }`,
      'application/vnd.text+json and application/vnd.count+json',
    ],
    [
      'two JSON types, the integer first',
      `'application/vnd.count+json': { schema: { type: integer } }
          'application/vnd.text+json': { schema: { type: string } }`,
      'application/vnd.count+json and application/vnd.text+json',
    ],
    [
      'two JSON types that differ only in a default',
      `'application/vnd.a+json': { schema: { type: object, properties: { n: { type: integer, default: 1 } } } }
          'application/vnd.b+json': { schema: { type: object, properties: { n: { type: integer } } } }`,
      'application/vnd.a+json and application/vnd.b+json',
    ],
    [
      'the two form encodings',
      `application/x-www-form-urlencoded: { schema: { type: object, properties: { a: { type: string } } } }
          multipart/form-data: { schema: { type: object, properties: { b: { type: string } } } }`,
      'application/x-www-form-urlencoded and multipart/form-data',
    ],
  ])(
    'stops at %s with different schemas, which one validator would check by one, and writes nothing',
    async (_, content, types) => {
      await fsp.writeFile(
        'openapi.yaml',
        `openapi: 3.1.0
info: { title: Items, version: '1' }
paths:
  /items:
    post:
      requestBody:
        required: true
        content:
          ${content}
      responses: { '204': { description: Done } }
`,
      )
      const error = await Effect.runPromise(
        Effect.flip(
          Effect.provide(hono({ input: 'openapi.yaml', schema: 'zod' }), NodeFileSystem.layer),
        ),
      )
      expect(error).toStrictEqual(
        new OpenAPIError({
          message: `POST /items: ${types} have different request body schemas. Hono validates every body of a validator target by one schema, so a request of one would be checked by the schema of another: give them one schema, or, for JSON, add application/json for the body to be validated by.`,
        }),
      )
      expect(list('.')).toStrictEqual([])
    },
  )

  it.each([
    [
      'two JSON types with one schema',
      `'application/vnd.text+json': { schema: { type: integer } }
          'application/vnd.count+json': { schema: { type: integer } }`,
      zodHandler("sValidator('json', z.int())"),
    ],
    [
      'two JSON types whose schemas differ only in their description',
      `'application/vnd.text+json': { schema: { type: integer, description: A } }
          'application/vnd.count+json': { schema: { description: B, type: integer } }`,
      `import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const itemsHandler = new Hono().post(
  '/items',
  sValidator('json', z.int().meta({ description: 'A' })),
  (c) => {},
)
`,
    ],
    [
      'two JSON types, one naming a component and one writing it in place',
      `'application/vnd.text+json': { schema: { $ref: '#/components/schemas/Count' } }
          'application/vnd.count+json': { schema: { type: integer } }`,
      `import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import { CountSchema } from '../components'

export const itemsHandler = new Hono().post('/items', sValidator('json', CountSchema), (c) => {})
`,
    ],
    [
      'two JSON types that list the same required properties in another order',
      `'application/vnd.a+json': { schema: { type: object, required: [a, b], properties: { a: { type: integer }, b: { type: integer } } } }
          'application/vnd.b+json': { schema: { type: object, required: [b, a], properties: { b: { type: integer }, a: { type: integer } } } }`,
      `import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const itemsHandler = new Hono().post(
  '/items',
  sValidator('json', z.object({ a: z.int(), b: z.int() })),
  (c) => {},
)
`,
    ],
    [
      'two JSON types, one naming a component that refers to itself and one writing it in place',
      `'application/vnd.a+json': { schema: { $ref: '#/components/schemas/Node' } }
          'application/vnd.b+json': { schema: { type: object, properties: { next: { $ref: '#/components/schemas/Node' } } } }`,
      `import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import { NodeSchema } from '../components'

export const itemsHandler = new Hono().post('/items', sValidator('json', NodeSchema), (c) => {})
`,
    ],
    [
      'two JSON types, one of the schema true and one of {}',
      `'application/vnd.a+json': { schema: true }
          'application/vnd.b+json': { schema: {} }`,
      zodHandler("sValidator('json', z.any())"),
    ],
    [
      'two JSON types beside application/json',
      `'application/vnd.text+json': { schema: { type: string } }
          'application/vnd.count+json': { schema: { type: boolean } }
          application/json: { schema: { type: integer } }`,
      zodHandler("sValidator('json', z.int())"),
    ],
  ])('validates a body of %s by that schema', async (_, content, handler) => {
    await fsp.writeFile(
      'openapi.yaml',
      `openapi: 3.1.0
info: { title: Items, version: '1' }
paths:
  /items:
    post:
      requestBody:
        required: true
        content:
          ${content}
      responses: { '204': { description: Done } }
components:
  schemas:
    Count: { type: integer }
    Node: { type: object, properties: { next: { $ref: '#/components/schemas/Node' } } }
`,
    )
    await Effect.runPromise(
      Effect.provide(hono({ input: 'openapi.yaml', schema: 'zod' }), NodeFileSystem.layer),
    )
    expect(read('src/handlers/items.ts')).toBe(handler)
  })

  it('stops at an operation the TypeSpec emitter refuses, and keeps the handler of its route', async () => {
    // The TypeSpec compiler finds `@typespec/http` from the directory of the program.
    fs.symlinkSync(path.join(cwd, 'node_modules'), 'node_modules', 'dir')
    const config = { input: 'main.tsp', schema: 'zod' } as const
    await fsp.writeFile('main.tsp', petsProgram('/pets'))
    await Effect.runPromise(Effect.provide(hono(config), NodeFileSystem.layer))
    await fill('src/handlers/pets.ts', "'/pets'", "(c) => c.json(['Milo'])")
    const implemented = read('src/handlers/pets.ts')

    // OpenAPI has no place for a query string in a path, so the emitter leaves the operation out
    // of the document it reports. Read as the document, the route would be gone, and its
    // handler file with it (nakita628/truth#656).
    await fsp.writeFile('main.tsp', petsProgram('/pets?active=yes'))
    const error = await Effect.runPromise(
      Effect.flip(Effect.provide(hono(config), NodeFileSystem.layer)),
    )
    expect(error).toStrictEqual(
      new OpenAPIError({
        message:
          'TypeSpec emit failed:\n@typespec/openapi3/path-query: OpenAPI does not allow paths containing a query string.',
      }),
    )
    expect(read('src/handlers/pets.ts')).toBe(implemented)
  })

  it('fails with OpenAPIError for a missing input and writes nothing', async () => {
    const error = await Effect.runPromise(
      Effect.flip(
        Effect.provide(hono({ input: 'missing.yaml', schema: 'zod' }), NodeFileSystem.layer),
      ),
    )
    expect(error._tag).toBe('OpenAPIError')
    expect(list('.')).toStrictEqual([])
  })

  it('formats with the config format block', async () => {
    await Effect.runPromise(
      Effect.provide(
        hono({ input: 'openapi.yaml', schema: 'zod', format: { semi: true } }),
        NodeFileSystem.layer,
      ),
    )
    expect(read('src/index.ts')).toBe(`import { Hono } from 'hono';
import { petsHandler, usersHandler } from './handlers';

const app = new Hono();

export const api = app.route('/', petsHandler).route('/', usersHandler);

export default app;
`)
  })
})

/** The zod handler file of a POST /items whose body is validated by `validator`. */
function zodHandler(validator: string) {
  return `import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const itemsHandler = new Hono().post('/items', ${validator}, (c) => {})
`
}

/** Writes the Items document of `document` to `openapi.yaml`. */
async function writeItems(document: string) {
  await fsp.writeFile(
    'openapi.yaml',
    `openapi: 3.1.0\ninfo: { title: Items, version: '1' }\n${document}\n`,
  )
}

/** The run of an `openapi: true` zod config over the Items document of `document`. */
async function generateItems(document: string) {
  await writeItems(document)
  return Effect.provide(
    hono({ input: 'openapi.yaml', schema: 'zod', openapi: true }),
    NodeFileSystem.layer,
  )
}

/** {@link generateItems}, run. */
async function runItems(document: string) {
  return Effect.runPromise(await generateItems(document))
}
