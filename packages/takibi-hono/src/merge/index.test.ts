import { describe, expect, it } from 'vite-plus/test'

import {
  chainedCalls,
  handlerRouteKeys,
  isCarriedWhole,
  mergeAppFile,
  mergeBarrelFile,
  mergeHandlerFile,
  mergeInlineAppFile,
  mergeRouteBodies,
  registeredHandlers,
  writtenHandlers,
} from './index.js'

describe('mergeHandlerFile', () => {
  it('preserves handler body while updating route metadata', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      '',
      'export const usersHandler = new Hono().get(',
      "  '/users',",
      "  describeRoute({ summary: 'Old' }),",
      '  (c) => { return c.json({ users: [] }) },',
      ')',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      '',
      'export const usersHandler = new Hono().get(',
      "  '/users',",
      "  describeRoute({ summary: 'Updated' }),",
      '  (c) => {},',
      ')',
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        "import { describeRoute } from 'hono-openapi'",
        '',
        'export const usersHandler = new Hono().get(',
        "  '/users',",
        "  describeRoute({ summary: 'Updated' }),",
        '  (c) => { return c.json({ users: [] }) },',
        ')',
        '',
      ].join('\n'),
    )
  })

  it("keeps the user's relative import a handler body uses, and drops a stale one", () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { OldSchema } from '../old-components'",
      "import { store } from '../store'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => c.json(store.users()))",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { UserSchema } from '../components'",
      '',
      "export const usersHandler = new Hono().get('/users', validator('json', UserSchema), (c) => {})",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { UserSchema } from '../components'",
        "import { store } from '../store'",
        '',
        "export const usersHandler = new Hono().get('/users', validator('json', UserSchema), (c) => c.json(store.users()))",
        '',
      ].join('\n'),
    )
  })

  it('drops a relative import whose names the generator imports from elsewhere now', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { UserSchema } from '../schemas'",
      '',
      "export const usersHandler = new Hono().get('/users', validator('json', UserSchema), (c) => {})",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { UserSchema } from '../components'",
      '',
      "export const usersHandler = new Hono().get('/users', validator('json', UserSchema), (c) => {})",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(generated)
  })

  it('keeps stub when existing has no implementation', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', describeRoute({ summary: 'List' }), (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        "export const usersHandler = new Hono().get('/users', describeRoute({ summary: 'List' }), (c) => {})",
        '',
      ].join('\n'),
    )
  })

  it('adds new handler from generated', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'export const usersHandler = new Hono().get(',
      "  '/users',",
      '  (c) => c.json([]),',
      ')',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      'export const usersHandler = new Hono().get(',
      "  '/users',",
      '  (c) => {},',
      ')',
      '',
      'export const postsHandler = new Hono().get(',
      "  '/posts',",
      '  (c) => {},',
      ')',
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        'export const usersHandler = new Hono().get(',
        "  '/users',",
        '  (c) => c.json([]),',
        ')',
        '',
        'export const postsHandler = new Hono().get(',
        "  '/posts',",
        '  (c) => {},',
        ')',
        '',
      ].join('\n'),
    )
  })

  it('removes handler deleted from spec', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => c.json([]))",
      '',
      "export const deletedHandler = new Hono().get('/deleted', (c) => c.json({}))",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        "export const usersHandler = new Hono().get('/users', (c) => c.json([]))",
        '',
      ].join('\n'),
    )
  })

  it('preserves user-added imports', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { db } from 'drizzle-orm'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        "import { db } from 'drizzle-orm'",
        '',
        "export const usersHandler = new Hono().get('/users', (c) => {})",
        '',
      ].join('\n'),
    )
  })

  it('does not duplicate @hono/standard-validator import on merge', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { sValidator } from '@hono/standard-validator'",
      "import * as z from 'zod'",
      '',
      "export const usersHandler = new Hono().get('/users', sValidator('param', z.object({ id: z.string() })), (c) => c.json([]))",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { sValidator } from '@hono/standard-validator'",
      "import * as z from 'zod'",
      '',
      "export const usersHandler = new Hono().get('/users', sValidator('param', z.object({ id: z.string() })), (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        "import { sValidator } from '@hono/standard-validator'",
        "import * as z from 'zod'",
        '',
        "export const usersHandler = new Hono().get('/users', sValidator('param', z.object({ id: z.string() })), (c) => c.json([]))",
        '',
      ].join('\n'),
    )
  })

  it('preserves non-handler code', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'const PAGE_SIZE = 20',
      '',
      "export const usersHandler = new Hono().get('/users', (c) => c.json([]))",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        'const PAGE_SIZE = 20',
        '',
        "export const usersHandler = new Hono().get('/users', (c) => c.json([]))",
        '',
      ].join('\n'),
    )
  })
  it('preserves JSDoc comments before routes', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'export const petsHandler = new Hono()',
      '  /** @summary List pets */',
      "  .get('/pets', (c) => c.json([]))",
      '  /** @summary Create pet */',
      "  .post('/pets', (c) => c.json({}))",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {}).post('/pets', (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        'export const petsHandler = new Hono()',
        '  /** @summary List pets */',
        "  .get('/pets', (c) => c.json([]))",
        '  /** @summary Create pet */',
        "  .post('/pets', (c) => c.json({}))",
        '',
      ].join('\n'),
    )
  })

  it('preserves user-written (c) => { return } body across merge (not in STUBS)', () => {
    // STUBS only contains the canonical generated stub `(c)=>{}`. Anything else
    // — including `(c) => { return }` — counts as user code and is preserved.
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => { return })",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      '',
      "export const usersHandler = new Hono().get('/users', describeRoute({ summary: 'List' }), (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        "import { describeRoute } from 'hono-openapi'",
        '',
        "export const usersHandler = new Hono().get('/users', describeRoute({ summary: 'List' }), (c) => { return })",
        '',
      ].join('\n'),
    )
  })

  it('handles simultaneous handler removal and addition', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => c.json({ users: [] }))",
      '',
      "export const oldHandler = new Hono().get('/old', (c) => c.json({ old: true }))",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
      "export const newHandler = new Hono().post('/new', (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        "export const usersHandler = new Hono().get('/users', (c) => c.json({ users: [] }))",
        '',
        "export const newHandler = new Hono().post('/new', (c) => {})",
        '',
      ].join('\n'),
    )
  })

  it('preserves non-handler code that appears after handlers', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => c.json([]))",
      '',
      'function formatResponse(data: unknown) { return data }',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        'function formatResponse(data: unknown) { return data }',
        '',
        "export const usersHandler = new Hono().get('/users', (c) => c.json([]))",
        '',
      ].join('\n'),
    )
  })

  it('preserves component import from relative path', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { UserSchema } from '../components'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => c.json([]))",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    // Relative imports are in handlerImportSources filter (startsWith '.'), so they are NOT user imports
    // The mergeImports function filters out relative path imports as managed imports
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        "export const usersHandler = new Hono().get('/users', (c) => c.json([]))",
        '',
      ].join('\n'),
    )
  })

  it('preserves multi-line JSDoc comments before routes', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'export const petsHandler = new Hono()',
      '  /**',
      '   * @summary List all pets',
      '   * @description Returns paginated list',
      '   */',
      "  .get('/pets', (c) => {",
      '    return c.json({ pets: [] })',
      '  })',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        'export const petsHandler = new Hono()',
        '  /**',
        '   * @summary List all pets',
        '   * @description Returns paginated list',
        '   */',
        "  .get('/pets', (c) => {",
        '    return c.json({ pets: [] })',
        '  })',
        '',
      ].join('\n'),
    )
  })

  it('does not duplicate custom import path on regeneration', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      "import { CreatePetSchema, PetSchema } from '@/components'",
      '',
      "export const petsHandler = new Hono().get('/pets', describeRoute({ summary: 'List' }), (c) => c.json([]))",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      "import { CreatePetSchema, PetSchema } from '@/components'",
      '',
      "export const petsHandler = new Hono().get('/pets', describeRoute({ summary: 'List' }), (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    // @/components should appear exactly once, not duplicated
    const importCount = (result.match(/@\/components/gu) ?? []).length
    expect(importCount).toBe(1)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        "import { describeRoute } from 'hono-openapi'",
        "import { CreatePetSchema, PetSchema } from '@/components'",
        '',
        "export const petsHandler = new Hono().get('/pets', describeRoute({ summary: 'List' }), (c) => c.json([]))",
        '',
      ].join('\n'),
    )
  })

  it('does not duplicate @/components import with schemas config', () => {
    // Exact scenario: config has schemas.import = '@/components'
    // Handler file already exists with @/components import
    // Regeneration should NOT produce duplicate imports
    const existing = [
      "import{Hono}from'hono'",
      "import{z}from'zod'",
      "import{CreatePetSchema,PetSchema}from'@/components'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>c.json({pets:[]}))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{z}from'zod'",
      "import{CreatePetSchema,PetSchema}from'@/components'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    const importLines = result.split('\n').filter((l) => l.includes('@/components'))
    expect(importLines).toHaveLength(1)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        "import{z}from'zod'",
        "import{CreatePetSchema,PetSchema}from'@/components'",
        '',
        "export const petsHandler=new Hono().get('/pets',(c)=>c.json({pets:[]}))",
        '',
      ].join('\n'),
    )
  })

  it('does not duplicate when import is removed and regenerated', () => {
    // User deleted the import line manually, then regeneration adds it back
    const existing = [
      "import{Hono}from'hono'",
      "import{z}from'zod'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>c.json({pets:[]}))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{z}from'zod'",
      "import{CreatePetSchema,PetSchema}from'@/components'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        "import{z}from'zod'",
        "import{CreatePetSchema,PetSchema}from'@/components'",
        '',
        "export const petsHandler=new Hono().get('/pets',(c)=>c.json({pets:[]}))",
        '',
      ].join('\n'),
    )
  })

  it('replaces relative import with custom import path on config change', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { PetSchema } from '../components'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => c.json([]))",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { PetSchema } from '@/components'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        "import { PetSchema } from '@/components'",
        '',
        "export const petsHandler = new Hono().get('/pets', (c) => c.json([]))",
        '',
      ].join('\n'),
    )
  })

  it('drops stale custom import when config import is removed', () => {
    // Step 1: config had import:'@/components' → handler has @/components
    // Step 2: user removes import from config → generated uses relative '../components'
    // Existing @/components must NOT be preserved as "user import"
    const existing = [
      "import{Hono}from'hono'",
      "import{CreatePetSchema,PetSchema}from'@/components'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>c.json({pets:[]}))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{CreatePetSchema,PetSchema}from'../components'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>{})",
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import{Hono}from'hono'",
        "import{CreatePetSchema,PetSchema}from'../components'",
        '',
        "export const petsHandler=new Hono().get('/pets',(c)=>c.json({pets:[]}))",
        '',
      ].join('\n'),
    )
  })

  it('preserves genuine user imports when component import path changes', () => {
    // User has a real custom import (e.g. db library) that should be kept
    const existing = [
      "import{Hono}from'hono'",
      "import{PetSchema}from'@/components'",
      "import{db}from'drizzle-orm'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>c.json([]))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{PetSchema}from'../components'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        "import{PetSchema}from'../components'",
        "import{db}from'drizzle-orm'",
        '',
        "export const petsHandler=new Hono().get('/pets',(c)=>c.json([]))",
        '',
      ].join('\n'),
    )
  })

  it('switches from @packages/schemas to @/components on config change', () => {
    const existing = [
      "import{Hono}from'hono'",
      "import{PetSchema}from'@packages/schemas'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>c.json([]))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{PetSchema}from'@/components'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        "import{PetSchema}from'@/components'",
        '',
        "export const petsHandler=new Hono().get('/pets',(c)=>c.json([]))",
        '',
      ].join('\n'),
    )
  })

  it('preserves user import with different named exports from component', () => {
    // User has import with unique names not in generated → keep it
    const existing = [
      "import{Hono}from'hono'",
      "import{PetSchema}from'@/components'",
      "import{logger}from'@/utils'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>c.json([]))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{PetSchema}from'../components'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        "import{PetSchema}from'../components'",
        "import{logger}from'@/utils'",
        '',
        "export const petsHandler=new Hono().get('/pets',(c)=>c.json([]))",
        '',
      ].join('\n'),
    )
  })

  it('handles multiple HTTP methods with preserved bodies', () => {
    const existing = [
      "import{Hono}from'hono'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>c.json({pets:[]})).post('/pets',(c)=>c.json({id:1}))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>{}).post('/pets',(c)=>{}).delete('/pets/:id',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        '',
        "export const petsHandler=new Hono().get('/pets',(c)=>c.json({pets:[]})).post('/pets',(c)=>c.json({id:1})).delete('/pets/:id',(c)=>{})",
        '',
      ].join('\n'),
    )
  })

  it('merges handler file with no existing imports', () => {
    const existing = [
      "export const __rootHandler=new Hono().get('/',(c)=>c.text('hello'))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      '',
      "export const __rootHandler=new Hono().get('/',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        '',
        "export const __rootHandler=new Hono().get('/',(c)=>c.text('hello'))",
        '',
      ].join('\n'),
    )
  })

  it('handles valibot imports without duplication', () => {
    const existing = [
      "import{Hono}from'hono'",
      "import{sValidator}from'@hono/standard-validator'",
      "import*as v from'valibot'",
      "import{PetSchema}from'@/components'",
      '',
      "export const petsHandler=new Hono().get('/pets',sValidator('query',v.object({limit:v.number()})),(c)=>c.json([]))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{sValidator}from'@hono/standard-validator'",
      "import*as v from'valibot'",
      "import{PetSchema}from'@/components'",
      '',
      "export const petsHandler=new Hono().get('/pets',sValidator('query',v.object({limit:v.number()})),(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        "import{sValidator}from'@hono/standard-validator'",
        "import*as v from'valibot'",
        "import{PetSchema}from'@/components'",
        '',
        "export const petsHandler=new Hono().get('/pets',sValidator('query',v.object({limit:v.number()})),(c)=>c.json([]))",
        '',
      ].join('\n'),
    )
  })

  it('fresh generation identical to existing produces same output', () => {
    const code = [
      "import{Hono}from'hono'",
      "import{PetSchema}from'@/components'",
      '',
      "export const petsHandler=new Hono().get('/pets',(c)=>c.json([]))",
      '',
    ].join('\n')

    const result = mergeHandlerFile(code, code)
    expect(result).toBe(code)
  })

  it('keeps a route of the user’s whose path is no string literal', () => {
    const existing = [
      "import{Hono}from'hono'",
      '',
      "const PATH = '/users'",
      'export const usersHandler=new Hono().get(PATH,(c)=>c.json([]))',
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      '',
      "export const usersHandler=new Hono().get('/users',(c)=>{})",
      '',
    ].join('\n')

    // The generator writes every path as a literal, so that the call is the user's. It names no
    // route of the document: that one is a stub, behind the call, which answers first.
    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import{Hono}from'hono'",
        '',
        "const PATH = '/users'",
        '',
        "export const usersHandler=new Hono().get(PATH,(c)=>c.json([])).get('/users',(c)=>{})",
        '',
      ].join('\n'),
    )
  })

  it('keeps a call of the user’s that is given no path', () => {
    const existing = [
      "import{Hono}from'hono'",
      '',
      'export const appHandler=new Hono().get((c)=>c.json([]))',
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      '',
      "export const appHandler=new Hono().get('/items',(c)=>{})",
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import{Hono}from'hono'",
        '',
        "export const appHandler=new Hono().get((c)=>c.json([])).get('/items',(c)=>{})",
        '',
      ].join('\n'),
    )
  })

  it('handles chained method calls with same method name at different positions', () => {
    const existing = [
      "import{Hono}from'hono'",
      '',
      "export const apiHandler=new Hono().get('/a',(c)=>c.json({a:1})).get('/b',(c)=>c.json({b:2}))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      '',
      "export const apiHandler=new Hono().get('/a',(c)=>{}).get('/b',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        '',
        "export const apiHandler=new Hono().get('/a',(c)=>c.json({a:1})).get('/b',(c)=>c.json({b:2}))",
        '',
      ].join('\n'),
    )
  })

  it('handles code with non-route method calls (e.g. use, on)', () => {
    const existing = [
      "import{Hono}from'hono'",
      '',
      "export const appHandler=new Hono().get('/health',(c)=>c.json({ok:true}))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      '',
      "export const appHandler=new Hono().get('/health',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        '',
        "export const appHandler=new Hono().get('/health',(c)=>c.json({ok:true}))",
        '',
      ].join('\n'),
    )
  })

  it('preserves options and head HTTP methods', () => {
    const existing = [
      "import{Hono}from'hono'",
      '',
      "export const corsHandler=new Hono().options('/cors',(c)=>c.text('')).on('HEAD','/ping',(c)=>c.body(null))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      '',
      "export const corsHandler=new Hono().options('/cors',(c)=>{}).on('HEAD','/ping',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        '',
        "export const corsHandler=new Hono().options('/cors',(c)=>c.text('')).on('HEAD','/ping',(c)=>c.body(null))",
        '',
      ].join('\n'),
    )
  })

  it('handles empty existing code', () => {
    const existing = ''
    const generated = [
      "import{Hono}from'hono'",
      '',
      "export const usersHandler=new Hono().get('/users',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(generated)
  })

  it('handles put, patch, delete methods', () => {
    const existing = [
      "import{Hono}from'hono'",
      '',
      "export const itemsHandler=new Hono().put('/items/:id',(c)=>c.json({updated:true})).patch('/items/:id',(c)=>c.json({patched:true})).delete('/items/:id',(c)=>c.json({deleted:true}))",
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      '',
      "export const itemsHandler=new Hono().put('/items/:id',(c)=>{}).patch('/items/:id',(c)=>{}).delete('/items/:id',(c)=>{})",
      '',
    ].join('\n')

    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(existing)
  })
})

/** An app entry of one handler file, with `routes` as the exports the generator owns. */
function entry(routes: readonly string[]) {
  return [
    "import { Hono } from 'hono'",
    "import { petsHandler } from './handlers'",
    '',
    'const app = new Hono()',
    '',
    ...routes,
    '',
    'export default app',
    '',
  ].join('\n')
}

describe('mergeAppFile', () => {
  const api = "export const api = app.route('/', petsHandler)"
  const appType = 'export type AppType = typeof api'
  const group = "export const pets = app.route('/', petsHandler)"

  it('takes away the AppType an entry written before has: the client is typed by api', () => {
    expect(mergeAppFile(entry([api, '', appType]), entry([api]))).toBe(entry([api]))
  })

  it('swaps api for the groups of a split app, and back', () => {
    expect(mergeAppFile(entry([api, '', appType]), entry([group]))).toBe(entry([group]))
    expect(mergeAppFile(entry([group]), entry([api]))).toBe(entry([api]))
  })

  it("replaces the groups of a split app, keeping middleware and the user's own exports", () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { cors } from 'hono/cors'",
      "import { petsHandler, usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      'app.use(cors())',
      '',
      "export const pets = app.route('/', petsHandler)",
      '',
      "export const users = app.route('/', usersHandler)",
      '',
      'export type Users = typeof users',
      '',
      'export default app',
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { ordersHandler, petsHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const orders = app.route('/', ordersHandler)",
      '',
      "export const pets = app.route('/', petsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeAppFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { ordersHandler, petsHandler } from './handlers'",
        "import { cors } from 'hono/cors'",
        '',
        'const app = new Hono()',
        'app.use(cors())',
        '',
        "export const orders = app.route('/', ordersHandler)",
        '',
        "export const pets = app.route('/', petsHandler)",
        '',
        'export type Users = typeof users',
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it('replaces the group of a handler file with no ASCII letter or digit', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { cors } from 'hono/cors'",
      "import { Handler, petsHandler } from './handlers'",
      '',
      'const app = new Hono()',
      'app.use(cors())',
      '',
      "export const _ = app.route('/', Handler)",
      '',
      "export const pets = app.route('/', petsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { Handler, Handler2, petsHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const _ = app.route('/', Handler)",
      '',
      "export const _2 = app.route('/', Handler2)",
      '',
      "export const pets = app.route('/', petsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeAppFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { Handler, Handler2, petsHandler } from './handlers'",
        "import { cors } from 'hono/cors'",
        '',
        'const app = new Hono()',
        'app.use(cors())',
        '',
        "export const _ = app.route('/', Handler)",
        '',
        "export const _2 = app.route('/', Handler2)",
        '',
        "export const pets = app.route('/', petsHandler)",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it("keeps the user's relative import the app entry uses, and drops the handlers' old path", () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { petsHandler } from './routes'",
      "import { auth } from './auth'",
      '',
      'const app = new Hono()',
      "app.use('*', auth)",
      '',
      "export const api = app.route('/', petsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { petsHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', petsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeAppFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { petsHandler } from './handlers'",
        "import { auth } from './auth'",
        '',
        'const app = new Hono()',
        "app.use('*', auth)",
        '',
        "export const api = app.route('/', petsHandler)",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it('swaps api for the groups when split is turned on', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { petsHandler, usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', petsHandler).route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { petsHandler, usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const pets = app.route('/', petsHandler)",
      '',
      "export const users = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeAppFile(existing, generated)).toBe(generated)
    // And back, when it is turned off.
    expect(mergeAppFile(generated, existing)).toBe(existing)
  })

  it('replaces api statement with generated version', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { usersHandler, postsHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', usersHandler).route('/', postsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const result = mergeAppFile(existing, generated)
    expect(result).toBe(
      "import { Hono } from 'hono'\nimport { usersHandler, postsHandler } from './handlers'\n\nconst app = new Hono()\n\nexport const api = app.route('/', usersHandler).route('/', postsHandler)\n\nexport default app\n",
    )
  })

  it('preserves user middleware', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { cors } from 'hono/cors'",
      "import { usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      'app.use(cors())',
      '',
      "export const api = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const result = mergeAppFile(existing, generated)
    expect(result).toBe(
      "import { Hono } from 'hono'\nimport { usersHandler } from './handlers'\nimport { cors } from 'hono/cors'\n\nconst app = new Hono()\napp.use(cors())\n\nexport const api = app.route('/', usersHandler)\n\nexport default app\n",
    )
  })

  it('preserves user code after api statement (openAPIRouteHandler)', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { __rootHandler, petsHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', __rootHandler).route('/', petsHandler)",
      '',
      'app.get(',
      "  '/openapi',",
      '  openAPIRouteHandler(app, {',
      '    documentation: {',
      '      info: {',
      "        title: 'Hono',",
      "        version: '1.0.0',",
      "        description: 'API for greeting users',",
      '      },',
      '    },',
      '  }),',
      ')',
      '',
      'export default app',
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{__rootHandler,petsHandler}from'./handlers'",
      '',
      'const app=new Hono()',
      '',
      "export const api=app.route('/',__rootHandler).route('/',petsHandler)",
      '',
      'export default app',
    ].join('\n')

    const result = mergeAppFile(existing, generated)
    // imports + api line come from generated (minified), afterApi preserved from existing
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        "import{__rootHandler,petsHandler}from'./handlers'",
        '',
        'const app = new Hono()',
        '',
        "export const api=app.route('/',__rootHandler).route('/',petsHandler)",
        '',
        'app.get(',
        "  '/openapi',",
        '  openAPIRouteHandler(app, {',
        '    documentation: {',
        '      info: {',
        "        title: 'Hono',",
        "        version: '1.0.0',",
        "        description: 'API for greeting users',",
        '      },',
        '    },',
        '  }),',
        ')',
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it('preserves user code after api when new handler is added', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { __rootHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', __rootHandler)",
      '',
      "app.get('/openapi', openAPIRouteHandler(app, {}))",
      '',
      'export default app',
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{__rootHandler,petsHandler}from'./handlers'",
      '',
      'const app=new Hono()',
      '',
      "export const api=app.route('/',__rootHandler).route('/',petsHandler)",
      '',
      'export default app',
    ].join('\n')

    const result = mergeAppFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        "import{__rootHandler,petsHandler}from'./handlers'",
        '',
        'const app = new Hono()',
        '',
        "export const api=app.route('/',__rootHandler).route('/',petsHandler)",
        '',
        "app.get('/openapi', openAPIRouteHandler(app, {}))",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it('preserves user imports in app file', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { __rootHandler, petsHandler } from './handlers'",
      "import { openAPIRouteHandler } from 'hono-openapi'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', __rootHandler).route('/', petsHandler)",
      '',
      "app.get('/openapi', openAPIRouteHandler(app, {}))",
      '',
      'export default app',
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{__rootHandler,petsHandler}from'./handlers'",
      '',
      'const app=new Hono()',
      '',
      "export const api=app.route('/',__rootHandler).route('/',petsHandler)",
      '',
      'export default app',
    ].join('\n')

    const result = mergeAppFile(existing, generated)
    expect(result).toBe(
      [
        "import{Hono}from'hono'",
        "import{__rootHandler,petsHandler}from'./handlers'",
        "import { openAPIRouteHandler } from 'hono-openapi'",
        '',
        'const app = new Hono()',
        '',
        "export const api=app.route('/',__rootHandler).route('/',petsHandler)",
        '',
        "app.get('/openapi', openAPIRouteHandler(app, {}))",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it('updates api statement when generated has basePath and existing does not', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { usersHandler } from './handlers'",
      '',
      "const app = new Hono().basePath('/api/v1')",
      '',
      "export const api = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const result = mergeAppFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        "import { usersHandler } from './handlers'",
        '',
        'const app = new Hono()',
        '',
        "export const api = app.route('/', usersHandler)",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it('preserves multiple user imports from different packages', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { usersHandler } from './handlers'",
      "import { openAPIRouteHandler } from 'hono-openapi'",
      "import { db } from 'drizzle-orm'",
      "import { Auth } from '@auth/core'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const result = mergeAppFile(existing, generated)
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        "import { usersHandler } from './handlers'",
        "import { openAPIRouteHandler } from 'hono-openapi'",
        "import { db } from 'drizzle-orm'",
        "import { Auth } from '@auth/core'",
        '',
        'const app = new Hono()',
        '',
        "export const api = app.route('/', usersHandler)",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it('returns generated when no api statement', () => {
    const existing = "import { Hono } from 'hono'\nconst app = new Hono()\n"
    const generated =
      "import { Hono } from 'hono'\nimport { usersHandler } from './handlers'\n\nconst app = new Hono()\n\nexport const api = app.route('/', usersHandler)\n\nexport default app\n"
    expect(mergeAppFile(existing, generated)).toBe(generated)
  })

  it('returns generated when generated has no api statement', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', usersHandler)",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      'const app = new Hono()',
      '',
      'export default app',
      '',
    ].join('\n')

    expect(mergeAppFile(existing, generated)).toBe(generated)
  })

  it('handles app file with no user imports (only hono and relative)', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { usersHandler, postsHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', usersHandler).route('/', postsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const result = mergeAppFile(existing, generated)
    // No user imports to preserve, should just use generated imports
    expect(result).toBe(
      [
        "import { Hono } from 'hono'",
        "import { usersHandler, postsHandler } from './handlers'",
        '',
        'const app = new Hono()',
        '',
        "export const api = app.route('/', usersHandler).route('/', postsHandler)",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it('preserves non-exported api variable (no merge, returns generated)', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'const app = new Hono()',
      "const api = app.route('/', usersHandler)", // not exported
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { usersHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    // Existing has no `export const api`, so returns generated
    expect(mergeAppFile(existing, generated)).toBe(generated)
  })
})

// ===================================================================
// Robustness: external imports, user-added code, async handlers
// ===================================================================

describe('mergeHandlerFile: user-added external imports', () => {
  it('preserves user-added third-party imports', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      "import { auth } from '@myapp/auth'",
      "import { logger } from 'pino'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {",
      '  return c.json({ ok: true })',
      '})',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { describeRoute } from 'hono-openapi'",
        "import { auth } from '@myapp/auth'",
        "import { logger } from 'pino'",
        '',
        "export const usersHandler = new Hono().get('/users', (c) => {",
        '  return c.json({ ok: true })',
        '})',
        '',
      ].join('\n'),
    )
  })

  it('preserves user-added imports even when handler code is regenerated', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { describeRoute, validator } from 'hono-openapi'",
      "import * as z from 'zod'",
      "import { db } from '@myapp/database'",
      '',
      "export const usersHandler = new Hono().get('/users',",
      "  describeRoute({ summary: 'List users' }),",
      "  validator('query', z.object({ page: z.number() })),",
      '  async (c) => {',
      '    const users = await db.query("SELECT * FROM users")',
      '    return c.json(users)',
      '  },',
      ')',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { describeRoute, validator } from 'hono-openapi'",
      "import * as z from 'zod'",
      '',
      "export const usersHandler = new Hono().get('/users',",
      "  describeRoute({ summary: 'List users v2' }),",
      "  validator('query', z.object({ page: z.number(), limit: z.number() })),",
      '  (c) => {},',
      ')',
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { describeRoute, validator } from 'hono-openapi'",
        "import * as z from 'zod'",
        "import { db } from '@myapp/database'",
        '',
        "export const usersHandler = new Hono().get('/users',",
        "  describeRoute({ summary: 'List users v2' }),",
        "  validator('query', z.object({ page: z.number(), limit: z.number() })),",
        '  async (c) => {',
        '    const users = await db.query("SELECT * FROM users")',
        '    return c.json(users)',
        '  },',
        ')',
        '',
      ].join('\n'),
    )
  })
})

describe('mergeHandlerFile: user-added helper functions', () => {
  it('preserves helper function defined before handler', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'function formatUser(user: any) {',
      '  return { ...user, fullName: `${user.first} ${user.last}` }',
      '}',
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {",
      '  return c.json(formatUser({ first: "John", last: "Doe" }))',
      '})',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        'function formatUser(user: any) {',
        '  return { ...user, fullName: `${user.first} ${user.last}` }',
        '}',
        '',
        "export const usersHandler = new Hono().get('/users', (c) => {",
        '  return c.json(formatUser({ first: "John", last: "Doe" }))',
        '})',
        '',
      ].join('\n'),
    )
  })

  it('preserves const helpers defined before handler', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'const DEFAULT_PAGE_SIZE = 20',
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {",
      '  return c.json({ pageSize: DEFAULT_PAGE_SIZE })',
      '})',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        'const DEFAULT_PAGE_SIZE = 20',
        '',
        "export const usersHandler = new Hono().get('/users', (c) => {",
        '  return c.json({ pageSize: DEFAULT_PAGE_SIZE })',
        '})',
        '',
      ].join('\n'),
    )
  })
})

describe('mergeHandlerFile: statements written before the last import (#200)', () => {
  const generated = [
    "import { Hono } from 'hono'",
    '',
    "export const petsHandler = new Hono().get('/pets', (c) => {})",
    '',
  ].join('\n')

  it('keeps a helper above the imports and one between them, once, across two runs', () => {
    const existing = [
      '// The pets the shop has',
      'function listPets() {',
      "  return ['Milo']",
      '}',
      '',
      "import { Hono } from 'hono'",
      '',
      '// The page size',
      'const LIMIT = 10',
      '',
      "import { db } from '../db'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => c.json([...listPets(), ...db.pets].slice(0, LIMIT)))",
      '',
    ].join('\n')
    const merged = [
      "import { Hono } from 'hono'",
      "import { db } from '../db'",
      '',
      '// The pets the shop has',
      'function listPets() {',
      "  return ['Milo']",
      '}',
      '',
      '// The page size',
      'const LIMIT = 10',
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => c.json([...listPets(), ...db.pets].slice(0, LIMIT)))",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(merged)
    expect(mergeHandlerFile(merged, generated)).toBe(merged)
  })
})

describe('mergeHandlerFile: async handler bodies', () => {
  it('preserves async handler body', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', async (c) => {",
      '  const data = await fetch("https://api.example.com/users")',
      '  return c.json(await data.json())',
      '})',
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        "export const usersHandler = new Hono().get('/users', async (c) => {",
        '  const data = await fetch("https://api.example.com/users")',
        '  return c.json(await data.json())',
        '})',
        '',
      ].join('\n'),
    )
  })
})

describe('mergeHandlerFile: multiple routes same handler', () => {
  it('preserves different handler bodies for GET and POST on same path', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'export const usersHandler = new Hono()',
      "  .get('/users', (c) => { return c.json({ list: true }) })",
      "  .post('/users', (c) => { return c.json({ created: true }) })",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      '',
      'export const usersHandler = new Hono()',
      "  .get('/users', (c) => {})",
      "  .post('/users', (c) => {})",
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        'export const usersHandler = new Hono()',
        "  .get('/users', (c) => { return c.json({ list: true }) })",
        "  .post('/users', (c) => { return c.json({ created: true }) })",
        '',
      ].join('\n'),
    )
  })
})

describe('mergeAppFile: user-added middleware preserved', () => {
  it('preserves user-added middleware imports and code between imports and api', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { usersHandler } from './handlers'",
      "import { cors } from 'hono/cors'",
      "import { logger } from 'hono/logger'",
      '',
      'const app = new Hono()',
      'app.use(cors())',
      'app.use(logger())',
      '',
      "export const api = app.route('/', usersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')

    const generated = [
      "import{Hono}from'hono'",
      "import{usersHandler,todosHandler}from'./handlers'",
      '',
      'const app=new Hono()',
      '',
      "export const api=app.route('/',todosHandler).route('/',usersHandler)",
      '',
      'export default app',
    ].join('\n')

    expect(mergeAppFile(existing, generated)).toBe(
      [
        "import{Hono}from'hono'",
        "import{usersHandler,todosHandler}from'./handlers'",
        "import { cors } from 'hono/cors'",
        "import { logger } from 'hono/logger'",
        '',
        'const app = new Hono()',
        'app.use(cors())',
        'app.use(logger())',
        '',
        "export const api=app.route('/',todosHandler).route('/',usersHandler)",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })
})

describe('mergeAppFile: statements written before the last import (#200)', () => {
  const generated = [
    "import{Hono}from'hono'",
    "import{petsHandler}from'./handlers'",
    '',
    'const app=new Hono()',
    '',
    "export const api=app.route('/',petsHandler)",
    '',
    'export default app',
  ].join('\n')

  it('keeps the app and the middleware between the imports, once, across two runs', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { logger } from 'hono/logger'",
      '',
      'const app = new Hono()',
      '',
      "import { petsHandler } from './handlers'",
      '',
      'app.use(logger())',
      '',
      "export const api = app.route('/', petsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    const merged = [
      "import{Hono}from'hono'",
      "import{petsHandler}from'./handlers'",
      "import { logger } from 'hono/logger'",
      '',
      'const app = new Hono()',
      '',
      'app.use(logger())',
      '',
      "export const api=app.route('/',petsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeAppFile(existing, generated)).toBe(merged)
    expect(mergeAppFile(merged, generated)).toBe(merged)
  })

  it('keeps an import written behind the routes once, above them', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', petsHandler)",
      '',
      "import { petsHandler } from './handlers'",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeAppFile(existing, generated)).toBe(
      [
        "import{Hono}from'hono'",
        "import{petsHandler}from'./handlers'",
        '',
        'const app = new Hono()',
        '',
        "export const api=app.route('/',petsHandler)",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })
})

describe('mergeHandlerFile: human/generator boundary edge cases', () => {
  it('keeps user-added middleware between describeRoute and handler body', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      '',
      'const authMiddleware = (c: any, next: any) => next()',
      '',
      "export const usersHandler = new Hono().get('/users', describeRoute({ summary: 'old' }), authMiddleware, (c) => c.json({ users: [] }))",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      '',
      "export const usersHandler = new Hono().get('/users', describeRoute({ summary: 'new' }), (c) => {})",
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { describeRoute } from 'hono-openapi'",
        '',
        'const authMiddleware = (c: any, next: any) => next()',
        '',
        "export const usersHandler = new Hono().get('/users', describeRoute({ summary: 'new' }), authMiddleware, (c) => c.json({ users: [] }))",
        '',
      ].join('\n'),
    )
  })

  it('keeps stub when existing body is a whitespace-padded empty stub', () => {
    // STUBS detection ignores whitespace: `(c) => { }` (with space) is a stub.
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => { })",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      '',
      "export const usersHandler = new Hono().get('/users', describeRoute({ summary: 'L' }), (c) => {})",
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { describeRoute } from 'hono-openapi'",
        '',
        "export const usersHandler = new Hono().get('/users', describeRoute({ summary: 'L' }), (c) => {})",
        '',
      ].join('\n'),
    )
  })

  it('preserves JSDoc only on the route that originally had one in a chain', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      '',
      'export const usersHandler = new Hono()',
      "  .get('/users', describeRoute({ summary: 'old' }), (c) => c.json({ users: [] }))",
      '  /** Custom: documented behavior. */',
      "  .post('/users', describeRoute({ summary: 'old' }), (c) => c.json({ created: true }))",
      '',
    ].join('\n')

    const generated = [
      "import { Hono } from 'hono'",
      "import { describeRoute } from 'hono-openapi'",
      '',
      'export const usersHandler = new Hono()',
      "  .get('/users', describeRoute({ summary: 'new' }), (c) => {})",
      "  .post('/users', describeRoute({ summary: 'new' }), (c) => {})",
      '',
    ].join('\n')

    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { describeRoute } from 'hono-openapi'",
        '',
        'export const usersHandler = new Hono()',
        "  .get('/users', describeRoute({ summary: 'new' }), (c) => c.json({ users: [] }))",
        '  ',
        '  /** Custom: documented behavior. */',
        "  .post('/users', describeRoute({ summary: 'new' }), (c) => c.json({ created: true }))",
        '',
      ].join('\n'),
    )
  })
})

describe('a file that does not parse', () => {
  // A hand edit in progress — an unclosed brace — would read as a file with no handlers,
  // no routes and no imports, and the generated file would be written over it.
  const broken = [
    "import { Hono } from 'hono'",
    '',
    "export const petsHandler = new Hono().get('/pets', (c) => {",
    "  return c.json({ half: 'written'",
    '',
  ].join('\n')
  const generated = [
    "import { Hono } from 'hono'",
    '',
    "export const petsHandler = new Hono().get('/pets', (c) => {})",
    '',
  ].join('\n')

  it('is kept as it is by mergeHandlerFile', () => {
    expect(mergeHandlerFile(broken, generated)).toBe(broken)
  })

  it('is kept as it is by mergeAppFile', () => {
    const app = "import { Hono } from 'hono'\n\nconst app = new Hono(\n\nexport const api = app\n"
    expect(
      mergeAppFile(
        app,
        "import { Hono } from 'hono'\n\nconst app = new Hono()\n\nexport const api = app\n",
      ),
    ).toBe(app)
  })
})

describe('mergeHandlerFile: import type relative path preservation', () => {
  it('preserves user-added `import type { Pet }` from a relative path', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { sValidator } from '@hono/standard-validator'",
      "import * as z from 'zod'",
      "import type { Pet } from '../components/schemas'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => c.json([] satisfies Pet[]))",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { sValidator } from '@hono/standard-validator'",
      "import * as z from 'zod'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {})",
      '',
    ].join('\n')
    const result = mergeHandlerFile(existing, generated)
    // type-only relative import must survive even though value relative imports
    // (e.g. `import { PetSchema } from '../components/schemas'`) are generator-managed.
    expect(result).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'
import type { Pet } from '../components/schemas'

export const petsHandler = new Hono().get('/pets', (c) => c.json([] satisfies Pet[]))
`)
  })

  it('keeps a type-only import from a module the generator also imports from', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import * as z from 'zod'",
      "import type { Pet } from '../components'",
      "import { PetSchema } from '../components'",
      '',
      "export const petsHandler = new Hono().get('/pets', sValidator('json', PetSchema), (c) => c.json([] satisfies Pet[]))",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { sValidator } from '@hono/standard-validator'",
      "import * as z from 'zod'",
      "import { PetSchema } from '../components'",
      '',
      "export const petsHandler = new Hono().get('/pets', sValidator('json', PetSchema), (c) => {})",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { sValidator } from '@hono/standard-validator'",
        "import * as z from 'zod'",
        "import { PetSchema } from '../components'",
        "import type { Pet } from '../components'",
        '',
        "export const petsHandler = new Hono().get('/pets', sValidator('json', PetSchema), (c) => c.json([] satisfies Pet[]))",
        '',
      ].join('\n'),
    )
  })

  it('drops a non-type relative import (treated as generator-managed)', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { sValidator } from '@hono/standard-validator'",
      "import { something } from '../legacy/helper'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => c.json({}))",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { sValidator } from '@hono/standard-validator'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {})",
      '',
    ].join('\n')
    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'

export const petsHandler = new Hono().get('/pets', (c) => c.json({}))
`)
  })
})

describe('mergeHandlerFile: STUBS boundary', () => {
  it('overwrites bare stub (c)=>{} with generated stub (no preservation)', () => {
    // Existing body is exactly the stub shape — merge should NOT preserve it,
    // so generated content (including any new validators) overrides cleanly.
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {})",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { sValidator } from '@hono/standard-validator'",
      "import * as z from 'zod'",
      '',
      "export const petsHandler = new Hono().get('/pets', sValidator('query', z.object({})), (c) => {})",
      '',
    ].join('\n')
    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(`import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as z from 'zod'

export const petsHandler = new Hono().get('/pets', sValidator('query', z.object({})), (c) => {})
`)
  })

  it('preserves any user-written body that is not in the STUBS set', () => {
    // One extra character (`return undefined`) makes the body non-stub; merge
    // must preserve it.
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {",
      '  return undefined',
      '})',
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {})",
      '',
    ].join('\n')
    const result = mergeHandlerFile(existing, generated)
    expect(result).toBe(`import { Hono } from 'hono'

export const petsHandler = new Hono().get('/pets', (c) => {
  return undefined
})
`)
  })
})

describe('mergeInlineAppFile', () => {
  const head = [
    "import { Hono } from 'hono'",
    "import { defineHandler } from 'hono/handler'",
    "import * as z from 'zod'",
    '',
    'export const PetSchema = z.object({ name: z.string() })',
    '',
  ]
  const tail = ['', 'export default app', '']
  const routes =
    "export const api = app.get('/pets', defineHandler({ query: QuerySchema, response: z.array(PetSchema) })(async (c, { query }) => {})).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/health', defineHandler(async (c) => {}))"
  const generated = [...head, 'export const app = new Hono()', '', routes, ...tail].join('\n')

  it('keeps what each defineHandler is called with, under the generated options', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { defineHandler } from 'hono/handler'",
      "import * as z from 'zod'",
      '',
      'export const PetSchema = z.object({ id: z.string() })',
      '',
      'export const app = new Hono()',
      '',
      'export const api = app',
      "  .get('/pets', defineHandler({ response: z.array(PetSchema) })(auth, async (c) => pets))",
      "  .post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {}))",
      "  .get('/health', defineHandler(() => ({ ok: true })))",
      ...tail,
    ].join('\n')
    expect(mergeInlineAppFile(existing, generated)).toBe(
      [
        ...head,
        'export const app = new Hono()',
        '',
        "export const api = app.get('/pets', defineHandler({ query: QuerySchema, response: z.array(PetSchema) })(auth, async (c) => pets)).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/health', defineHandler(() => ({ ok: true })))",
        ...tail,
      ].join('\n'),
    )
  })

  it.each([
    [
      'a handler written without options, when the operation has some now',
      'defineHandler(auth, (c) => c.json([]))',
      'defineHandler({ query: QuerySchema, response: z.array(PetSchema) })(auth, (c) => c.json([]))',
    ],
    [
      'a bare handler, of an app written before defineHandler',
      '(c) => c.json([])',
      'defineHandler({ query: QuerySchema, response: z.array(PetSchema) })((c) => c.json([]))',
    ],
    ['a handler of the user’s own module, as it is', 'listPets', 'listPets'],
  ])('keeps %s', (_, handler, merged) => {
    const existing = `export const app = new Hono()\n\nexport const api = app.get('/pets', ${handler})\n`
    expect(mergeInlineAppFile(existing, generated)).toBe(
      [
        ...head,
        'export const app = new Hono()',
        '',
        `export const api = app.get('/pets', ${merged}).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/health', defineHandler(async (c) => {}))`,
        ...tail,
      ].join('\n'),
    )
  })

  it('hands the handler to defineHandler alone when the operation validates nothing any more', () => {
    const existing =
      "export const app = new Hono()\n\nexport const api = app.get('/health', defineHandler({ query: Q })(auth, (c) => null))\n"
    expect(mergeInlineAppFile(existing, generated)).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const PetSchema = z.object({ name: z.string() })

export const app = new Hono()

export const api = app.get('/pets', defineHandler({ query: QuerySchema, response: z.array(PetSchema) })(async (c, { query }) => {})).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/health', defineHandler(auth, (c) => null))

export default app
`)
  })

  it('keeps what the user made of app, their code between app and its routes, and the middleware in the chain, in front of a new route too', () => {
    const existing = [
      'export const app = new Hono<Env>().use(requestId())',
      '',
      '// Every request is logged.',
      'app.use(logger())',
      '',
      'export const api = app',
      "  .get('/health', defineHandler(() => null))",
      "  .use('/pets/*', auth)",
      '  /** Adds a pet. */',
      "  .post('/pets', limit, defineHandler({ json: PetSchema })((c, { json }) => json))",
      "  .delete('/gone', defineHandler(() => null))",
      '  .onError(report)',
      '',
      'export default app',
      '',
      'serve(app)',
      '',
    ].join('\n')
    expect(mergeInlineAppFile(existing, generated)).toBe(
      [
        ...head,
        'export const app = new Hono<Env>().use(requestId())',
        '',
        '// Every request is logged.',
        'app.use(logger())',
        '',
        'export const api = app',
        "  .use('/pets/*', auth).get('/pets', defineHandler({ query: QuerySchema, response: z.array(PetSchema) })(async (c, { query }) => {}))",
        '  /** Adds a pet. */',
        "  .post('/pets', limit, defineHandler({ json: PetSchema })((c, { json }) => json)).get('/health', defineHandler(() => null))",
        '  .onError(report)',
        ...tail,
        'serve(app)',
        '',
      ].join('\n'),
    )
  })

  it('keeps the basePath of the user when the config has none, and takes the config’s over it', () => {
    const existing =
      "export const app = new Hono().basePath('/v1')\n\nexport const api = app.get('/health', defineHandler(() => 1))\n"
    expect(mergeInlineAppFile(existing, generated)).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const PetSchema = z.object({ name: z.string() })

export const app = new Hono().basePath('/v1')

export const api = app.get('/pets', defineHandler({ query: QuerySchema, response: z.array(PetSchema) })(async (c, { query }) => {})).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/health', defineHandler(() => 1))

export default app
`)
    const based = generated.replace('new Hono()', "new Hono().basePath('/api')")
    const merged = mergeInlineAppFile(existing, based)
    expect(merged).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const PetSchema = z.object({ name: z.string() })

export const app = new Hono().basePath('/api')

export const api = app.get('/pets', defineHandler({ query: QuerySchema, response: z.array(PetSchema) })(async (c, { query }) => {})).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/health', defineHandler(() => 1))

export default app
`)
  })

  it('reads a file whose routes are chained on app itself: they go to api, with what app starts from', () => {
    const existing = [
      'export const app = new Hono<Env>()',
      "  .basePath('/v1')",
      '  .use(logger())',
      "  .get('/health', defineHandler(() => 1))",
      '  .notFound(missing)',
      '',
    ].join('\n')
    const merged = mergeInlineAppFile(existing, generated)
    expect(merged).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const PetSchema = z.object({ name: z.string() })

export const app = new Hono<Env>()
  .basePath('/v1')

export const api = app
  .use(logger()).get('/pets', defineHandler({ query: QuerySchema, response: z.array(PetSchema) })(async (c, { query }) => {})).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/health', defineHandler(() => 1))
  .notFound(missing)

export default app
`)
  })

  it('keeps the user’s code in front of the declaration it stood in front of', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import * as z from 'zod'",
      '',
      '// Shared.',
      'const id = z.string()',
      '',
      'export const PetSchema = z.object({ id })',
      '',
      '// In memory.',
      'const pets: z.infer<typeof PetSchema>[] = []',
      '',
      'export const app = new Hono()',
      '',
      "export const api = app.get('/health', defineHandler(() => pets.length))",
      '',
      'export function reset() {',
      '  pets.length = 0',
      '}',
      '',
      'export default app',
      '',
    ].join('\n')
    const merged = mergeInlineAppFile(existing, generated)
    expect(merged.slice(0, merged.indexOf('export const api'))).toBe(
      [
        "import { Hono } from 'hono'",
        "import { defineHandler } from 'hono/handler'",
        "import * as z from 'zod'",
        '',
        '// Shared.',
        'const id = z.string()',
        '',
        'export const PetSchema = z.object({ name: z.string() })',
        '',
        '// In memory.',
        'const pets: z.infer<typeof PetSchema>[] = []',
        '',
        'export const app = new Hono()',
        '',
        '',
      ].join('\n'),
    )
    expect(merged.slice(merged.indexOf('export function reset'))).toBe(
      ['export function reset() {', '  pets.length = 0', '}', '', 'export default app', ''].join(
        '\n',
      ),
    )
  })

  it('drops the definitions an earlier release wrote into the file, which nothing calls any more', () => {
    const existing = [
      "import { defineHandler } from 'hono/handler'",
      '',
      'export const getPetsHandler = defineHandler({ query: QuerySchema })',
      '',
      'export const loader = defineHandler(() => ({ at: 1 }))',
      '',
    ].join('\n')
    const merged = mergeInlineAppFile(existing, generated)
    expect(merged).toBe(`import { Hono } from 'hono'
import { defineHandler } from 'hono/handler'
import * as z from 'zod'

export const PetSchema = z.object({ name: z.string() })

export const app = new Hono()

export const api = app.get('/pets', defineHandler({ query: QuerySchema, response: z.array(PetSchema) })(async (c, { query }) => {})).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/health', defineHandler(async (c) => {}))

export default app

export const loader = defineHandler(() => ({ at: 1 }))
`)
  })

  it('leaves a file that does not parse as it is', () => {
    const existing = 'export const app = new Hono().get(\n'
    expect(mergeInlineAppFile(existing, generated)).toBe(existing)
  })
})

describe('mergeInlineAppFile: the entry that registers the handlers', () => {
  const generated = [
    "import { Hono } from 'hono'",
    "import { getPetsHandler, postPetsHandler } from './handlers'",
    '',
    "export const app = new Hono().basePath('/api')",
    '',
    "export const api = app.get('/pets', getPetsHandler).post('/pets', postPetsHandler)",
    '',
    'export default app',
    '',
  ].join('\n')

  it('keeps the middleware of the app and of a route, and a handler of the user’s own', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { logger } from 'hono/logger'",
      "import { getPetsHandler } from './handlers'",
      "import { createPet } from './create-pet'",
      '',
      "export const app = new Hono().basePath('/api')",
      '',
      'app.use(logger())',
      '',
      'export const api = app',
      "  .get('/pets', auth, getPetsHandler)",
      "  .post('/pets', createPet)",
      '  .notFound(missing)',
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeInlineAppFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { getPetsHandler } from './handlers'",
        "import { logger } from 'hono/logger'",
        "import { createPet } from './create-pet'",
        '',
        "export const app = new Hono().basePath('/api')",
        '',
        'app.use(logger())',
        '',
        "export const api = app.get('/pets', auth, getPetsHandler).post('/pets', createPet)",
        '  .notFound(missing)',
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it('takes over an entry that mounted a Hono instance per handler file, keeping its middleware in front of the routes', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { petsHandler, usersHandler, usersHandler2 } from './handlers'",
      "import { admin } from './admin'",
      '',
      "const app = new Hono().basePath('/api')",
      '',
      'app.use(logger())',
      '',
      "export const api = app.route('/', petsHandler).route('/', usersHandler).route('/', usersHandler2).route('/admin', admin)",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeInlineAppFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { getPetsHandler, postPetsHandler } from './handlers'",
        "import { admin } from './admin'",
        '',
        "export const app = new Hono().basePath('/api')",
        '',
        'app.use(logger())',
        '',
        "export const api = app.get('/pets', getPetsHandler).post('/pets', postPetsHandler).route('/admin', admin)",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })
})

describe('mergeHandlerFile: a declaration the generated file declares too', () => {
  it('takes the generated schema and type alias over the existing, keeping the user’s helper', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import * as z from 'zod'",
      '',
      'export const PetSchema = z.object({ name: z.string() })',
      '',
      'export type Pet = z.infer<typeof PetSchema>',
      '',
      'const pets: Pet[] = []',
      '',
      "export const petsHandler = new Hono().post('/pets', (c) => c.json(pets))",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import * as z from 'zod'",
      '',
      'export const PetSchema = z.object({ name: z.string().min(1) })',
      '',
      'export type Pet = z.infer<typeof PetSchema>',
      '',
      "export const petsHandler = new Hono().post('/pets', (c) => {})",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import * as z from 'zod'",
        '',
        'const pets: Pet[] = []',
        '',
        'export const PetSchema = z.object({ name: z.string().min(1) })',
        '',
        'export type Pet = z.infer<typeof PetSchema>',
        '',
        "export const petsHandler = new Hono().post('/pets', (c) => c.json(pets))",
        '',
      ].join('\n'),
    )
  })
})

describe('mergeHandlerFile: the user’s names of a generator-managed import', () => {
  it("keeps `Context` of `import { Hono, type Context } from 'hono'` as an import of its own", () => {
    const existing = [
      "import { Hono, type Context } from 'hono'",
      '',
      'const who = (c: Context) => c.req.header("x-who")',
      '',
      "export const usersHandler = new Hono().get('/users', (c) => c.json({ who: who(c) }))",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const usersHandler = new Hono().get('/users', (c) => {})",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { type Context } from 'hono'",
        '',
        'const who = (c: Context) => c.req.header("x-who")',
        '',
        "export const usersHandler = new Hono().get('/users', (c) => c.json({ who: who(c) }))",
        '',
      ].join('\n'),
    )
  })
})

describe('mergeHandlerFile: a handler file of layout: single, each handler declared under the name of its route', () => {
  const names = [
    { method: 'get', path: '/pets', name: 'getPetsHandler' },
    { method: 'post', path: '/pets', name: 'postPetsHandler' },
    { method: 'get', path: '/pets/:petId', name: 'getPetsPetIdHandler' },
  ]
  const generated = [
    "import { Hono } from 'hono'",
    "import { defineHandler } from 'hono/handler'",
    "import * as z from 'zod'",
    '',
    "export const petsHandler = new Hono().get('/pets', defineHandler({ query: QuerySchema })(async (c, { query }) => {})).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/pets/:petId', defineHandler({ param: ParamSchema })(async (c, { param }) => {}))",
    '',
  ].join('\n')

  it('moves each handler into its route, with what it was given and the JSDoc above it, under the generated options', () => {
    const existing = [
      "import { defineHandler } from 'hono/handler'",
      "import * as z from 'zod'",
      "import { auth } from '../auth'",
      '',
      'const pets: string[] = []',
      '',
      '/** Lists the pets. */',
      'export const getPetsHandler = defineHandler({ response: z.array(z.string()) })(auth, async (c) => pets)',
      '',
      'export const postPetsHandler = defineHandler({ json: PetSchema })(async (c, { json }) => {})',
      '',
      "export const getPetsPetIdHandler = (c) => c.text(c.req.param('petId'))",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated, names)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { defineHandler } from 'hono/handler'",
        "import * as z from 'zod'",
        "import { auth } from '../auth'",
        '',
        'const pets: string[] = []',
        '',
        'export const petsHandler = new Hono()',
        '  /** Lists the pets. */',
        "  .get('/pets', defineHandler({ query: QuerySchema })(auth, async (c) => pets)).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/pets/:petId', defineHandler({ param: ParamSchema })((c) => c.text(c.req.param('petId'))))",
        '',
      ].join('\n'),
    )
  })

  it('takes the handler of a route call of the file over one declared under the name of its route', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { defineHandler } from 'hono/handler'",
      '',
      "export const getPetsHandler = defineHandler(async (c) => ['declared'])",
      '',
      "export const petsHandler = new Hono().get('/pets', defineHandler(async (c) => ['called']))",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated, names)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { defineHandler } from 'hono/handler'",
        "import * as z from 'zod'",
        '',
        "export const petsHandler = new Hono().get('/pets', defineHandler({ query: QuerySchema })(async (c) => ['called'])).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/pets/:petId', defineHandler({ param: ParamSchema })(async (c, { param }) => {}))",
        '',
      ].join('\n'),
    )
  })

  it('moves a handler declared under a numbered name, and drops its declaration', () => {
    const existing = [
      "import { defineHandler } from 'hono/handler'",
      '',
      "export const getPetsHandler2 = defineHandler(async (c) => ['numbered'])",
      '',
    ].join('\n')
    expect(
      mergeHandlerFile(existing, generated, [
        { method: 'get', path: '/pets', name: 'getPetsHandler2' },
      ]),
    ).toBe(
      [
        "import { Hono } from 'hono'",
        "import { defineHandler } from 'hono/handler'",
        "import * as z from 'zod'",
        '',
        "export const petsHandler = new Hono().get('/pets', defineHandler({ query: QuerySchema })(async (c) => ['numbered'])).post('/pets', defineHandler({ json: PetSchema })(async (c, { json }) => {})).get('/pets/:petId', defineHandler({ param: ParamSchema })(async (c, { param }) => {}))",
        '',
      ].join('\n'),
    )
  })
})

describe('mergeInlineAppFile: the entry of layout: single, which imported the handlers from their files', () => {
  const generated = [
    "import { Hono } from 'hono'",
    "import { defineHandler } from 'hono/handler'",
    '',
    'export const app = new Hono()',
    '',
    'const getPetsHandler = defineHandler(async (c) => {})',
    '',
    "export const api = app.get('/pets', getPetsHandler)",
    '',
    'export default app',
    '',
  ].join('\n')

  it('drops the name of an import the file declares now, keeping the other names of the import', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { getPetsHandler, logRequests } from './handlers'",
      '',
      'export const app = new Hono()',
      '',
      'app.use(logRequests)',
      '',
      "export const api = app.get('/pets', getPetsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeInlineAppFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { defineHandler } from 'hono/handler'",
        "import { logRequests } from './handlers'",
        '',
        'export const app = new Hono()',
        '',
        'app.use(logRequests)',
        '',
        'const getPetsHandler = defineHandler(async (c) => {})',
        '',
        "export const api = app.get('/pets', getPetsHandler)",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })
})

describe('mergeHandlerFile: the comments of the user’s helpers', () => {
  const generated = [
    "import { Hono } from 'hono'",
    '',
    "export const surveysHandler = new Hono().get('/surveys', (c) => {}).get('/surveys/:id', (c) => {})",
    '',
  ].join('\n')
  const helpers = [
    '/** The surveys of this example. */',
    "const SURVEYS = [{ id: 1, title: 'kept' }]",
    '',
    '// Finds a survey by its id.',
    '/** A survey, or undefined when no survey has that id. */',
    'function findSurvey(id: number) {',
    '  return SURVEYS.find((survey) => survey.id === id)',
    '}',
    '',
    '// ---- paging ----',
    '',
    'const LIMIT = 10 // the page size',
  ]
  const routes =
    "export const surveysHandler = new Hono().get('/surveys', (c) => c.json(SURVEYS.slice(0, LIMIT))).get('/surveys/:id', (c) => c.json(findSurvey(Number(c.req.param('id')))))"
  const merged = [
    "import { Hono } from 'hono'",
    '',
    ...helpers,
    '',
    'const OFFSET = 0',
    '',
    '/** The routes of the surveys. */',
    routes,
    '',
  ].join('\n')

  it('keeps the comments above each helper, and the one on its last line with it', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      ...helpers,
      'const OFFSET = 0',
      '',
      '/** The routes of the surveys. */',
      routes,
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(merged)
  })

  it('merges its own output into the same file', () => {
    expect(mergeHandlerFile(merged, generated)).toBe(merged)
  })
})

describe('mergeRouteBodies: the helpers carried with a handler whose route moved', () => {
  it('carries a helper with the comments the user wrote, and without its export', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      '// Said before every answer.',
      '/** The greeting. */',
      "export const GREETING = 'hello' // in English",
      '',
      "export const userProfilesHandler = new Hono().get('/user_profiles', (c) => c.text(GREETING))",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const userProfilesHandler = new Hono().get('/user_profiles', (c) => {})",
      '',
    ].join('\n')
    expect(mergeRouteBodies(existing, generated, undefined)).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        '// Said before every answer.',
        '/** The greeting. */',
        "const GREETING = 'hello' // in English",
        '',
        "export const userProfilesHandler = new Hono().get('/user_profiles', (c) => c.text(GREETING))",
        '',
      ].join('\n'),
    )
  })
})

describe('mergeInlineAppFile: the comment on the last line of the user’s statement', () => {
  it('stays on that line, and is not taken by the statement after it', () => {
    const generated = [
      "import { Hono } from 'hono'",
      '',
      'export const app = new Hono()',
      '',
      'export const api = app',
      '',
      'export default app',
      '',
    ].join('\n')
    const existing = [
      "import { Hono } from 'hono'",
      "import { logger } from 'hono/logger'",
      '',
      'export const app = new Hono()',
      '',
      'app.use(logger()) // every request',
      "app.notFound((c) => c.text('none', 404))",
      '',
      'export const api = app',
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeInlineAppFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { logger } from 'hono/logger'",
        '',
        'export const app = new Hono()',
        '',
        'app.use(logger()) // every request',
        '',
        "app.notFound((c) => c.text('none', 404))",
        '',
        'export const api = app',
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })
})

describe('mergeHandlerFile: a call inside a handler spelled as a route', () => {
  const generated = [
    "import { Hono } from 'hono'",
    '',
    "export const petsHandler = new Hono().get('/pets', (c) => {}).get('/pets/:id', (c) => {})",
    '',
  ].join('\n')

  it('keeps the handler that calls axios.get with the path of its own route', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import axios from 'axios'",
      '',
      "export const petsHandler = new Hono().get('/pets', async (c) => {",
      "  const response = await axios.get('/pets', { timeout: 1000 })",
      '  return c.json(response.data)',
      "}).get('/pets/:id', (c) => c.json(null))",
      '',
    ].join('\n')
    const merged = mergeHandlerFile(existing, generated)
    expect(merged).toBe(
      [
        "import { Hono } from 'hono'",
        "import axios from 'axios'",
        '',
        "export const petsHandler = new Hono().get('/pets', async (c) => {",
        "  const response = await axios.get('/pets', { timeout: 1000 })",
        '  return c.json(response.data)',
        "}).get('/pets/:id', (c) => c.json(null))",
        '',
      ].join('\n'),
    )
    expect(mergeHandlerFile(merged, generated)).toBe(merged)
  })

  it('keeps the handler when a helper declared below it makes the call', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import axios from 'axios'",
      '',
      "export const petsHandler = new Hono().get('/pets', async (c) => c.json(await fetchPets())).get('/pets/:id', (c) => {})",
      '',
      'async function fetchPets() {',
      "  return (await axios.get('/pets', { timeout: 1000 })).data",
      '}',
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import axios from 'axios'",
        '',
        'async function fetchPets() {',
        "  return (await axios.get('/pets', { timeout: 1000 })).data",
        '}',
        '',
        "export const petsHandler = new Hono().get('/pets', async (c) => c.json(await fetchPets())).get('/pets/:id', (c) => {})",
        '',
      ].join('\n'),
    )
  })
})

describe('handlerRouteKeys', () => {
  it('reads the routes of the chains of the file, not a call inside a handler', () => {
    const code = [
      "import { Hono } from 'hono'",
      '',
      "export const petsHandler = new Hono().get('/pets', async (c) => {",
      "  const inventory = await axios.get('/inventory', { timeout: 1000 })",
      '  return c.json(inventory.data)',
      '})',
      '',
      "petsHandler.post('/pets', (c) => c.json(null))",
      '',
    ].join('\n')
    expect(handlerRouteKeys(code)).toStrictEqual(new Set(['get:/pets', 'post:/pets']))
  })
})

describe("mergeHandlerFile: a handler file of split: 'handlers', which exports its handlers", () => {
  const names = [
    { method: 'get', path: '/pets', name: 'getPetsHandler' },
    { method: 'post', path: '/pets', name: 'postPetsHandler' },
  ]
  const generated = [
    "import { defineHandler } from 'hono/handler'",
    "import * as z from 'zod'",
    '',
    'export const getPetsHandler = defineHandler({ query: z.object({ limit: z.string() }) })(',
    '  async (c, { query }) => {},',
    ')',
    '',
    'export const postPetsHandler = defineHandler({ json: z.object({ name: z.string() }) })(',
    '  async (c, { json }) => {},',
    ')',
    '',
  ].join('\n')

  it('keeps what each handler was given and the JSDoc above it, under the options the document has now', () => {
    const existing = [
      "import { defineHandler } from 'hono/handler'",
      "import * as z from 'zod'",
      "import { auth } from '../auth'",
      '',
      '// kept in memory',
      'const pets: string[] = []',
      '',
      '/** Lists the pets. */',
      'export const getPetsHandler = defineHandler({ query: z.object({ old: z.string() }) })(',
      '  auth,',
      '  async () => pets,',
      ')',
      '',
      'export const postPetsHandler = defineHandler({ json: z.object({ name: z.string() }) })(',
      '  async (c, { json }) => {},',
      ')',
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated, names)).toBe(
      [
        "import { defineHandler } from 'hono/handler'",
        "import * as z from 'zod'",
        "import { auth } from '../auth'",
        '',
        '// kept in memory',
        'const pets: string[] = []',
        '',
        '/** Lists the pets. */',
        'export const getPetsHandler = defineHandler({ query: z.object({ limit: z.string() }) })(',
        '  auth,',
        '  async () => pets,',
        ')',
        '',
        'export const postPetsHandler = defineHandler({ json: z.object({ name: z.string() }) })(',
        '  async (c, { json }) => {},',
        ')',
        '',
      ].join('\n'),
    )
  })

  it('takes the handler of each route of the Hono of split: true into its declaration', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { defineHandler } from 'hono/handler'",
      "import * as z from 'zod'",
      '',
      'const pets: string[] = []',
      '',
      'export const petsHandler = new Hono()',
      '  /** Lists the pets. */',
      "  .get('/pets', defineHandler({ query: z.object({ limit: z.string() }) })(async () => pets))",
      '  .post(',
      "    '/pets',",
      '    defineHandler({ json: z.object({ name: z.string() }) })(async (c, { json }) => {}),',
      '  )',
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated, names)).toBe(
      [
        "import { defineHandler } from 'hono/handler'",
        "import * as z from 'zod'",
        '',
        'const pets: string[] = []',
        '',
        '/** Lists the pets. */',
        'export const getPetsHandler = defineHandler({ query: z.object({ limit: z.string() }) })(async () => pets)',
        '',
        'export const postPetsHandler = defineHandler({ json: z.object({ name: z.string() }) })(',
        '  async (c, { json }) => {},',
        ')',
        '',
      ].join('\n'),
    )
  })

  it('drops the handler of an operation the document no longer has', () => {
    const existing = [
      "import { defineHandler } from 'hono/handler'",
      '',
      'export const deletePetsHandler = defineHandler(async (c) => c.body(null, 204))',
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated, names)).toBe(generated)
  })

  it('carries a handler from the file its route moved from, with the helper it uses', () => {
    const existing = [
      "import { defineHandler } from 'hono/handler'",
      '',
      "const greeting = 'hi'",
      '',
      'export const getPetsHandler = defineHandler(async (c) => c.text(greeting))',
      '',
    ].join('\n')
    const merged = mergeRouteBodies(existing, generated, undefined, names)
    expect(merged).toBe(
      [
        "import { defineHandler } from 'hono/handler'",
        "import * as z from 'zod'",
        '',
        "const greeting = 'hi'",
        '',
        'export const getPetsHandler = defineHandler({ query: z.object({ limit: z.string() }) })(async (c) => c.text(greeting))',
        '',
        'export const postPetsHandler = defineHandler({ json: z.object({ name: z.string() }) })(',
        '  async (c, { json }) => {},',
        ')',
        '',
      ].join('\n'),
    )
    expect(isCarriedWhole(existing, [merged], names)).toBe(true)
    expect(handlerRouteKeys(generated, names)).toStrictEqual(new Set(['get:/pets', 'post:/pets']))
  })
})

describe('writtenHandlers', () => {
  const names = [
    { method: 'get', path: '/pets', name: 'getPetsHandler' },
    { method: 'post', path: '/pets', name: 'postPetsHandler' },
    { method: 'get', path: '/:slug', name: 'getSlugHandler' },
  ]

  it('names the handlers of the routes an entry of inline handlers holds, not the stubs', () => {
    const code = [
      "import { Hono } from 'hono'",
      "import { defineHandler } from 'hono/handler'",
      '',
      'export const app = new Hono()',
      '',
      'const getPetsHandler = defineHandler(async (c) => {})',
      '',
      "const postPetsHandler = defineHandler(auth, async (c) => c.json('added'))",
      '',
      'const getSlugHandler = defineHandler(async (c) => {})',
      '',
      'export const api = app',
      "  .get('/pets', getPetsHandler)",
      "  .post('/pets', postPetsHandler)",
      "  .get('/:slug', getSlugHandler)",
      '',
    ].join('\n')
    expect(writtenHandlers(code, names)).toStrictEqual(['postPetsHandler'])
  })

  it('names a handler written in its route, and none registered by a name the file imports', () => {
    const code = [
      "import { Hono } from 'hono'",
      "import { getPetsHandler } from './handlers'",
      '',
      'export const app = new Hono()',
      '',
      'export const api = app',
      "  .get('/pets', getPetsHandler)",
      "  .post('/pets', (c) => c.json('added'))",
      "  .get('/:slug', (c) => {})",
      '',
    ].join('\n')
    expect(writtenHandlers(code, names)).toStrictEqual(['postPetsHandler'])
  })

  it('names nothing in a file that does not parse', () => {
    expect(
      writtenHandlers("const getPetsHandler = defineHandler((c) => c.json('x')", names),
    ).toStrictEqual([])
  })
})

describe('registeredHandlers', () => {
  it('reads the name each route of an entry is registered by, behind its middleware, in each group', () => {
    const code = [
      "import { Hono } from 'hono'",
      "import { getPetsHandler, getReportsHandler2 } from './handlers'",
      '',
      "export const app = new Hono().basePath('/api')",
      '',
      "export const pets = app.get('/pets', auth, getPetsHandler).post('/pets', (c) => c.json(null))",
      '',
      "export const reports = app.get('/reports/:id', getReportsHandler2)",
      '',
      "app.on('PURGE', '/cache', purgeHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(registeredHandlers(code)).toStrictEqual([
      { method: 'get', path: '/pets', name: 'getPetsHandler' },
      { method: 'get', path: '/reports/:id', name: 'getReportsHandler2' },
      { method: 'purge', path: '/cache', name: 'purgeHandler' },
    ])
  })

  it('reads nothing of a file that does not parse', () => {
    expect(registeredHandlers("app.get('/pets', getPetsHandler")).toStrictEqual([])
  })
})

describe('mergeHandlerFile: a local of the user’s whose name ends in Handler', () => {
  const generated = [
    "import { Hono } from 'hono'",
    '',
    "export const petsHandler = new Hono().get('/pets', (c) => {})",
    '',
  ].join('\n')

  it('keeps the declaration and the route that refers to it, merge after merge', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "const listHandler = () => new Response('pets')",
      '',
      "export const petsHandler = new Hono().get('/pets', listHandler)",
      '',
    ].join('\n')
    const merged = mergeHandlerFile(existing, generated)
    expect(merged).toBe(existing)
    expect(mergeHandlerFile(merged, generated)).toBe(existing)
  })

  it('keeps a defineHandler handler the route refers to', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { defineHandler } from 'hono/handler'",
      '',
      "const listPetsHandler = defineHandler(async (c) => c.json(['kept']))",
      '',
      "export const petsHandler = new Hono().get('/pets', listPetsHandler)",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(existing)
  })

  it('keeps a handler declared under the name of its route when its route call refers to it', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { defineHandler } from 'hono/handler'",
      '',
      "export const getPetsHandler = defineHandler(async (c) => c.json(['kept']))",
      '',
      "export const petsHandler = new Hono().get('/pets', getPetsHandler)",
      '',
    ].join('\n')
    expect(
      mergeHandlerFile(existing, generated, [
        { method: 'get', path: '/pets', name: 'getPetsHandler' },
      ]),
    ).toBe(existing)
  })

  it('drops the Hono of an earlier run and a defineHandler handler nothing refers to', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { defineHandler } from 'hono/handler'",
      '',
      'export const deletePetsHandler = defineHandler(async (c) => c.body(null, 204))',
      '',
      "export const petHandler = new Hono().get('/pets', (c) => c.json(['kept']))",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        "export const petsHandler = new Hono().get('/pets', (c) => c.json(['kept']))",
        '',
      ].join('\n'),
    )
  })
})

describe('mergeHandlerFile: a local of the user’s named as the handler of a route added later (#216)', () => {
  it.each([
    ['after', ['/pets/summary', '/pets/count']],
    ['before', ['/pets/count', '/pets/summary']],
  ] as const)('leaves the new route its stub, added %s the route of the local', (_, paths) => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "const getPetsCountHandler = () => new Response('summary')",
      '',
      "export const petsHandler = new Hono().get('/pets/summary', getPetsCountHandler)",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      '',
      'export const petsHandler = new Hono()',
      ...paths.map((route) => `  .get('${route}', (c) => {})`),
      '',
    ].join('\n')
    const names = [
      { method: 'get', path: '/pets/summary', name: 'getPetsSummaryHandler' },
      { method: 'get', path: '/pets/count', name: 'getPetsCountHandler' },
    ]
    const merged = mergeHandlerFile(existing, generated, names)
    expect(merged).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        "const getPetsCountHandler = () => new Response('summary')",
        '',
        'export const petsHandler = new Hono()',
        ...paths.map((route) =>
          route === '/pets/summary'
            ? "  .get('/pets/summary', getPetsCountHandler)"
            : "  .get('/pets/count', (c) => {})",
        ),
        '',
      ].join('\n'),
    )
    expect(merged.split("new Response('summary')")).toHaveLength(2)
    expect(mergeHandlerFile(merged, generated, names)).toBe(merged)
  })

  it('is not carried to another file as the handler of the new route', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "const getCountHandler = () => new Response('summary')",
      '',
      "export const petsHandler = new Hono().get('/pets/summary', getCountHandler)",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const countHandler = new Hono().get('/count', (c) => {})",
      '',
    ].join('\n')
    const names = [{ method: 'get', path: '/count', name: 'getCountHandler' }]
    expect(mergeRouteBodies(existing, generated, undefined, names)).toBe(generated)
    expect(handlerRouteKeys(existing, names)).toStrictEqual(new Set(['get:/pets/summary']))
    expect(writtenHandlers(existing, names)).toStrictEqual([])
  })
})

describe('mergeRouteBodies: a local handler of the user’s, used by a route that moved', () => {
  it('is carried with the route', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "const listHandler = () => new Response('profiles')",
      '',
      "export const userProfilesHandler = new Hono().get('/user_profiles', listHandler)",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const userProfilesHandler = new Hono().get('/user_profiles', (c) => {})",
      '',
    ].join('\n')
    const merged = mergeRouteBodies(existing, generated, undefined)
    expect(merged).toBe(existing)
    expect(isCarriedWhole(existing, [merged])).toBe(true)
  })
})

describe('the comments the user wrote above what the generator writes (#177)', () => {
  it("keeps those of a handler file of split: 'handlers', at the top of the file and above each handler", () => {
    const names = [
      { method: 'get', path: '/pets', name: 'getPetsHandler' },
      { method: 'post', path: '/pets', name: 'postPetsHandler' },
    ]
    const generated = [
      "import { defineHandler } from 'hono/handler'",
      "import * as z from 'zod'",
      '',
      'export const getPetsHandler = defineHandler({ query: z.object({ limit: z.string() }) })(',
      '  async (c, { query }) => {},',
      ')',
      '',
      'export const postPetsHandler = defineHandler({ json: z.object({ name: z.string() }) })(',
      '  async (c, { json }) => {},',
      ')',
      '',
    ].join('\n')
    const header = ['// (1) a comment at the top of the file']
    const imports = ["import { defineHandler } from 'hono/handler'", "import * as z from 'zod'"]
    const getPets = [
      '// (2) a comment after the imports, about every handler of the file',
      '',
      '// (3) a comment above the JSDoc',
      '/** Lists the pets. */',
      '// (4) a comment between the JSDoc and the handler',
    ]
    const postPets = ['// above the stub, which is written again']
    const existing = [
      ...header,
      ...imports,
      '',
      ...getPets,
      'export const getPetsHandler = defineHandler({ query: z.object({ old: z.string() }) })(',
      '  async () => [],',
      ')',
      '',
      '// above the handler of an operation the document no longer has',
      'export const deletePetsHandler = defineHandler(async (c) => c.body(null, 204))',
      '',
      ...postPets,
      'export const postPetsHandler = defineHandler({ json: z.object({ name: z.string() }) })(',
      '  async (c, { json }) => {},',
      ')',
      '',
    ].join('\n')
    const merged = [
      ...header,
      ...imports,
      '',
      ...getPets,
      'export const getPetsHandler = defineHandler({ query: z.object({ limit: z.string() }) })(',
      '  async () => [],',
      ')',
      '',
      ...postPets,
      'export const postPetsHandler = defineHandler({ json: z.object({ name: z.string() }) })(',
      '  async (c, { json }) => {},',
      ')',
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated, names)).toBe(merged)
    expect(mergeHandlerFile(merged, generated, names)).toBe(merged)
  })

  it('keeps those of a handler file of split: true, above its Hono and above each route of it', () => {
    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {}).post('/pets', (c) => {})",
      '',
    ].join('\n')
    const existing = [
      '// The pets, kept in memory.',
      "import { Hono } from 'hono'",
      '',
      '/** The routes of the pets. */',
      'export const petsHandler = new Hono()',
      '  // (a) the list',
      '  /** Lists the pets. */',
      "  .get('/pets', (c) => c.json([]))",
      '  // (b) above a route of one line',
      "  .post('/pets', (c) => c.json({}, 201))",
      '',
    ].join('\n')
    const merged = [
      '// The pets, kept in memory.',
      "import { Hono } from 'hono'",
      '',
      '/** The routes of the pets. */',
      'export const petsHandler = new Hono()',
      '  // (a) the list',
      '  /** Lists the pets. */',
      "  .get('/pets', (c) => c.json([]))",
      '  // (b) above a route of one line',
      "  .post('/pets', (c) => c.json({}, 201))",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(merged)
    expect(mergeHandlerFile(merged, generated)).toBe(merged)
  })

  it('keeps those of the entry that registers the handlers, at its top and above app, api and the default export', () => {
    const generated = [
      "import { Hono } from 'hono'",
      "import { getPetsHandler, postPetsHandler } from './handlers'",
      '',
      "export const app = new Hono().basePath('/api')",
      '',
      "export const api = app.get('/pets', getPetsHandler).post('/pets', postPetsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    const existing = [
      '// (5) a comment at the top of the file',
      "import { Hono } from 'hono'",
      "import { getPetsHandler } from './handlers'",
      '',
      '// (6) a comment above app, e.g. why there is no onError',
      "export const app = new Hono().basePath('/api')",
      '',
      '// (7) a comment above api',
      "export const api = app.get('/pets', getPetsHandler)",
      '',
      '// (8) a comment above the default export',
      'export default app',
      '',
    ].join('\n')
    const merged = [
      '// (5) a comment at the top of the file',
      "import { Hono } from 'hono'",
      "import { getPetsHandler, postPetsHandler } from './handlers'",
      '',
      '// (6) a comment above app, e.g. why there is no onError',
      "export const app = new Hono().basePath('/api')",
      '',
      '// (7) a comment above api',
      "export const api = app.get('/pets', getPetsHandler).post('/pets', postPetsHandler)",
      '',
      '// (8) a comment above the default export',
      'export default app',
      '',
    ].join('\n')
    expect(mergeInlineAppFile(existing, generated)).toBe(merged)
    expect(mergeInlineAppFile(merged, generated)).toBe(merged)
  })

  it('keeps those above a handler of the app, and puts those above api above the first group once the app is split', () => {
    const generated = [
      "import { Hono } from 'hono'",
      "import { defineHandler } from 'hono/handler'",
      '',
      'export const app = new Hono()',
      '',
      'const getPetsHandler = defineHandler(async (c) => {})',
      '',
      "export const pets = app.get('/pets', getPetsHandler)",
      '',
      'const getUsersHandler = defineHandler(async (c) => {})',
      '',
      "export const users = app.get('/users', getUsersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    const existing = [
      "import { Hono } from 'hono'",
      "import { defineHandler } from 'hono/handler'",
      '',
      'export const app = new Hono()',
      '',
      '// kept in memory',
      '/** Lists the pets. */',
      'const getPetsHandler = defineHandler(async (c) => c.json([]))',
      '',
      'const getUsersHandler = defineHandler(async (c) => c.json([]))',
      '',
      '// every route of the app',
      "export const api = app.get('/pets', getPetsHandler).get('/users', getUsersHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeInlineAppFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        "import { defineHandler } from 'hono/handler'",
        '',
        'export const app = new Hono()',
        '',
        '// kept in memory',
        '/** Lists the pets. */',
        'const getPetsHandler = defineHandler(async (c) => c.json([]))',
        '',
        '// every route of the app',
        "export const pets = app.get('/pets', getPetsHandler)",
        '',
        'const getUsersHandler = defineHandler(async (c) => c.json([]))',
        '',
        "export const users = app.get('/users', getUsersHandler)",
        '',
        'export default app',
        '',
      ].join('\n'),
    )
  })

  it('puts those above a handler above it alone, not into a call of the user’s spelled as its route', () => {
    const names = [{ method: 'get', path: '/pets', name: 'getPetsHandler' }]
    const generated = [
      "import { defineHandler } from 'hono/handler'",
      '',
      'export const getPetsHandler = defineHandler(async (c) => {})',
      '',
    ].join('\n')
    const existing = [
      "import { defineHandler } from 'hono/handler'",
      "import { client } from '../client'",
      '',
      "const fetchPets = () => client.get('/pets', { timeout: 1000 })",
      '',
      '/** Lists the pets. */',
      'export const getPetsHandler = defineHandler(async (c) => c.json(await fetchPets()))',
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated, names)).toBe(existing)
  })

  it('keeps the one at the top of an entry merged by mergeAppFile', () => {
    const api = "export const api = app.route('/', petsHandler)"
    const existing = `// the entry of the app\n${entry([api])}`
    expect(mergeAppFile(existing, entry([api]))).toBe(existing)
  })
})

// What the user made of a handler: `.respondWith(...)` behind it (Hono's own way to make the
// response of what it returns), a function of theirs around it, or a handler of their own in its
// place. Each is kept, and the `defineHandler` it is built on takes the options of the document.
const MADE_OF_A_HANDLER = [
  [
    '.respondWith(...) behind it',
    'defineHandler({ query: z.object({ old: z.string() }) })(async () => []).respondWith((c, value) => c.json(value, 200))',
    'defineHandler({ query: z.object({ limit: z.string() }) })(async () => []).respondWith((c, value) => c.json(value, 200))',
  ],
  [
    '.respondWith(...) behind the stub',
    'defineHandler({ query: z.object({ old: z.string() }) })(async (c, { query }) => {}).respondWith((c, value) => c.html(value))',
    'defineHandler({ query: z.object({ limit: z.string() }) })(async (c, { query }) => {}).respondWith((c, value) => c.html(value))',
  ],
  [
    '.respondWith(...) behind one written without options',
    'defineHandler(auth, async () => []).respondWith((c, value) => c.json(value, 200))',
    'defineHandler({ query: z.object({ limit: z.string() }) })(auth, async () => []).respondWith((c, value) => c.json(value, 200))',
  ],
  [
    'a function of theirs around it',
    'withLog(defineHandler({ query: z.object({ old: z.string() }) })(async () => []))',
    'withLog(defineHandler({ query: z.object({ limit: z.string() }) })(async () => []))',
  ],
  ['a handler of their own in its place', 'listPets', 'listPets'],
] as const

/** The handler the document gives GET /pets now. */
const PETS_STUB =
  'defineHandler({ query: z.object({ limit: z.string() }) })(async (c, { query }) => {})'

const HANDLER_IMPORTS = [
  "import { defineHandler } from 'hono/handler'",
  "import * as z from 'zod'",
  '',
] as const

/** A handler file of `split: true` whose Hono registers `handler` for GET /pets. */
function petsHandlerFile(handler: string) {
  return [
    "import { Hono } from 'hono'",
    ...HANDLER_IMPORTS,
    `export const petsHandler = new Hono().get('/pets', ${handler})`,
    '',
  ].join('\n')
}

/** A handler file of `split: 'handlers'` that declares `handler` for GET /pets. */
function petsHandlerDeclared(handler: string) {
  return [...HANDLER_IMPORTS, `export const getPetsHandler = ${handler}`, ''].join('\n')
}

/** An inline app with `declarations` in front of its routes, `routes` chained on `app`. */
function inlineApp(declarations: readonly string[], routes: string) {
  return [
    "import { Hono } from 'hono'",
    ...HANDLER_IMPORTS,
    'export const app = new Hono()',
    '',
    ...declarations,
    `export const api = app${routes}`,
    '',
    'export default app',
    '',
  ].join('\n')
}

describe('what the user made of a handler: .respondWith(...) behind it, a function of theirs around it', () => {
  const names = [{ method: 'get', path: '/pets', name: 'getPetsHandler' }]

  it.each(MADE_OF_A_HANDLER)(
    "keeps a handler of split: 'handlers' with %s, under the options the document has now",
    (_, handler, merged) => {
      expect(
        mergeHandlerFile(petsHandlerDeclared(handler), petsHandlerDeclared(PETS_STUB), names),
      ).toBe(petsHandlerDeclared(merged))
    },
  )

  it.each(MADE_OF_A_HANDLER)(
    'takes a handler declared under the name of its route with %s into its route of split: true',
    (_, handler, merged) => {
      expect(
        mergeHandlerFile(petsHandlerDeclared(handler), petsHandlerFile(PETS_STUB), names),
      ).toBe(petsHandlerFile(merged))
    },
  )

  it.each(MADE_OF_A_HANDLER)(
    'keeps a handler written in its route of split: true with %s, under the options the document has now',
    (_, handler, merged) => {
      expect(mergeHandlerFile(petsHandlerFile(handler), petsHandlerFile(PETS_STUB))).toBe(
        petsHandlerFile(merged),
      )
    },
  )

  it.each(MADE_OF_A_HANDLER)(
    'keeps a handler of the inline app with %s, under the options the document has now',
    (_, handler, merged) => {
      const routes = ".get('/pets', getPetsHandler)"
      expect(
        mergeInlineAppFile(
          inlineApp([`const getPetsHandler = ${handler}`, ''], routes),
          inlineApp([`const getPetsHandler = ${PETS_STUB}`, ''], routes),
        ),
      ).toBe(inlineApp([`const getPetsHandler = ${merged}`, ''], routes))
    },
  )

  it('drops the handler with .respondWith(...) of a route the document no longer has, as one without', () => {
    const pets = 'const getPetsHandler = defineHandler(async () => [])'
    const existing = inlineApp(
      [
        pets,
        '',
        'const getOldHandler = defineHandler(async () => []).respondWith((c, value) => c.json(value))',
        '',
      ],
      ".get('/pets', getPetsHandler).get('/old', getOldHandler)",
    )
    const generated = inlineApp(
      ['const getPetsHandler = defineHandler(async (c) => {})', ''],
      ".get('/pets', getPetsHandler)",
    )
    expect(mergeInlineAppFile(existing, generated)).toBe(
      inlineApp([pets, ''], ".get('/pets', getPetsHandler)"),
    )
  })

  it('names a handler with .respondWith(...) or in a function of the user’s as theirs, not the stub', () => {
    const code = inlineApp(
      [
        'const getPetsHandler = defineHandler(async (c) => {}).respondWith((c, value) => c.html(value))',
        '',
        'const postPetsHandler = withLog(defineHandler(async (c) => {}))',
        '',
      ],
      ".get('/pets', getPetsHandler).post('/pets', postPetsHandler).get('/:slug', defineHandler(async (c) => {}).respondWith((c, value) => c.text(value)))",
    )
    const routeNames = [
      { method: 'get', path: '/pets', name: 'getPetsHandler' },
      { method: 'post', path: '/pets', name: 'postPetsHandler' },
      { method: 'get', path: '/:slug', name: 'getSlugHandler' },
    ]
    expect(writtenHandlers(code, routeNames)).toStrictEqual([
      'getPetsHandler',
      'postPetsHandler',
      'getSlugHandler',
    ])
  })
})

// What TypeScript lets the user write around a chain, which changes no value: the chain is read
// through it, and it stays around the regenerated chain (#232).
const TYPE_CHECKS = [
  ['satisfies', (chain: string) => `${chain} satisfies Pick<Hono, 'fetch'>`],
  ['as', (chain: string) => `${chain} as Hono`],
  ['<T>', (chain: string) => `<Hono>${chain}`],
  ['a non-null assertion', (chain: string) => `${chain}!`],
  ['parentheses', (chain: string) => `(${chain})`],
  ['several of them', (chain: string) => `(${chain} as unknown as Hono) satisfies Hono`],
] as const

/** A handler file whose Hono is `chain`. */
function chainFile(chain: string) {
  return `import { Hono } from 'hono'\n\nexport const petsHandler = ${chain}\n`
}

/** A handler file with a schema of its own, `schema`. */
function schemaFile(schema: string) {
  return `import { Hono } from 'hono'\nimport * as z from 'zod'\n\nexport const PetSchema = ${schema}\n\nexport const petsHandler = new Hono().get('/pets', (c) => {})\n`
}

/** An app entry of a split app whose first group is `pets`. */
function groupsEntry(pets: string) {
  return entry([
    `export const pets = ${pets}`,
    '',
    "export const users = app.route('/', usersHandler)",
  ])
}

/** An inline app: `app`, the handler of GET /pets, and `api`, the routes chained on `app`. */
function inlineChains(app: string, handler: string, api: string) {
  return [
    "import { Hono } from 'hono'",
    ...HANDLER_IMPORTS,
    `export const app = ${app}`,
    '',
    `const getPetsHandler = ${handler}`,
    '',
    `export const api = ${api}`,
    '',
    'export default app',
    '',
  ].join('\n')
}

describe('a type check around a chain (#232)', () => {
  it.each(TYPE_CHECKS)(
    'mergeHandlerFile keeps every handler of a chain under %s, and what is around it, run after run',
    (_, around) => {
      const existing = chainFile(
        around("new Hono().get('/pets', (c) => c.json(['kept'])).post('/pets', add)"),
      )
      const generated = chainFile(
        "new Hono().get('/pets', (c) => {}).post('/pets', (c) => {}).put('/pets', (c) => {})",
      )
      const merged = chainFile(
        around(
          "new Hono().get('/pets', (c) => c.json(['kept'])).post('/pets', add).put('/pets', (c) => {})",
        ),
      )
      expect(handlerRouteKeys(existing)).toStrictEqual(new Set(['post:/pets', 'get:/pets']))
      expect(mergeHandlerFile(existing, generated)).toBe(merged)
      expect(mergeHandlerFile(merged, generated)).toBe(merged)
    },
  )

  it('mergeHandlerFile keeps the handlers in front of a type check inside the chain', () => {
    const existing = chainFile(
      "(new Hono().get('/pets', (c) => c.json(['kept'])) as Hono).post('/pets', add)",
    )
    const generated = chainFile("new Hono().get('/pets', (c) => {}).post('/pets', (c) => {})")
    expect(mergeHandlerFile(existing, generated)).toBe(
      chainFile("new Hono().get('/pets', (c) => c.json(['kept'])).post('/pets', add)"),
    )
  })

  it('mergeHandlerFile keeps the relative import only the type check refers to', () => {
    const existing = chainFile("new Hono().get('/pets', (c) => {}) satisfies PetsApp").replace(
      '\n\n',
      "\nimport { type PetsApp } from '../types'\n\n",
    )
    expect(mergeHandlerFile(existing, chainFile("new Hono().get('/pets', (c) => {})"))).toBe(
      existing,
    )
  })

  it('mergeHandlerFile leaves no type check of the user’s on a schema the generated file declares', () => {
    const generated = schemaFile('z.object({ name: z.string() })')
    expect(
      mergeHandlerFile(schemaFile('z.object({ id: z.string() }) satisfies z.ZodType'), generated),
    ).toBe(generated)
  })

  it.each(TYPE_CHECKS)('mergeRouteBodies carries a handler from a chain under %s', (_, around) => {
    const kept = "new Hono().get('/pets', (c) => c.json(['kept']))"
    expect(
      mergeRouteBodies(
        chainFile(around(kept)),
        chainFile("new Hono().get('/pets', (c) => {})"),
        undefined,
      ),
    ).toBe(chainFile(kept))
  })

  it.each(TYPE_CHECKS)(
    'mergeAppFile writes api and the groups of a split app again under %s',
    (_, around) => {
      const mounts = "app.route('/', petsHandler)"
      const more = `${mounts}.route('/', usersHandler)`
      expect(
        mergeAppFile(
          entry([`export const api = ${around(mounts)}`]),
          entry([`export const api = ${more}`]),
        ),
      ).toBe(entry([`export const api = ${around(more)}`]))
      expect(mergeAppFile(groupsEntry(around(mounts)), groupsEntry(mounts))).toBe(
        groupsEntry(around(mounts)),
      )
    },
  )

  it.each(TYPE_CHECKS)(
    'mergeInlineAppFile keeps app, the middleware and the handlers of chains under %s, run after run',
    (_, around) => {
      const app = around('new Hono<Env>().use(logger())')
      const written = 'defineHandler({ query: z.object({ limit: z.string() }) })(async () => [])'
      const generated = inlineChains('new Hono()', PETS_STUB, "app.get('/pets', getPetsHandler)")
      const merged = inlineChains(
        app,
        written,
        around("app.use(auth).get('/pets', limit, getPetsHandler).notFound(missing)"),
      )
      expect(mergeInlineAppFile(merged, generated)).toBe(merged)
      // Written in its route, as before the handlers were declared apart.
      const inRoute = around(`app.use(auth).get('/pets', limit, ${written}).notFound(missing)`)
      expect(mergeInlineAppFile(inlineChains(app, PETS_STUB, inRoute), generated)).toBe(merged)
    },
  )

  it.each([
    [
      'around the chain',
      'new Hono<Env>().use(logger()) satisfies Hono<Env>',
      "new Hono<Env>().basePath('/api').use(logger()) satisfies Hono<Env>",
    ],
    [
      'around its start',
      '(new Hono() as Hono<Env>).use(logger())',
      "(new Hono() as Hono<Env>).basePath('/api').use(logger())",
    ],
  ])(
    'mergeInlineAppFile keeps a type check on app %s, with the basePath the config has now',
    (_, app, merged) => {
      const api = "app.get('/pets', getPetsHandler)"
      expect(
        mergeInlineAppFile(
          inlineChains(app, PETS_STUB, api),
          inlineChains("new Hono().basePath('/api')", PETS_STUB, api),
        ),
      ).toBe(inlineChains(merged, PETS_STUB, api))
    },
  )

  it('mergeInlineAppFile keeps a type check around the app the routes are chained on', () => {
    const api = "(app as unknown as Hono<Env>).use(auth).get('/pets', getPetsHandler)"
    expect(
      mergeInlineAppFile(
        inlineChains('new Hono()', PETS_STUB, api),
        inlineChains(
          'new Hono()',
          PETS_STUB,
          "app.get('/pets', getPetsHandler).post('/pets', addPet)",
        ),
      ),
    ).toBe(inlineChains('new Hono()', PETS_STUB, `${api}.post('/pets', addPet)`))
  })

  it.each([
    [
      'a function',
      '((c) => c.json([])) satisfies Handler',
      'defineHandler({ query: z.object({ limit: z.string() }) })(((c) => c.json([])) satisfies Handler)',
    ],
    [
      'a defineHandler',
      'defineHandler({ query: Old })((c) => c.json([])) as Handler',
      'defineHandler({ query: z.object({ limit: z.string() }) })((c) => c.json([])) as Handler',
    ],
  ])(
    'mergeInlineAppFile moves %s under a type check from its route to its declaration',
    (_, handler, merged) => {
      const api = "app.get('/pets', getPetsHandler)"
      expect(
        mergeInlineAppFile(
          inlineChains('new Hono()', PETS_STUB, `app.get('/pets', ${handler})`),
          inlineChains('new Hono()', PETS_STUB, api),
        ),
      ).toBe(inlineChains('new Hono()', merged, api))
    },
  )

  it('writtenHandlers and registeredHandlers read the routes of a chain under a type check', () => {
    const code = [
      "import { getUsersHandler, postUsersHandler } from './handlers'",
      '',
      'export const app = new Hono()',
      '',
      'export const api = app',
      "  .get('/users', getUsersHandler)",
      "  .post('/users', postUsersHandler as Handler)",
      "  .get('/pets', (c) => c.json([]))",
      "  .post('/pets', ((c) => c.json(null)) satisfies Handler) satisfies Pick<Hono, 'fetch'>",
      '',
    ].join('\n')
    expect(registeredHandlers(code)).toStrictEqual([
      { method: 'get', path: '/users', name: 'getUsersHandler' },
      { method: 'post', path: '/users', name: 'postUsersHandler' },
    ])
    expect(
      writtenHandlers(code, [
        { method: 'get', path: '/users', name: 'getUsersHandler' },
        { method: 'post', path: '/users', name: 'postUsersHandler' },
        { method: 'get', path: '/pets', name: 'getPetsHandler' },
        { method: 'post', path: '/pets', name: 'postPetsHandler' },
      ]),
    ).toStrictEqual(['getPetsHandler', 'postPetsHandler'])
  })
})

/** A handler file with `imports` above its Hono, which registers `handler` for GET /pets. */
function handlerFileOf(imports: readonly string[], handler = '(c) => {}') {
  return [
    ...imports,
    '',
    `export const petsHandler = new Hono().get('/pets', ${handler})`,
    '',
  ].join('\n')
}

/** An app entry with `imports` above its app, which it declares by `routes`. */
function entryOf(imports: readonly string[], routes: readonly string[]) {
  return [...imports, '', ...routes, '', 'export default app', ''].join('\n')
}

// An import that binds no name is there for what its module does as it loads.
describe('an import for its side effects (#233)', () => {
  const hono = "import { Hono } from 'hono'"
  const handlers = "import { petsHandler } from './handlers'"
  const mounts = ['const app = new Hono()', '', "export const api = app.route('/', petsHandler)"]
  const chained = [
    'export const app = new Hono()',
    '',
    "export const api = app.get('/pets', (c) => c.json(PetSchema))",
  ]

  it.each([
    ['below the others', [hono, handlers, "import './register-hooks'"]],
    ['above the others', ["import './instrument'", "import 'dotenv/config'", hono, handlers]],
    ['between them', [hono, "import './instrument'", handlers]],
    [
      'above them, under a comment',
      ['// Patches the modules below.', "import './instrument'", hono, handlers],
    ],
  ])('mergeAppFile keeps one %s where it is, run after run', (_, imports) => {
    const existing = entryOf(imports, mounts)
    expect(mergeAppFile(existing, entryOf([hono, handlers], mounts))).toBe(existing)
  })

  it('mergeHandlerFile keeps one, and takes away a component import nothing refers to', () => {
    const existing = handlerFileOf(
      [
        "import '../instrument'",
        hono,
        "import { OldSchema } from '../components'",
        "import { auth } from '../auth'",
        "import '../register-hooks'",
        "import { log } from '../log'",
      ],
      '(c) => c.json([auth, log])',
    )
    const merged = handlerFileOf(
      [
        "import '../instrument'",
        hono,
        "import { auth } from '../auth'",
        "import '../register-hooks'",
        "import { log } from '../log'",
      ],
      '(c) => c.json([auth, log])',
    )
    const generated = handlerFileOf([hono])
    expect(mergeHandlerFile(existing, generated)).toBe(merged)
    expect(mergeHandlerFile(merged, generated)).toBe(merged)
  })

  it.each([
    [
      'not beside a generated import that loads the module',
      "import { PetSchema } from '../components'",
      [],
    ],
    [
      'beside a generated `import type`, which loads nothing',
      "import type { Pet } from '../components'",
      ["import '../components'"],
    ],
  ])('mergeHandlerFile keeps one %s', (_, generatedImport, kept) => {
    expect(
      mergeHandlerFile(
        handlerFileOf([hono, "import '../components'"]),
        handlerFileOf([hono, generatedImport]),
      ),
    ).toBe(handlerFileOf([hono, generatedImport, ...kept]))
  })

  it('mergeInlineAppFile keeps one above the components the app imports', () => {
    const components = "import { PetSchema } from './components'"
    const existing = entryOf([hono, "import './instrument'", components], chained)
    expect(mergeInlineAppFile(existing, entryOf([hono, components], chained))).toBe(existing)
  })

  it('is carried with the handlers of a file whose routes moved, which can be deleted then', () => {
    const generated = handlerFileOf([hono])
    const existing = handlerFileOf([hono, "import '../register-hooks'"], '(c) => c.json(null)')
    const merged = mergeRouteBodies(existing, generated, undefined)
    expect(merged).toBe(existing)
    expect(isCarriedWhole(existing, [merged])).toBe(true)
    // The file of a stub has no handler to carry it with.
    expect(isCarriedWhole(existing, [generated])).toBe(false)
  })
})

/** A handler file with a query validator, whose Hono is `chain`, under the user's `imports`. */
function guardedFile(chain: string, imports: readonly string[] = []) {
  return [
    "import { Hono } from 'hono'",
    "import { sValidator } from '@hono/standard-validator'",
    ...imports,
    '',
    `export const petsHandler = ${chain}`,
    '',
  ].join('\n')
}

// A route that loses the middleware in front of it answers everyone.
describe('the middleware in front of a handler', () => {
  const auth = "import { auth } from '../auth'"
  const generated = guardedFile(
    "new Hono().get('/pets', sValidator('query', NewQuery), (c) => {}).post('/pets', (c) => {})",
  )

  it.each([
    [
      'behind the validators',
      "'/pets', sValidator('query', Query), auth, (c) => c.json([])",
      "'/pets', sValidator('query', NewQuery), auth, (c) => c.json([])",
    ],
    [
      'in front of the validators',
      "'/pets', auth, sValidator('query', Query), (c) => c.json([])",
      "'/pets', auth, sValidator('query', NewQuery), (c) => c.json([])",
    ],
    [
      'in front of a stub',
      "'/pets', sValidator('query', Query), auth, (c) => {}",
      "'/pets', sValidator('query', NewQuery), auth, (c) => {}",
    ],
    [
      'where the document had no validator',
      "'/pets', auth, (c) => c.json([])",
      "'/pets', auth, sValidator('query', NewQuery), (c) => c.json([])",
    ],
    [
      'around a validator that is gone',
      "'/pets', first, sValidator('header', Header), auth, sValidator('query', Query), last, (c) => c.json([])",
      "'/pets', first, auth, sValidator('query', NewQuery), last, (c) => c.json([])",
    ],
    [
      'several, a list and a function written in place',
      "'/pets', auth, ...guards, async (c, next) => next(), sValidator('query', Query), (c) => c.json([])",
      "'/pets', auth, ...guards, async (c, next) => next(), sValidator('query', NewQuery), (c) => c.json([])",
    ],
    [
      'with the comments on it, and on the handler',
      "\n    '/pets', // the pets\n    // Only with a session.\n    auth, // 401\n    sValidator('query', Query), // checked\n    // Every one.\n    (c) => c.json([]),\n  ",
      "'/pets', \n// Only with a session.\n    auth, // 401\nsValidator('query', NewQuery), \n// Every one.\n(c) => c.json([])",
    ],
  ])('stays %s, run after run', (_, args, merged) => {
    const kept = guardedFile(`new Hono().get(${merged}).post('/pets', (c) => {})`, [auth])
    expect(
      mergeHandlerFile(
        guardedFile(`new Hono().get(${args}).post('/pets', (c) => {})`, [auth]),
        generated,
      ),
    ).toBe(kept)
    expect(mergeHandlerFile(kept, generated)).toBe(kept)
  })

  it.each([
    [
      'of another module',
      "validator('query', check)",
      "import { validator } from 'hono/validator'",
    ],
    [
      'of a library the generator does not write',
      "zValidator('query', Query)",
      "import { zValidator } from '@hono/zod-validator'",
    ],
  ])('keeps a validator %s, which is the user’s', (_, validator, from) => {
    const merged = (own: string) =>
      guardedFile(
        `new Hono().get('/pets', ${own}, sValidator('query', NewQuery), (c) => {}).post('/pets', (c) => {})`,
        [from],
      )
    expect(
      mergeHandlerFile(
        guardedFile(`new Hono().get('/pets', ${validator}, (c) => {})`, [from]),
        generated,
      ),
    ).toBe(merged(validator))
  })

  it('stays in front of a validator that comes in between those it stood between', () => {
    const route = (header: string) =>
      guardedFile(
        `new Hono().get('/pets', sValidator('param', Param), auth, ${header}sValidator('query', Query), (c) => c.json([]))`,
        [auth],
      )
    const header = "sValidator('header', Header), "
    expect(
      mergeHandlerFile(route(''), route(header).replace('auth, ', '').replace(`${auth}\n`, '')),
    ).toBe(route(header))
  })

  it('writes the validators again, under whatever name the file imports theirs', () => {
    const from = "import { sValidator as check } from '@hono/standard-validator'"
    expect(
      mergeHandlerFile(
        guardedFile("new Hono().get('/pets', check('query', Query), auth, (c) => c.json([]))", [
          from,
          auth,
        ]),
        generated,
      ),
    ).toBe(
      guardedFile(
        "new Hono().get('/pets', sValidator('query', NewQuery), auth, (c) => c.json([])).post('/pets', (c) => {})",
        [auth],
      ),
    )
  })

  it('keeps a function of the file that has the name of a validator', () => {
    const own = [
      "import { Hono } from 'hono'",
      '',
      'const sValidator = createMiddleware(async (c, next) => next())',
      '',
      "export const petsHandler = new Hono().get('/pets', sValidator('query'), (c) => c.json([]))",
      '',
    ].join('\n')
    expect(mergeHandlerFile(own, chainFile("new Hono().get('/pets', (c) => {})"))).toBe(own)
  })
})

describe('what the user chained on the Hono of a handler file, and what it starts from', () => {
  const generated = chainFile(
    "new Hono().get('/pets', (c) => {}).get('/pets/new', (c) => {}).post('/pets', (c) => {})",
  )

  it.each([
    [
      'a typed start and a middleware in front of every route',
      "new Hono<Env>().use(auth).post('/pets', add)",
      "new Hono<Env>().use(auth).get('/pets', (c) => {}).get('/pets/new', (c) => {}).post('/pets', add)",
    ],
    [
      'a middleware between two routes',
      "new Hono().get('/pets', list).use(auth).post('/pets', add)",
      "new Hono().get('/pets', list).use(auth).get('/pets/new', (c) => {}).post('/pets', add)",
    ],
    [
      'a middleware in front of a route the document no longer has',
      "new Hono().get('/pets', list).use(auth).delete('/pets', drop)",
      "new Hono().get('/pets', list).use(auth).get('/pets/new', (c) => {}).post('/pets', (c) => {})",
    ],
    [
      'the error handler and the sub-app behind the routes',
      "new Hono().get('/pets', list).post('/pets', add).route('/pets/admin', admin).onError(report)",
      "new Hono().get('/pets', list).get('/pets/new', (c) => {}).post('/pets', add).route('/pets/admin', admin).onError(report)",
    ],
    [
      'a sub-app mounted at the root, under the name of a handler file',
      "new Hono().route('/', adminHandler).get('/pets', list)",
      "new Hono().route('/', adminHandler).get('/pets', list).get('/pets/new', (c) => {}).post('/pets', (c) => {})",
    ],
    [
      'calls for several methods or paths',
      "new Hono().all('/pets/*', auth).on(['GET', 'POST'], ['/pets', '/pets/new'], limit).get('/pets', list)",
      "new Hono().all('/pets/*', auth).on(['GET', 'POST'], ['/pets', '/pets/new'], limit).get('/pets', list).get('/pets/new', (c) => {}).post('/pets', (c) => {})",
    ],
    [
      'a middleware registered for a route in a call of its own',
      "new Hono().get('/pets', auth).get('/pets', list)",
      "new Hono().get('/pets', auth).get('/pets', list).get('/pets/new', (c) => {}).post('/pets', (c) => {})",
    ],
    [
      'a middleware registered for one method, under a path with a *',
      "new Hono().on('GET', '/pets/*', auth).get('/pets', list).post('/pets*', limit).post('/pets', add)",
      "new Hono().on('GET', '/pets/*', auth).get('/pets', list).post('/pets*', limit).get('/pets/new', (c) => {}).post('/pets', add)",
    ],
    [
      'the comments on them',
      "new Hono()\n  // Only with a session.\n  .use(auth) // 401\n  // Lists.\n  .get('/pets', list) // all of them\n  // Reports.\n  .onError(report)",
      "new Hono()\n  // Only with a session.\n  .use(auth) // 401\n\n  // Lists.\n  .get('/pets', list).get('/pets/new', (c) => {}).post('/pets', (c) => {})\n  // Reports.\n  .onError(report)",
    ],
    [
      'a function around the Hono, with the routes in it',
      "withDocs(new Hono().get('/pets', list))",
      "withDocs(new Hono().get('/pets', list)).get('/pets', (c) => {}).get('/pets/new', (c) => {}).post('/pets', (c) => {})",
    ],
  ])('keeps %s, run after run', (_, chain, merged) => {
    expect(mergeHandlerFile(chainFile(chain), generated)).toBe(chainFile(merged))
    expect(mergeHandlerFile(chainFile(merged), generated)).toBe(chainFile(merged))
  })

  it('reads a path with a * as a route where the document has it, or had it and it is a stub', () => {
    const file = "new Hono().get('/files/*', send).get('/pets', list)"
    const stubs = "new Hono().get('/files/*', (c) => {}).get('/pets', (c) => {})"
    expect(mergeHandlerFile(chainFile(file), chainFile(stubs))).toBe(chainFile(file))
    expect(mergeHandlerFile(chainFile(stubs), generated)).toBe(generated)
  })

  it('moves a middleware with the first of the routes it stands in front of', () => {
    const merged = chainFile(
      "new Hono().use(first).use(second).get('/c', c3).get('/b', b2).get('/a', a1).notFound(missing)",
    )
    const reordered = chainFile(
      "new Hono().get('/c', (c) => {}).get('/b', (c) => {}).get('/a', (c) => {})",
    )
    expect(
      mergeHandlerFile(
        chainFile(
          "new Hono().get('/a', a1).use(first).get('/b', b2).use(second).get('/c', c3).notFound(missing)",
        ),
        reordered,
      ),
    ).toBe(merged)
    expect(mergeHandlerFile(merged, reordered)).toBe(merged)
  })

  it.each([
    ['a function of the user’s', ["import { createApp } from '../app'", ''], 'createApp()'],
    [
      'a factory',
      [
        "import { createFactory } from 'hono/factory'",
        '',
        'const factory = createFactory<Env>()',
        '',
      ],
      'factory.createApp()',
    ],
  ])('starts from %s, and imports no Hono for it', (_, above, start) => {
    const existing = [
      ...above,
      `export const petsHandler = ${start}.get('/pets', list).get('/pets/new', add).post('/pets', add)`,
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(existing)
  })

  it('starts from a Hono the file declares, behind what is called on it', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'const app = new Hono<Env>()',
      '',
      'app.use(auth)',
      '',
      "export const petsHandler = app.get('/pets', list).get('/pets/new', add).post('/pets', add)",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(existing)
  })

  it('keeps a sub-app the file declares and mounts, with the comments on its routes once', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'const adminHandler = new Hono()',
      '  // Every pet.',
      "  .get('/pets', listAll)",
      '',
      "export const petsHandler = new Hono().get('/pets', list).route('/admin', adminHandler)",
      '',
    ].join('\n')
    const merged = existing.replace(
      '.route(',
      ".get('/pets/new', (c) => {}).post('/pets', (c) => {}).route(",
    )
    expect(mergeHandlerFile(existing, generated)).toBe(merged)
    expect(mergeHandlerFile(merged, generated)).toBe(merged)
  })

  it('takes nothing from a Hono of an earlier run that has no route of the document', () => {
    expect(
      mergeHandlerFile(
        `${chainFile("new Hono().get('/pets', list)")}\nexport const adminHandler = new Hono().use(auth).get('/admin', listAll)\n`,
        generated,
      ),
    ).toBe(
      chainFile(
        "new Hono().get('/pets', list).get('/pets/new', (c) => {}).post('/pets', (c) => {})",
      ),
    )
  })

  it('keeps the handlers of the file from a Hono of the user’s behind it, with a route of the same path', () => {
    const own = "export const admin = new Hono().get('/pets', listAll)"
    const hono = "import { Hono } from 'hono'"
    expect(
      mergeHandlerFile(
        [hono, "export const petsHandler = new Hono().get('/pets', list)", own, ''].join('\n\n'),
        generated,
      ),
    ).toBe(
      [
        hono,
        own,
        "export const petsHandler = new Hono().get('/pets', list).get('/pets/new', (c) => {}).post('/pets', (c) => {})\n",
      ].join('\n\n'),
    )
  })
})

/** The imports of a handler file whose handlers a `defineHandler` makes, behind `own`. */
function importsBehind(...own: readonly string[]) {
  return [
    ...own,
    "import { defineHandler } from 'hono/handler'",
    "import { auth } from '../auth'",
    '',
  ]
}

describe('the middleware of a handler file whose handlers are declared apart now, and back', () => {
  const names = [
    { method: 'get', path: '/pets', name: 'getPetsHandler' },
    { method: 'post', path: '/pets', name: 'postPetsHandler' },
  ]
  const hono = "import { Hono } from 'hono'"
  const apart = [
    "import { defineHandler } from 'hono/handler'",
    '',
    'export const getPetsHandler = defineHandler({ query: NewQuery })(async (c, { query }) => {})',
    '',
    'export const postPetsHandler = defineHandler(async (c) => {})',
    '',
  ].join('\n')

  it.each([
    [
      'a handler of defineHandler',
      'auth, defineHandler({ query: Query })((c, { query }) => c.json([]))',
      'defineHandler({ query: NewQuery })(auth, (c, { query }) => c.json([]))',
    ],
    [
      'one with middleware of its own, and a response made of what it returns',
      'auth, defineHandler({ query: Query })(limit, list).respondWith(toHtml)',
      'defineHandler({ query: NewQuery })(auth, limit, list).respondWith(toHtml)',
    ],
    [
      'a bare function, behind a validator',
      "sValidator('query', Query), auth, (c) => c.json([])",
      'defineHandler({ query: NewQuery })(auth, (c) => c.json([]))',
    ],
    [
      'the stub',
      'auth, defineHandler({ query: Query })(async (c, { query }) => {})',
      'defineHandler({ query: NewQuery })(auth, async (c, { query }) => {})',
    ],
    [
      'a handler of the user’s own',
      'auth, listPets',
      'defineHandler({ query: NewQuery })(auth, listPets)',
    ],
  ])('goes in front of %s, in its defineHandler', (_, registered, declared) => {
    const merged = [
      ...importsBehind(),
      `export const getPetsHandler = ${declared}`,
      '',
      'export const postPetsHandler = defineHandler(async (c) => {})',
      '',
    ].join('\n')
    const file = [
      ...importsBehind(hono, "import { sValidator } from '@hono/standard-validator'"),
      `export const petsHandler = new Hono().get('/pets', ${registered})`,
      '',
    ].join('\n')
    expect(mergeHandlerFile(file, apart, names)).toBe(merged)
    expect(mergeHandlerFile(merged, apart, names)).toBe(merged)
  })

  it('stays with its handler where the file is a Hono with routes again', () => {
    const file = [
      ...importsBehind(),
      'export const getPetsHandler = defineHandler({ query: Query })(auth, () => [])',
      '',
    ].join('\n')
    expect(
      mergeHandlerFile(
        file,
        [
          hono,
          "import { defineHandler } from 'hono/handler'",
          '',
          "export const petsHandler = new Hono().get('/pets', defineHandler({ query: NewQuery })(async (c, { query }) => {}))",
          '',
        ].join('\n'),
        names,
      ),
    ).toBe(
      [
        ...importsBehind(hono),
        "export const petsHandler = new Hono().get('/pets', defineHandler({ query: NewQuery })(auth, () => []))",
        '',
      ].join('\n'),
    )
  })

  it.each([
    ['nothing but its routes', "new Hono<Env>().get('/pets', auth, list)", []],
    [
      'middleware, an error handler and a sub-app',
      "new Hono().use(auth).get('/pets', list).route('/admin', admin).onError(report)",
      ['.use(...)', '.route(...)', '.onError(...)'],
    ],
    [
      'a middleware registered for a route in a call of its own',
      "new Hono().get('/pets', auth).get('/pets', list)",
      ['.get(...)'],
    ],
    [
      'a middleware registered for one method, under a path with a *',
      "new Hono().on('GET', '/pets/*', auth).get('/pets', list)",
      ['.on(...)'],
    ],
    ['a start of the user’s', "createApp().get('/pets', list)", ['createApp()']],
  ])('chainedCalls finds what has no place there: a Hono with %s', (_, chain, calls) => {
    expect(chainedCalls(chainFile(chain), names)).toStrictEqual(calls)
  })

  it('chainedCalls finds no route of the document, one whose path has a * among them', () => {
    expect(
      chainedCalls(chainFile("new Hono().get('/files/*', send)"), [
        { method: 'get', path: '/files/*', name: 'getFilesHandler' },
      ]),
    ).toStrictEqual([])
  })

  it('chainedCalls finds nothing in a file of declared handlers, in a sub-app of the user’s, or where the file does not parse', () => {
    expect(chainedCalls(apart, names)).toStrictEqual([])
    expect(
      chainedCalls("export const admin = new Hono().use(auth).get('/pets', list)\n", names),
    ).toStrictEqual([])
    expect(
      chainedCalls("export const petsHandler = new Hono().use(auth).get('/pets', list\n", names),
    ).toStrictEqual([])
  })
})

describe('mergeRouteBodies: the middleware of a route that moved', () => {
  const hono = "import { Hono } from 'hono'"
  /** The handler file of `/user-profiles`, its Hono `chain`, under `above`. */
  const profiles = (chain: string, above: readonly string[] = [hono]) =>
    [...above, '', `export const userProfilesHandler = ${chain}`, ''].join('\n')

  it('is carried with its handler, and with what is chained in front of them and what that needs', () => {
    const above = [
      hono,
      "import { createMiddleware } from 'hono/factory'",
      "import { limit } from '../limit'",
    ]
    const auth = 'const auth = createMiddleware(async (c, next) => next())'
    const existing = profiles(
      "new Hono<Env>().use(auth).get('/user_profiles', limit, (c) => c.json([]))",
      [...above, "import { unused } from '../unused'", '', auth],
    )
    const carried = mergeRouteBodies(
      existing,
      profiles("new Hono().get('/user_profiles', (c) => {})"),
      undefined,
    )
    expect(carried).toBe(
      profiles("new Hono<Env>().use(auth).get('/user_profiles', limit, (c) => c.json([]))", [
        ...above,
        '',
        auth,
      ]),
    )
  })

  it('stands in front of the routes that moved, behind the others of the file it is in now', () => {
    expect(
      mergeRouteBodies(
        profiles("new Hono().use(auth).get('/user_profiles', list).onError(report)"),
        profiles("new Hono().get('/user-profiles', (c) => {}).get('/user_profiles', (c) => {})"),
        undefined,
      ),
    ).toBe(
      profiles(
        "new Hono().get('/user-profiles', (c) => {}).use(auth).get('/user_profiles', list).onError(report)",
      ),
    )
  })

  it('is not carried again once the file it moved to has the route', () => {
    const generated = profiles("new Hono().get('/user_profiles', (c) => {})")
    // The file it moved from is still there, for a helper that could not be carried.
    const from = profiles("new Hono().use(auth).get('/user_profiles', limit, list)")
    const own = mergeRouteBodies(from, generated, undefined)
    expect(own).toBe(from)
    expect(mergeRouteBodies(from, generated, own)).toBe(generated)
    expect(mergeHandlerFile(own, generated)).toBe(own)
    // Nor is what a stub has in front of it.
    const stub = profiles("new Hono().use(auth).get('/user_profiles', (c) => {})")
    expect(mergeRouteBodies(stub, generated, stub)).toBe(generated)
    // A handler that was left behind when its route moved is.
    expect(mergeRouteBodies(from, generated, generated)).toBe(from)
  })
})

/** The entry of `defineHandler`: `app` and `api`, under the imports `above`. */
function appFile(app: string, api: string, above: readonly string[]) {
  return entryOf(
    ["import { Hono } from 'hono'", ...above],
    [`export const app = ${app}`, '', `export const api = ${api}`],
  )
}

describe('mergeInlineAppFile: what the user made of app, and chained on api', () => {
  const imported = ["import { getPetsHandler } from './handlers'"]
  const mounted = ["import { petsHandler, usersHandler } from './handlers'"]
  const route = "app.get('/pets', getPetsHandler)"

  it('keeps an app of the user’s own making, and imports no Hono for it', () => {
    const existing = entryOf(
      ["import { createApp } from './create-app'", ...imported],
      ['export const app = createApp()', '', `export const api = ${route}`],
    )
    const generated = appFile('new Hono()', route, imported)
    const merged = mergeInlineAppFile(existing, generated)
    expect(merged).toBe(
      entryOf(
        [...imported, "import { createApp } from './create-app'"],
        ['export const app = createApp()', '', `export const api = ${route}`],
      ),
    )
    expect(mergeInlineAppFile(merged, generated)).toBe(merged)
  })

  it.each([
    [
      'a route of the user’s and a sub-app at the root',
      "new Hono().get('/health', (c) => c.text('ok')).route('/', adminHandler)",
      "new Hono().basePath('/api').get('/health', (c) => c.text('ok')).route('/', adminHandler)",
    ],
    [
      'a middleware on each side of the basePath',
      "new Hono().use('/api/pets/*', auth).basePath('/old').use(logger())",
      "new Hono().use('/api/pets/*', auth).basePath('/api').use(logger())",
    ],
    [
      'a middleware, behind the basePath the config has now',
      "new Hono().use('/pets/*', auth)",
      "new Hono().basePath('/api').use('/pets/*', auth)",
    ],
  ])('keeps on app %s, run after run', (_, app, merged) => {
    const generated = appFile("new Hono().basePath('/api')", route, imported)
    expect(mergeInlineAppFile(appFile(app, route, imported), generated)).toBe(
      appFile(merged, route, imported),
    )
    expect(mergeInlineAppFile(appFile(merged, route, imported), generated)).toBe(
      appFile(merged, route, imported),
    )
  })

  it.each([
    [
      'in front of the handler files it stands in front of',
      "app.use(first).route('/', petsHandler).use(second).route('/', usersHandler).notFound(missing)",
    ],
    [
      'in front of the first, a sub-app of the user’s among them',
      "app.use(auth).route('/admin', admin).route('/', petsHandler).route('/', usersHandler)",
    ],
  ])('keeps a middleware on api %s', (_, api) => {
    const existing = appFile('new Hono()', api, mounted)
    expect(
      mergeInlineAppFile(
        existing,
        appFile('new Hono()', "app.route('/', petsHandler).route('/', usersHandler)", mounted),
      ),
    ).toBe(existing)
  })

  it('keeps one registered for one method, under a path with a *, on api or in a chain of its own', () => {
    const generated = appFile('new Hono()', route, imported)
    const merged = appFile(
      'new Hono()',
      "app.on('GET', '/pets/*', auth).get('/pets', getPetsHandler)",
      imported,
    )
    expect(mergeInlineAppFile(merged, generated)).toBe(merged)
    const apart = appFile('new Hono()', route, [
      ...imported,
      "import { auth } from './auth'",
    ]).replace(
      'export const api',
      "const guarded = app.on('GET', '/pets/*', auth)\n\nexport const api",
    )
    expect(mergeInlineAppFile(apart, generated)).toBe(
      appFile('new Hono()', "app.on('GET', '/pets/*', auth).get('/pets', getPetsHandler)", [
        ...imported,
        "import { auth } from './auth'",
      ]),
    )
  })

  it('keeps one in front of the routes when the handler files are mounted no more', () => {
    expect(
      mergeInlineAppFile(
        appFile('new Hono()', "app.use(auth).route('/', petsHandler).notFound(missing)", [
          "import { petsHandler } from './handlers'",
        ]),
        appFile('new Hono()', route, imported),
      ),
    ).toBe(
      appFile(
        'new Hono()',
        "app.use(auth).get('/pets', getPetsHandler).notFound(missing)",
        imported,
      ),
    )
  })

  it('keeps one registered for a route in a call of its own, in front of the handler', () => {
    const existing = appFile(
      'new Hono()',
      "app.get('/pets', auth).get('/pets', getPetsHandler)",
      imported,
    )
    expect(mergeInlineAppFile(existing, appFile('new Hono()', route, imported))).toBe(existing)
  })

  it('keeps the comments in a route, and those on the routes of a sub-app once', () => {
    const generated = appFile('new Hono()', route, imported)
    const existing = appFile(
      'new Hono()',
      "app.get('/pets', \n// Only with a session.\nauth, // 401\n\n// Every one.\ngetPetsHandler)",
      [...imported, '', 'const admin = new Hono()', '  // Every pet.', "  .get('/pets', listAll)"],
    )
    expect(mergeInlineAppFile(existing, generated)).toBe(existing)
  })
})

describe('mergeBarrelFile', () => {
  const client = "export * from './client'\n"

  it.each([
    ['writes the client into an empty barrel', '', client],
    [
      'adds the client to what the barrel exports, under it',
      "// the helpers of the app\nexport * from './format'\n",
      "// the helpers of the app\nexport * from './format'\nexport * from './client'\n",
    ],
    ['keeps a barrel that exports the client already', client, client],
    [
      'keeps a barrel that exports the client by its file already',
      "export { client } from './client.ts'\n",
      "export { client } from './client.ts'\n",
    ],
    [
      'keeps a barrel that does not parse',
      "export * from './format\n",
      "export * from './format\n",
    ],
  ])('%s', (_, existing, merged) => {
    expect(mergeBarrelFile(existing, client)).toBe(merged)
  })
})

describe('the line breaks in what the user wrote (#248)', () => {
  const kept = [
    'const note = `first',
    '',
    '',
    'second`',
    '',
    '/* one',
    '',
    '',
    'two */',
    "const quote = 'b'",
  ]

  it('mergeHandlerFile keeps the line breaks in a template literal and a comment', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      ...kept,
      '',
      '',
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => c.text(note + quote))",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {})",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(
      [
        "import { Hono } from 'hono'",
        '',
        ...kept,
        '',
        "export const petsHandler = new Hono().get('/pets', (c) => c.text(note + quote))",
        '',
      ].join('\n'),
    )
  })

  it('mergeHandlerFile keeps them in a handler body', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => c.text(`first",
      '',
      '',
      '',
      'second`))',
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const petsHandler = new Hono().get('/pets', (c) => {})",
      '',
    ].join('\n')
    expect(mergeHandlerFile(existing, generated)).toBe(existing)
  })

  it('mergeInlineAppFile keeps them', () => {
    const generated = [
      "import { Hono } from 'hono'",
      '',
      'export const app = new Hono()',
      '',
      "export const api = app.get('/pets', (c) => {})",
      '',
      'export default app',
      '',
    ].join('\n')
    const existing = [
      "import { Hono } from 'hono'",
      '',
      ...kept,
      '',
      'export const app = new Hono()',
      '',
      "export const api = app.get('/pets', (c) => c.text(note + quote))",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeInlineAppFile(existing, generated)).toBe(existing)
  })

  it('mergeAppFile keeps them', () => {
    const existing = [
      "import { Hono } from 'hono'",
      "import { petsHandler } from './handlers'",
      '',
      ...kept,
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', petsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      "import { petsHandler } from './handlers'",
      '',
      'const app = new Hono()',
      '',
      "export const api = app.route('/', petsHandler)",
      '',
      'export default app',
      '',
    ].join('\n')
    expect(mergeAppFile(existing, generated)).toBe(existing)
  })

  it('mergeRouteBodies keeps them in a helper carried with a handler whose route moved', () => {
    const existing = [
      "import { Hono } from 'hono'",
      '',
      'const note = `first',
      '',
      '',
      'second`',
      '',
      "export const userProfilesHandler = new Hono().get('/user_profiles', (c) => c.text(note))",
      '',
    ].join('\n')
    const generated = [
      "import { Hono } from 'hono'",
      '',
      "export const userProfilesHandler = new Hono().get('/user_profiles', (c) => {})",
      '',
    ].join('\n')
    expect(mergeRouteBodies(existing, generated, undefined)).toBe(existing)
  })
})
