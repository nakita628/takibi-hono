import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'

import { runGenerator, runGeneratorError } from '../testing/index.js'
import { hono } from './index.js'
import { LayoutError } from './layout.js'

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
    await runGenerator(
      hono({ input: 'openapi.yaml', schema: 'zod', openapi: true, basePath: '/api' }),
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
    expect(read('src/handlers/index.ts')).toBe(`export * from './pets'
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
    await runGenerator(
      hono({
        input: 'openapi.yaml',
        schema: 'valibot',
        components: {
          schemas: { output: 'src/schemas', split: true, exportTypes: true },
          responses: { output: 'src/responses.ts' },
        },
      }),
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
    await runGenerator(hono(config))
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
    await fsp.writeFile('src/handlers/old.ts', 'export const oldHandler = 1\n')

    await runGenerator(hono(config))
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
      await runGenerator(hono(kebab))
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
      expect(read('src/index.ts')).toContain(
        "import { realTimeEventsHandler, userProfilesHandler } from './handlers'",
      )
    })

    it('keeps an implementation when it runs again', async () => {
      await runGenerator(hono(kebab))
      await implement('src/handlers/real-time-events.ts')
      await runGenerator(hono(kebab))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'real-time-events.ts',
        'user-profiles.ts',
      ])
      expect(read('src/handlers/real-time-events.ts')).toContain("(c) => c.text('live'))")
    })

    it('keeps the files of a project generated before kebab case', async () => {
      await writeLegacy(legacy)
      await implement('src/handlers/realtimeevents.ts')
      await runGenerator(hono(kebab))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'realtimeevents.ts',
        'user_profiles.ts',
      ])
      expect(read('src/handlers/realtimeevents.ts')).toContain("(c) => c.text('live'))")

      await fsp.rename('src/handlers/realtimeevents.ts', 'src/handlers/real-time-events.ts')
      await fsp.rename('src/handlers/user_profiles.ts', 'src/handlers/user-profiles.ts')
      await runGenerator(hono(kebab))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'real-time-events.ts',
        'user-profiles.ts',
      ])
      expect(read('src/handlers/real-time-events.ts')).toContain("(c) => c.text('live'))")
    })

    it('regenerates a file renamed by hand in place', async () => {
      await runGenerator(hono(kebab))
      await implement('src/handlers/real-time-events.ts')
      await fsp.rename('src/handlers/real-time-events.ts', 'src/handlers/realTimeEvents.ts')
      await runGenerator(hono(kebab))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'realTimeEvents.ts',
        'user-profiles.ts',
      ])
      expect(read('src/handlers/realTimeEvents.ts')).toContain("(c) => c.text('live'))")
      expect(read('src/handlers/realTimeEvents.ts')).toContain('export const realTimeEventsHandler')
      expect(read('src/handlers/index.ts')).toContain("export * from './realTimeEvents'")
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

      await runGenerator(hono(movedKebab))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'user-profiles.ts',
        'userprofiles.ts',
        '{org_id}.ts',
      ])
      const kebabFile = read('src/handlers/user-profiles.ts')
      expect(kebabFile).toContain("import { greet } from '../greet'")
      expect(kebabFile).toContain("const A = 'a'")
      expect(kebabFile).toContain("const C = 'c'")
      expect(kebabFile).toContain('(c) => c.text(greet(A))')
      expect(kebabFile).toContain("(c) => c.text('b')")
      expect(kebabFile).toContain('(c) => c.text(C)')
      expect(read('src/handlers/userprofiles.ts')).not.toContain("'/userProfiles'")
      expect(read('src/handlers/{org_id}.ts')).toContain("(c) => c.text('org')")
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

      await runGenerator(hono({ input: 'named.yaml', schema: 'zod' }))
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
      await runGenerator(hono(movedKebab))
      expect(list('src/handlers')).toContain('user_profiles.ts')
      const kebabFile = read('src/handlers/user-profiles.ts')
      expect(kebabFile).toContain('const LIMIT = 50')
      expect(kebabFile).not.toContain('const LIMIT = 10')
      expect(kebabFile).toContain("(c) => c.text('a')")
    })

    it('keeps the file a handler moves from while the file it moves to does not parse', async () => {
      await fsp.writeFile('moved.yaml', MOVED_SPEC)
      await writeLegacy(movedLegacy)
      await fill('src/handlers/user_profiles.ts', "'/user_profiles'", "(c) => c.text('a')")
      await fsp.writeFile(
        'src/handlers/user-profiles.ts',
        `${read('src/handlers/user-profiles.ts')}\nconst broken = (\n`,
      )
      await runGeneratorError(hono(movedKebab))
      expect(read('src/handlers/user_profiles.ts')).toContain("(c) => c.text('a')")
      expect(read('src/handlers/user-profiles.ts')).toContain('const broken = (')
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
      await runGenerator(hono({ input: 'root.yaml', schema: 'zod' }))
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
      await runGenerator(hono(slug))
      expect(list('src/handlers')).toStrictEqual([
        'index.ts',
        'users.ts',
        '{org_id}.ts',
        '{slug}.ts',
      ])
      expect(read('src/handlers/{org_id}.ts')).toContain("(c) => c.text('org')")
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
      await runGenerator(hono({ input: 'tenant.yaml', schema: 'zod' }))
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
      expect(read('src/index.ts')).toContain(`export const api = app
  .route('/', tenantHandler)
  .route('/', zebraHandler)
  .route('/', tenantHandler2)
  .route('/', orgHandler)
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
      await runGenerator(hono(index))
      await fill('src/handlers/__index.ts', "'/:index/docs'", "(c) => c.text('docs')")

      await runGenerator(hono(index))
      expect(list('src/handlers')).toStrictEqual(['__index.ts', 'index.ts', 'pets.ts'])
      expect(read('src/handlers/__index.ts')).toContain('export const indexHandler = new Hono()')
      expect(read('src/handlers/__index.ts')).toContain("(c) => c.text('docs')")
      expect(read('src/handlers/index.ts')).toBe(
        "export * from './pets'\nexport * from './__index'\n",
      )
      expect(read('src/index.ts')).toContain(
        "import { petsHandler, indexHandler } from './handlers'",
      )

      await runGenerator(hono(index))
      expect(list('src/handlers')).toStrictEqual(['__index.ts', 'index.ts', 'pets.ts'])
      expect(read('src/handlers/__index.ts')).toContain("(c) => c.text('docs')")
    })

    it('leaves the file of a reserved name to its group when a group of a like name is added', async () => {
      const index = { input: 'index.yaml', schema: 'zod' } as const
      await fsp.writeFile('index.yaml', indexSpec(['/index']))
      await runGenerator(hono(index))
      await fill('src/handlers/__index.ts', "'/index'", "(c) => c.text('index')")
      await fsp.writeFile('index.yaml', indexSpec(['/inDex', '/index']))
      await runGenerator(hono(index))
      expect(list('src/handlers')).toStrictEqual(['__index.ts', 'in-dex.ts', 'index.ts'])
      expect(read('src/handlers/__index.ts')).toContain("'/index', (c) => c.text('index')")
      expect(read('src/handlers/in-dex.ts')).toContain("'/inDex'")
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
      await runGenerator(hono({ input: 'hooks.yaml', schema: 'zod', openapi: true }))
      expect(list('src/handlers')).toStrictEqual([
        '__index.ts',
        '__webhooks.ts',
        'in-dex.ts',
        'index.ts',
        'webhooks.ts',
      ])
      expect(read('src/handlers/webhooks.ts')).toContain("'/newUser'")
      expect(read('src/handlers/__webhooks.ts')).toContain("'/webhooks'")
      expect(read('src/handlers/__index.ts')).toContain("'/index'")
      expect(read('src/handlers/in-dex.ts')).toContain("'/inDex'")
    })

    it('exports each group of a split app under its camelCase name', async () => {
      await runGenerator(
        hono({
          ...kebab,
          split: true,
          client: { output: 'src/client.ts', baseUrl: '/' },
          rpc: { output: 'src/rpc.ts' },
        }),
      )
      expect(read('src/client.ts')).toContain('export const realTimeEventsClient')
      expect(read('src/client.ts')).toContain('export const userProfilesClient')
      expect(read('src/rpc.ts')).toContain('realTimeEventsClient.realTimeEvents.$get')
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
      await runGenerator(hono({ input: 'doc.yaml', schema: 'zod' }))
      expect(list('src')).toStrictEqual(['index.ts'])
      expect(read('src/index.ts')).toBe(EMPTY_APP)
    })

    it('writes the webhooks of a document without paths, with hono-openapi', async () => {
      await fsp.writeFile('doc.yaml', WEBHOOKS)
      await runGenerator(hono({ input: 'doc.yaml', schema: 'zod', openapi: true }))
      expect(list('src')).toStrictEqual(['handlers/webhooks.ts', 'index.ts'])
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
      await runGenerator(
        hono({
          input: 'doc.yaml',
          schema: 'zod',
          split: true,
          client: { output: 'src/client.ts', baseUrl: '/' },
        }),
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
      ['layout: split', {}],
      ['layout: single', { layout: 'single' }],
    ] as const)('writes the app of defineHandler with no route (%s)', async (_, defineHandler) => {
      await fsp.writeFile('doc.yaml', EMPTY)
      await runGenerator(hono({ input: 'doc.yaml', schema: 'zod', defineHandler, split: true }))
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
      await runGenerator(
        hono({
          input: 'doc.yaml',
          schema: 'zod',
          client: { output: 'src/client.ts', baseUrl: '/' },
          rpc: { output: 'src/rpc.ts' },
        }),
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
      await runGenerator(hono({ input: 'same.yaml', schema: 'zod', openapi: true }))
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
      await runGenerator(hono(config))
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
      await runGenerator(hono(config))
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

    it('registers the route by its handler on the app of layout: single', async () => {
      await fsp.writeFile('quoted.yaml', QUOTED)
      await runGenerator(
        hono({ input: 'quoted.yaml', schema: 'zod', defineHandler: { layout: 'single' } }),
      )
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { getPackagesIdIdHandler } from './handlers'

export const app = new Hono()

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
      await runGenerator(hono(config))
      const file = 'src/handlers/api.ts'
      await fsp.writeFile(file, read(file).replace('(c) => {}', "(c) => c.text('kept')"))
      await runGenerator(hono(config))
      const lines = read(file).split('\n')
      expect(lines.slice(0, 4)).toStrictEqual([
        "import { Hono } from 'hono'",
        '',
        'export const apiHandler = new Hono()',
        "  .get('/api/r0', (c) => c.text('kept'))",
      ])
      expect(lines.length).toBe(2504)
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
      await runGenerator(
        hono({
          input: 'head.yaml',
          schema: 'zod',
          client: { output: 'src/client.ts', baseUrl: '/' },
          rpc: { output: 'src/rpc.ts' },
        }),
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
      await runGenerator(hono(config))
      expect(read('src/components/schemas/index.ts')).toBe("export * from './pet.ts'\n")
      expect(read('src/handlers/index.ts')).toBe(
        "export * from './pets.ts'\nexport * from './users.ts'\n",
      )
      expect(read('src/handlers/pets.ts')).toContain(
        "import { PetSchema } from '#/components/schemas/index.ts'",
      )
      expect(read('src/index.ts')).toContain(
        "import { petsHandler, usersHandler } from './handlers/index.ts'",
      )
      expect(read('src/lib/client.ts')).toContain("import type { api } from '../index.ts'")
      expect(read('src/lib/rpc.ts')).toContain("import { client } from '#/lib/client.ts'")
    })

    it('writes the same files when it runs again, and keeps a handler', async () => {
      await runGenerator(hono(config))
      await fsp.writeFile(
        'src/handlers/users.ts',
        read('src/handlers/users.ts').replace('(c) => {}', "(c) => c.req.valid('param').id"),
      )
      const files = ['src/index.ts', 'src/handlers/pets.ts', 'src/lib/rpc.ts']
      const before = files.map(read)
      await runGenerator(hono(config))
      expect(files.map(read)).toStrictEqual(before)
      expect(read('src/handlers/users.ts')).toContain("(c) => c.req.valid('param').id")
    })

    it('completes the imports of a project generated without the alias', async () => {
      const { pathAlias: _, ...relative } = config
      await runGenerator(hono(relative))
      expect(read('src/handlers/pets.ts')).toContain("from '../components/schemas'")
      await runGenerator(hono(config))
      expect(read('src/handlers/pets.ts')).toContain("from '#/components/schemas/index.ts'")
      expect(read('src/handlers/pets.ts')).not.toContain("from '../components/schemas'")
    })

    it('leaves the specifiers as they are under an alias of the tsconfig', async () => {
      await runGenerator(hono({ ...config, pathAlias: '@/' }))
      expect(read('src/handlers/pets.ts')).toContain("from '@/components/schemas'")
      expect(read('src/handlers/index.ts')).toBe(
        "export * from './pets'\nexport * from './users'\n",
      )
    })

    it('completes the imports of the one-file app of defineHandler, and of its client', async () => {
      await runGenerator(hono({ ...config, defineHandler: { output: 'src/index.ts' } }))
      expect(read('src/index.ts')).toContain(
        "import { PetSchema } from '#/components/schemas/index.ts'",
      )
      expect(read('src/lib/client.ts')).toContain("import type { api } from '../index.ts'")
      expect(fs.existsSync('src/handlers')).toBe(false)
    })

    it('completes the imports of the entry and the handler files of layout single', async () => {
      await runGenerator(hono({ ...config, defineHandler: { layout: 'single' } }))
      expect(read('src/index.ts')).toContain("} from './handlers/index.ts'")
      expect(read('src/handlers/pets.ts')).toContain(
        "import { PetSchema } from '#/components/schemas/index.ts'",
      )
      expect(read('src/lib/client.ts')).toContain("import type { api } from '../index.ts'")
    })

    it('completes the imports of the entry and the handler files of defineHandler: true', async () => {
      await runGenerator(hono({ ...config, defineHandler: true }))
      expect(read('src/index.ts')).toContain("} from './handlers/index.ts'")
      expect(read('src/handlers/index.ts')).toBe(
        "export * from './pets.ts'\nexport * from './users.ts'\n",
      )
      expect(read('src/handlers/pets.ts')).toContain(
        "import { PetSchema } from '#/components/schemas/index.ts'",
      )
    })
  })

  describe('defineHandler: true', () => {
    const config = {
      input: 'slugs.yaml',
      schema: 'zod',
      defineHandler: true,
      basePath: '/api',
    } as const

    beforeEach(async () => {
      await fsp.writeFile(
        'slugs.yaml',
        `openapi: 3.1.0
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
`,
      )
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
      await runGenerator(hono(config))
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
      await runGenerator(hono(config))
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
      await runGenerator(hono(config))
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

    it('exports a group per handler file under split', async () => {
      await runGenerator(hono({ ...config, split: true }))
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { petsHandler, slugHandler } from './handlers'

export const app = new Hono().basePath('/api')

export const pets = app.route('/', petsHandler)

export const slug = app.route('/', slugHandler)

export default app
`)
    })

    it('keeps what the user chained on api beside the mounts', async () => {
      await runGenerator(hono(config))
      await fsp.writeFile(
        'src/index.ts',
        read('src/index.ts').replace(
          '\n\nexport default app',
          "\n  .notFound((c) => c.text('nothing here', 404))\n\nexport default app",
        ),
      )
      await runGenerator(hono(config))
      expect(read('src/index.ts')).toContain(".notFound((c) => c.text('nothing here', 404))")
      expect(read('src/index.ts')).toContain(".route('/', petsHandler)")
    })

    it('writes the same app under layout split, the name of the default', async () => {
      await runGenerator(hono({ ...config, defineHandler: { layout: 'split' } }))
      expect(read('src/handlers/pets.ts')).toBe(PETS)
      expect(read('src/index.ts')).toBe(ENTRY)
    })

    it('creates the client with the type of api', async () => {
      await runGenerator(hono({ ...config, client: { output: 'src/client.ts', baseUrl: '/' } }))
      expect(read('src/client.ts')).toContain("import type { api } from '.'")
    })
  })

  describe("defineHandler: { layout: 'single' }", () => {
    const config = {
      input: 'slugs.yaml',
      schema: 'zod',
      defineHandler: { layout: 'single' },
      basePath: '/api',
    } as const

    beforeEach(async () => {
      await fsp.writeFile(
        'slugs.yaml',
        `openapi: 3.1.0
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
`,
      )
    })

    const PETS = `import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '../components'

export const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(async (c) => {})

export const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})
`

    const ENTRY = `import { Hono } from 'hono'
import { getPetsHandler, postPetsHandler, getSlugHandler } from './handlers'

export const app = new Hono().basePath('/api')

export const api = app
  .get('/pets', getPetsHandler)
  .post('/pets', postPetsHandler)
  .get('/:slug', getSlugHandler)

export default app
`

    it('writes the one Hono instance in the entry, every route registered on it, and the handlers each handler file exports', async () => {
      await runGenerator(hono(config))
      expect(list('src')).toStrictEqual([
        'components/index.ts',
        'handlers/index.ts',
        'handlers/pets.ts',
        'handlers/slug.ts',
        'index.ts',
      ])
      expect(read('src/index.ts')).toBe(ENTRY)
      expect(read('src/handlers/index.ts')).toBe("export * from './slug'\nexport * from './pets'\n")
      expect(read('src/handlers/pets.ts')).toBe(PETS)
      expect(read('src/handlers/slug.ts')).toBe(`import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const getSlugHandler = defineHandler({ param: z.object({ slug: z.string() }) })(async (
  c,
  { param },
) => {})
`)
    })

    it('writes the same files when it runs again', async () => {
      await runGenerator(hono(config))
      await runGenerator(hono(config))
      expect(read('src/index.ts')).toBe(ENTRY)
      expect(read('src/handlers/pets.ts')).toBe(PETS)
    })

    const SPLIT_ENTRY = `import { Hono } from 'hono'
import { getPetsHandler, postPetsHandler, getSlugHandler } from './handlers'

export const app = new Hono().basePath('/api')

export const pets = app.get('/pets', getPetsHandler).post('/pets', postPetsHandler)

export const slug = app.get('/:slug', getSlugHandler)

export default app
`

    it('chains the routes of each group on the one instance with split, and writes a client per group', async () => {
      await runGenerator(
        hono({ ...config, split: true, client: { output: 'src/client.ts', baseUrl: '/' } }),
      )
      expect(read('src/index.ts')).toBe(SPLIT_ENTRY)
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

    it('moves an app between api and groups with the middleware of the user where it was', async () => {
      await runGenerator(hono(config))
      const edited = `${ENTRY.replace(
        '\nexport const api = app\n',
        '\napp.use(logger())\n\nexport const api = app\n  .use(first)\n',
      ).replace(
        "  .get('/:slug', getSlugHandler)",
        "  .use(late)\n  .get('/:slug', getSlugHandler)\n  .notFound(missing)",
      )}\nexport const port = 3000\n`
      await fsp.writeFile('src/index.ts', edited)
      await runGenerator(hono({ ...config, split: true }))
      expect(read('src/index.ts')).toBe(`import { Hono } from 'hono'
import { getPetsHandler, postPetsHandler, getSlugHandler } from './handlers'

export const app = new Hono().basePath('/api')

app.use(logger())

export const pets = app.use(first).get('/pets', getPetsHandler).post('/pets', postPetsHandler)

export const slug = app.use(late).get('/:slug', getSlugHandler).notFound(missing)

export default app

export const port = 3000
`)
      await runGenerator(hono(config))
      expect(read('src/index.ts')).toBe(edited)
    })

    it('keeps what each handler is given, under the options the document has now', async () => {
      await runGenerator(hono(config))
      await fsp.writeFile(
        'src/handlers/pets.ts',
        PETS.replace(
          "import { PetSchema } from '../components'\n",
          "import { PetSchema } from '../components'\nimport { auth } from '../auth'\n\nconst loader = defineHandler(() => [])\n",
        )
          .replace('(async (c) => {})', '(auth, () => [])')
          .replace(
            'export const postPetsHandler',
            '/** Adds a pet. */\nexport const postPetsHandler',
          )
          .replace('(async (c, { json }) => {})', '((c, { json }) => json)'),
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
      await runGenerator(hono(config))
      expect(read('src/handlers/pets.ts')).toBe(`import { defineHandler } from 'hono/handler'
import * as z from 'zod'
import { PetSchema } from '../components'
import { auth } from '../auth'

const loader = defineHandler(() => [])

export const getPetsHandler = defineHandler({ response: z.array(PetSchema) })(auth, () => [])

/** Adds a pet. */
export const postPetsHandler = defineHandler({ json: PetSchema, response: PetSchema })(
  (c, { json }) => json,
)
`)
    })

    it('keeps the middleware of the app and of a route in the entry, and the code beside the app', async () => {
      await runGenerator(hono(config))
      const withMiddleware = ENTRY.replace(
        "import { Hono } from 'hono'\n",
        "import { Hono } from 'hono'\nimport { logger } from 'hono/logger'\n",
      )
        .replace(
          "new Hono().basePath('/api')\n",
          "new Hono<{ Variables: { user: string } }>().basePath('/api')\n\napp.use(logger())\n",
        )
        .replace("  .post('/pets', postPetsHandler)", "  .post('/pets', logger(), postPetsHandler)")
        .replace(
          "  .get('/:slug', getSlugHandler)\n",
          "  .get('/:slug', getSlugHandler)\n  .notFound((c) => c.text('nothing here', 404))\n",
        )
      const edited = `${withMiddleware}\nexport const port = 3000\n`
      await fsp.writeFile('src/index.ts', edited)
      await runGenerator(hono(config))
      expect(read('src/index.ts')).toBe(
        edited
          .replace("import { logger } from 'hono/logger'\n", '')
          .replace(
            "} from './handlers'\n",
            "} from './handlers'\nimport { logger } from 'hono/logger'\n",
          ),
      )
    })

    it('takes over an entry that mounted a Hono instance per handler file, and the handlers of those files', async () => {
      await runGenerator(hono(config))
      await fsp.writeFile(
        'src/index.ts',
        `import { Hono } from 'hono'
import { petsHandler, slugHandler } from './handlers'

const app = new Hono().basePath('/api')

export const api = app.route('/', petsHandler).route('/', slugHandler)

export default app
`,
      )
      await fsp.writeFile(
        'src/handlers/pets.ts',
        `import { Hono } from 'hono'
import { getPetsHandler, postPetsHandler } from '../routes'

export const petsHandler = new Hono()
  .get('/pets', getPetsHandler(async () => []))
  .post('/pets', postPetsHandler(async (c, { json }) => {}))
`,
      )
      await runGenerator(hono(config))
      expect(read('src/index.ts')).toBe(ENTRY)
      expect(read('src/handlers/pets.ts')).toBe(
        PETS.replace('(async (c) => {})', '(async () => [])'),
      )
    })

    it('drops the route and the handler of an operation the document no longer has', async () => {
      await runGenerator(hono(config))
      await fsp.writeFile(
        'slugs.yaml',
        read('slugs.yaml').replace(/ {4}post:[\s\S]*? {4}head:/u, '    head:'),
      )
      await runGenerator(hono(config))
      expect(read('src/index.ts')).not.toContain('postPetsHandler')
      expect(read('src/handlers/pets.ts')).not.toContain('postPetsHandler')
    })

    it('creates the client with the type of api, the routes of the one app', async () => {
      await runGenerator(hono({ ...config, client: { output: 'src/client.ts', baseUrl: '/' } }))
      expect(read('src/client.ts')).toContain("import type { api } from '.'")
    })
  })

  describe('the one-shot app, in one file', () => {
    const config = {
      input: 'slugs.yaml',
      schema: 'zod',
      defineHandler: { output: 'src/index.ts' },
    } as const

    beforeEach(async () => {
      await fsp.writeFile(
        'slugs.yaml',
        `openapi: 3.1.0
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
`,
      )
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
      await runGenerator(hono(config))
      expect(list('src')).toStrictEqual(['index.ts'])
      expect(read('src/index.ts')).toBe(APP)
    })

    it('keeps the handlers, the middleware and the code of the user when it runs again', async () => {
      await runGenerator(hono(config))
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
      await runGenerator(hono(config))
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
      await runGenerator(hono(config))
      await fsp.writeFile(
        'src/index.ts',
        APP.replace('(async (c) => {})\n', '(() => [])\n').replace(
          '\nexport default app',
          "  .notFound((c) => c.text('nothing here', 404))\n\nexport default app",
        ),
      )
      await runGenerator(hono({ ...config, split: true }))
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
      await runGenerator(hono(config))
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
      await runGenerator(hono(config))
      expect(read('src/index.ts')).toContain(
        `const postPetsHandler = defineHandler({ json: PetSchema, response: PetSchema })(
  (c, { json }) => json,
)`,
      )
    })

    it('drops the route of an operation the document no longer has', async () => {
      await runGenerator(hono(config))
      await fsp.writeFile(
        'slugs.yaml',
        read('slugs.yaml').replace(/ {2}\/\{slug\}:[\s\S]*? {2}\/pets:/u, '  /pets:'),
      )
      await runGenerator(hono(config))
      expect(read('src/index.ts')).not.toContain("'/:slug'")
      expect(read('src/index.ts')).not.toContain('getSlugHandler')
    })

    it('leaves a handler of the user registered in place of the declared one, without the declaration', async () => {
      await runGenerator(hono(config))
      await fsp.writeFile(
        'src/index.ts',
        APP.replace("  .get('/:slug', getSlugHandler)", "  .get('/:slug', showSlug)").replace(
          'export const app = new Hono()\n',
          "import { showSlug } from './slug'\n\nexport const app = new Hono()\n",
        ),
      )
      await runGenerator(hono(config))
      expect(read('src/index.ts')).toContain("  .get('/:slug', showSlug)")
      expect(read('src/index.ts')).not.toContain('getSlugHandler')
    })

    it('declares the handler an app written before had in its route, with what it was given', async () => {
      await runGenerator(hono(config))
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
      await runGenerator(hono(config))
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
      await runGenerator(hono({ ...config, components: { output: 'src/components.ts' } }))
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
      await runGenerator(hono({ ...config, client: { output: 'src/client.ts', baseUrl: '/' } }))
      expect(read('src/client.ts')).toContain("import type { api } from '.'")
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
      await runGenerator(hono(config))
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
      await runGenerator(hono(config))
      await fill('src/handlers/user-profiles.ts', "'/user-profiles'", "(c) => c.text('kebab')")
      await fill('src/handlers/{user_profiles}.ts', "'/:user_profiles'", "(c) => c.text('snake')")
      await runGenerator(hono(config))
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
    await runGenerator(hono(config))
    expect(read('apps/api/src/handlers/pets.ts').split('\n\n')[0]).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'
import { PetSchema } from '@acme/components'`)

    // The same layout without the package name has no way to write that import, and
    // nothing is written before that is known.
    await fsp.rm('apps', { recursive: true })
    await fsp.rm('packages/components/src', { recursive: true })
    const error = await runGeneratorError(
      hono({ ...config, components: { output: config.components.output } }),
    )
    expect(error).toStrictEqual(
      new LayoutError({
        message:
          'handlers imports components.schemas from another package: set components.schemas.package to the name of the package packages/components/src/index.ts is written into.',
      }),
    )
    expect(list('.')).toStrictEqual([])
  })

  it('fails with OpenAPIError for a missing input and writes nothing', async () => {
    const error = await runGeneratorError(hono({ input: 'missing.yaml', schema: 'zod' }))
    expect(error._tag).toBe('OpenAPIError')
    expect(list('.')).toStrictEqual([])
  })

  it('formats with the config format block', async () => {
    await runGenerator(hono({ input: 'openapi.yaml', schema: 'zod', format: { semi: true } }))
    expect(read('src/index.ts')).toBe(`import { Hono } from 'hono';
import { petsHandler, usersHandler } from './handlers';

const app = new Hono();

export const api = app.route('/', petsHandler).route('/', usersHandler);

export default app;
`)
  })
})
