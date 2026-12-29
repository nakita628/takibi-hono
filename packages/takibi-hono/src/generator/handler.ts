import type {
  ComponentAdapter,
  Components,
  OpenAPI,
  Operation,
  Parameter,
  ParamIn,
  Schema,
  SchemaLib,
  ToExpressionOptions,
} from 'oas-truth'
import {
  isRecord,
  makeSchemaIdentifiers,
  makeSchemaReplacements,
  resolveParameter,
  resolveRequestBody,
  resolveResponse,
  schemaRefToName,
  toIdentifierPascalCase,
  valueToCode,
} from 'oas-truth'

import type { ImportEntry } from '../helper/imports.js'
import { withImports } from '../helper/imports.js'
import { getLibrary, makeInlineAdapter, makeLibraryImports } from '../helper/library.js'
import type { Route } from '../helper/operations.js'
import { pointerTarget, wireName } from '../helper/operations.js'
import { freeName, toHandlerVarName, toOperationVarName } from '../utils/index.js'

type HandlerContext = {
  readonly lib: SchemaLib
  /** hono-openapi (`describeRoute` + `validator`) instead of the plain Hono validator middleware. */
  readonly openapi: boolean
  /**
   * The document: its components, and the Objects the `$ref`s of a route name, which may be
   * anywhere in it (`#/paths/...`, where swagger-parser's `bundle` points a reference it read
   * twice).
   */
  readonly document: OpenAPI
  /** `#/components/responses/*` become `<X>Response` identifiers (the responses module is generated). */
  readonly responseRefs: boolean
  /** Component identifiers the handler may reference, with their module specifier. */
  readonly imports: readonly ImportEntry[]
  /**
   * `defineHandler: { split: true }`: the handler of each route is written in the route,
   * `defineHandler({...})(handler)`, in place of the validator middleware.
   */
  readonly inline?: boolean | undefined
  /**
   * `defineHandler: { split: 'handlers' }`: the name of the handler of each route, by
   * {@link routeKey}, under which the handler file exports it,
   * `export const getPetsHandler = defineHandler({...})(handler)`, for the app entry to
   * register, in place of a `new Hono()` of its own.
   */
  readonly handlers?: ReadonlyMap<string, string> | undefined
}

/** The request targets `defineHandler` validates, in the order its options are written. */
const DEFINE_HANDLER_TARGETS = ['param', 'query', 'header', 'cookie', 'form', 'json'] as const

/** The Operation Object fields `describeRoute` documents; parameters and bodies come from the validators. */
const DESCRIBE_ROUTE_KEYS: ReadonlySet<string> = new Set([
  'tags',
  'summary',
  'description',
  'externalDocs',
  'operationId',
  'responses',
  'deprecated',
  'security',
  'servers',
])

const PARAMETER_LOCATIONS = ['path', 'query', 'header', 'cookie'] as const

/** Hono's chain covers these; `trace` goes through `.on('METHOD', ...)`. */
const CHAIN_METHODS: ReadonlySet<string> = new Set([
  'get',
  'post',
  'put',
  'delete',
  'options',
  'patch',
])

/**
 * `text` as a single-quoted string literal, the quote the formatter writes: a path is the
 * document's to spell, and may hold a quote (`/Packages(Id='{id}')`) or a backslash.
 */
function quote(text: string) {
  return `'${JSON.stringify(text)
    .slice(1, -1)
    .replaceAll("'", String.raw`\'`)}'`
}

function makeRouteCall(method: string, args: readonly string[]) {
  if (CHAIN_METHODS.has(method)) return `.${method}(${args.join(',')})`
  return `.on(${[`'${method.toUpperCase()}'`, ...args].join(',')})`
}

/**
 * A media type as RFC 9110 compares one: its type and subtype, in lower case, without its
 * parameters (`application/json; charset=utf-8` is `application/json`).
 */
function mediaTypeEssence(mediaType: string) {
  return mediaType
    .replace(/;[\s\S]*$/u, '')
    .trim()
    .toLowerCase()
}

/**
 * The validator target of a media type of the document: `json` for JSON and a `+json` type,
 * `form` for the two form encodings, whatever parameters and case the media type is written
 * with.
 */
function bodyTarget(mediaType: string) {
  const essence = mediaTypeEssence(mediaType)
  if (essence === 'application/x-www-form-urlencoded' || essence === 'multipart/form-data') {
    return 'form'
  }
  return /^application\/(?:[\w.-]+\+)?json$/u.test(essence) ? 'json' : undefined
}

/**
 * Whether the `schema` of a media type is one: a Schema Object or, as OpenAPI 3.1 takes one
 * wherever a schema goes, a boolean, which the type of a schema leaves out. `false` takes no
 * value and `true` any (#253); `null` or nothing, written as `schema:` alone, is no schema.
 */
function isSchema(value: unknown): value is Schema {
  return isRecord(value) || typeof value === 'boolean'
}

/** `map` with `one` applied to each of its values: the Objects of a document held by name. */
function eachOf(one: (value: unknown) => unknown) {
  return (map: unknown): unknown =>
    isRecord(map)
      ? Object.fromEntries(Object.entries(map).map(([key, value]) => [key, one(value)]))
      : map
}

/**
 * An Object of the document as `describeRoute` takes it: without its specification
 * extensions (`x-*`), which hono-openapi's types of the document have no place for, and with
 * each of `children`, by key, described in turn (`others` is for the keys they do not name: the
 * responses of a Responses Object). What an Object holds by name (header names, media types)
 * and its schemas and examples are no place of extensions, and stay as they are.
 */
function described(
  value: unknown,
  children: { readonly [key: string]: (child: unknown) => unknown } = {},
  others: (child: unknown) => unknown = (child) => child,
): unknown {
  if (!isRecord(value)) return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !key.startsWith('x-'))
      .map(([key, child]) => {
        const one = Object.hasOwn(children, key) ? children[key] : undefined
        return [key, (one ?? others)(child)]
      }),
  )
}

function describedMediaType(mediaType: unknown): unknown {
  return described(mediaType, {
    encoding: eachOf((encoding) => described(encoding, { headers: eachOf(describedHeader) })),
  })
}

/** The keywords of a schema that hold schemas by a name of the document's, not by keyword. */
const SCHEMA_MAPS: ReadonlySet<string> = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
])

/** The keywords of a schema that hold values of the document's, which are no schema. */
const SCHEMA_VALUES: ReadonlySet<string> = new Set([
  'default',
  'example',
  'examples',
  'enum',
  'const',
  'required',
  'dependentRequired',
])

/**
 * A schema written into the document as the JSON Schema it is, without the extensions of
 * its keywords, at any depth: a property named `x-id` and a default of `{ 'x-a': 1 }` are
 * the document's, and stay.
 */
function describedSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(describedSchema)
  if (!isRecord(schema)) return schema
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key]) => !key.startsWith('x-'))
      .map(([key, value]) => {
        if (SCHEMA_VALUES.has(key)) return [key, value]
        return [key, SCHEMA_MAPS.has(key) ? eachOf(describedSchema)(value) : describedSchema(value)]
      }),
  )
}

/** Whether `value` holds a `$ref` at any depth. */
function holdsReference(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(holdsReference)
  if (!isRecord(value)) return false
  return typeof value.$ref === 'string' || Object.values(value).some(holdsReference)
}

/**
 * A header schema that refers to a component is left as it is, for `resolver(...)` to take
 * (`makeDescribeRoute`); one that refers to none is the plain JSON Schema of the document.
 */
function describedHeader(header: unknown): unknown {
  return described(header, {
    content: eachOf(describedMediaType),
    schema: (schema) => (holdsReference(schema) ? schema : describedSchema(schema)),
  })
}

function describedResponse(response: unknown) {
  return described(response, {
    headers: eachOf(describedHeader),
    content: eachOf(describedMediaType),
    links: eachOf((link) => described(link)),
  })
}

/**
 * hono-openapi resolves the schemas of response content and of response headers, so those are
 * what `resolver(...)` wraps: every content schema, and a header schema that refers to a
 * component, which only a resolved schema can name. A header schema that refers to none stays
 * the plain JSON Schema of the document.
 */
function makeDescribeRoute(
  operation: Operation,
  adapter: ComponentAdapter,
  options: {
    readonly responseRefs: boolean
    readonly identifiers: ReadonlyMap<string, string>
    /** What an inline schema is read against, as the validators read theirs. */
    readonly schemas: Components['schemas']
    /** The identifier of each `components.responses` key, as the responses module names it. */
    readonly responses: ReadonlyMap<string, string>
  },
) {
  const doc = Object.fromEntries(
    Object.entries(operation)
      // A TypeSpec document compiles to an Operation that carries `summary: undefined`;
      // `describeRoute` types the field as `string`, so an undefined one is left out.
      .filter(
        ([key, value]: readonly [string, unknown]) =>
          DESCRIBE_ROUTE_KEYS.has(key) && value !== undefined,
      )
      // YAML reads an unquoted `operationId: true` (or `404`) as a boolean (or number).
      .map(([key, value]): [string, unknown] => {
        if (key === 'operationId' && (typeof value === 'boolean' || typeof value === 'number')) {
          return [key, String(value)]
        }
        if (key === 'responses') return [key, described(value, {}, describedResponse)]
        if (key === 'externalDocs') return [key, described(value)]
        return [key, value]
      }),
  )
  // Two keys that read as one identifier (`notFound` and `NotFound`) are declared apart
  // (`NotFoundResponse`, `NotFound2Response`), so a reference is named by its key.
  const responseIdentifier = (ref: string) => {
    const key = schemaRefToName(ref)
    return options.responses.get(key) ?? toIdentifierPascalCase(key)
  }
  const responses = isRecord(doc.responses) ? Object.values(doc.responses).filter(isRecord) : []
  const inline = responses.filter((response) => typeof response.$ref !== 'string')
  const { identifiers, schemas } = options
  const slot = {
    slot: 'response-content',
    identifiers,
    ...(schemas !== undefined && { schemas }),
  } as const
  const contents = makeSchemaReplacements(
    inline.map((response) => response.content ?? {}),
    adapter,
    slot,
  )
  const headers = makeSchemaReplacements(
    inline
      .flatMap((response) => (isRecord(response.headers) ? Object.values(response.headers) : []))
      .filter((header) => isRecord(header) && holdsReference(header.schema)),
    adapter,
    slot,
  )
  const references = responses.flatMap((response) =>
    options.responseRefs &&
    typeof response.$ref === 'string' &&
    response.$ref.startsWith('#/components/responses/')
      ? [[response, `${responseIdentifier(response.$ref)}Response`] as const]
      : [],
  )
  return `describeRoute(${valueToCode(doc, new Map([...contents, ...headers, ...references]), identifiers)})`
}

type TextRefContext = {
  readonly paramIn: ParamIn
  readonly adapter: ComponentAdapter
  readonly schemas: Components['schemas']
  readonly seen: ReadonlySet<string>
}

/**
 * `schema` with every `#/components/schemas/*` reference whose component reads differently
 * from text replaced by that component. A component is declared once, without `paramIn`, so
 * a parameter or form field pointing at an integer component would be validated as a number
 * it never arrives as. A component whose expression is the same either way (a string enum)
 * stays a reference, and so keeps its `$ref` in the document; a recursive one stays too.
 *
 * A boolean schema, which OpenAPI 3.1 takes wherever a schema goes and the type of a schema
 * leaves out, holds no reference and stays as it is: spread into an object, `false` would be
 * `{}`, which takes any value (#225).
 */
function inlineTextRefs(schema: Schema, context: TextRefContext): Schema {
  if (!isRecord(schema)) return schema
  const name =
    schema.$ref?.startsWith('#/components/schemas/') === true
      ? schemaRefToName(schema.$ref)
      : undefined
  const target = name === undefined ? undefined : context.schemas?.[name]
  if (name !== undefined && target !== undefined && !context.seen.has(name)) {
    const inlined = inlineTextRefs(target, { ...context, seen: new Set([...context.seen, name]) })
    const { adapter, paramIn } = context
    if (adapter.toExpression(inlined, paramIn) !== adapter.toExpression(inlined)) {
      const { $ref: _, ...siblings } = schema
      return withSiblings(inlined, inlineChildren(siblings, context))
    }
  }
  return inlineChildren(schema, context)
}

/**
 * A schema in place of a `$ref` (`base`) with the keywords written beside the reference
 * (`siblings`), both of which apply to the value: `required` joined and `properties` merged by
 * name, a property in both merged the same way, so that what the reference requires stays
 * required; any other keyword beside the reference stands over the referenced one. Not an
 * `allOf`: the two halves would each read the text, and two coerced readings do not merge.
 * Where one of the two is a boolean schema, `false` takes no value whatever the other says,
 * and `true` leaves it to the other.
 */
function withSiblings(base: Schema, siblings: Schema): Schema {
  if (!isRecord(base) || !isRecord(siblings)) {
    return Object.is(base, false) || Object.is(siblings, true) ? base : siblings
  }
  const required = [...new Set([...(base.required ?? []), ...(siblings.required ?? [])])]
  const [ours, theirs] = [base.properties, siblings.properties]
  const properties =
    ours === undefined || theirs === undefined
      ? (theirs ?? ours)
      : Object.fromEntries(
          [...new Set([...Object.keys(ours), ...Object.keys(theirs)])].flatMap((key) => {
            const [one, other] = [ours[key], theirs[key]]
            if (one === undefined) return other === undefined ? [] : [[key, other] as const]
            return [[key, other === undefined ? one : withSiblings(one, other)] as const]
          }),
        )
  return {
    ...base,
    ...siblings,
    ...(required.length > 0 && { required }),
    ...(properties !== undefined && { properties }),
  }
}

/** `inlineTextRefs` over every keyword of `schema` that holds a schema. */
function inlineChildren(schema: Schema, context: TextRefContext): Schema {
  const one = (child: Schema) => inlineTextRefs(child, context)
  const oneOrBoolean = (child: Schema | boolean) =>
    typeof child === 'boolean' ? child : one(child)
  const many = (children: readonly Schema[]) => children.map(one)
  const byKey = (children: { readonly [k: string]: Schema }) =>
    Object.fromEntries(Object.entries(children).map(([key, child]) => [key, one(child)]))
  const { items } = schema
  return {
    ...schema,
    ...(schema.properties !== undefined && { properties: byKey(schema.properties) }),
    ...(schema.patternProperties !== undefined && {
      patternProperties: byKey(schema.patternProperties),
    }),
    ...(schema.dependentSchemas !== undefined && {
      dependentSchemas: byKey(schema.dependentSchemas),
    }),
    ...(schema.$defs !== undefined && { $defs: byKey(schema.$defs) }),
    ...(items !== undefined && {
      items: typeof items === 'boolean' || !('length' in items) ? oneOrBoolean(items) : many(items),
    }),
    ...(schema.prefixItems !== undefined && { prefixItems: many(schema.prefixItems) }),
    ...(schema.allOf !== undefined && { allOf: many(schema.allOf) }),
    ...(schema.anyOf !== undefined && { anyOf: many(schema.anyOf) }),
    ...(schema.oneOf !== undefined && { oneOf: many(schema.oneOf) }),
    ...(schema.not !== undefined && { not: one(schema.not) }),
    ...(schema.if !== undefined && { if: one(schema.if) }),
    // oxlint-disable-next-line unicorn/no-thenable -- JSON Schema's `then`, not a Promise
    ...(schema.then !== undefined && { then: one(schema.then) }),
    ...(schema.else !== undefined && { else: one(schema.else) }),
    ...(schema.contains !== undefined && { contains: one(schema.contains) }),
    ...(schema.propertyNames !== undefined && { propertyNames: one(schema.propertyNames) }),
    ...(schema.additionalProperties !== undefined && {
      additionalProperties: oneOrBoolean(schema.additionalProperties),
    }),
    ...(schema.unevaluatedProperties !== undefined && {
      unevaluatedProperties: oneOrBoolean(schema.unevaluatedProperties),
    }),
    ...(schema.unevaluatedItems !== undefined && {
      unevaluatedItems: oneOrBoolean(schema.unevaluatedItems),
    }),
  }
}

/**
 * How a parameter is checked: against its `schema`, read from its text, or against the
 * schema of its `content` when that media type is JSON (`contentType`), whose text is parsed
 * first. `content` holds one media type. A parameter given by another media type, or by
 * `content` where the library reads no content type (TypeBox), is not checked: `undefined`,
 * since its raw text would be checked against the schema.
 */
function parameterReading(parameter: Parameter, adapter: ComponentAdapter) {
  if (parameter.schema !== undefined) return { schema: parameter.schema }
  const [entry] = Object.entries(parameter.content ?? {})
  if (entry === undefined || adapter.readsContentType !== true) return undefined
  const [contentType, media] = entry
  return bodyTarget(contentType) === 'json' && 'schema' in media && isSchema(media.schema)
    ? { schema: media.schema, contentType }
    : undefined
}

/**
 * A schema of the document as an expression, read as the declaration of a component is: a
 * `$ref` names what its component is declared as. Two keys that read as one identifier (`pet`
 * and `Pet`) are declared apart (`PetSchema` and `Pet2Schema`), and the adapter alone, which
 * sees nothing but the key of the reference, would name the first for both (#234).
 *
 * oas-truth prepares the schema so, and gives the adapter the component schemas under those
 * names, through which schema-truth reads a value of a referenced schema, such as the
 * `x-required-message` of a required key (#196). It takes no word of how a validator reads the
 * schema (`reading`), so that is added where it calls the adapter. The schema goes to it in an
 * `allOf`: a `$ref` on its own would be replaced by a name, without the keywords beside it.
 */
function makeSchemaExpression(
  schema: Schema,
  document: OpenAPI,
  adapter: ComponentAdapter,
  reading: Pick<ToExpressionOptions, 'properties'> & {
    readonly paramIn?: ParamIn | undefined
  } = {},
) {
  const { wrapSchema: _, ...unwrapped } = adapter
  const { paramIn, ...how } = reading
  const whole: Schema = { allOf: [schema] }
  const reader = {
    ...unwrapped,
    toExpression: (named: Schema, _paramIn?: ParamIn, options?: ToExpressionOptions) =>
      adapter.toExpression(named.allOf?.[0] ?? named, paramIn, { ...options, ...how }),
  }
  const schemas = document.components?.schemas
  return (
    makeSchemaReplacements({ schema: whole }, reader, {
      ...(schemas !== undefined && { schemas }),
    }).get(whole) ?? adapter.toExpression(schema, paramIn, how)
  )
}

const BODY_TARGETS = ['json', 'form'] as const

/** The media types of a route's request body that a validator reads, with their schema. */
function bodyMedia(route: Route, document: OpenAPI) {
  const { requestBody } = route.operation
  const body = requestBody === undefined ? undefined : resolveRequestBody(requestBody, document)
  const content = body?.ok === true ? body.value.content : undefined
  return Object.entries(content ?? {}).flatMap(([type, value]) => {
    const target = bodyTarget(type)
    // A media type written with a `schema:` key and nothing after it holds no schema.
    return target !== undefined && 'schema' in value && isSchema(value.schema)
      ? [{ type, target, schema: value.schema }]
      : []
  })
}

/** The expression a body of `target` is validated with. */
function makeBodyExpression(
  schema: Schema,
  target: (typeof BODY_TARGETS)[number],
  document: OpenAPI,
  adapter: ComponentAdapter,
) {
  // A form body's fields arrive as text (or a `File`), so they are coerced as `formData`.
  const paramIn = target === 'form' ? 'formData' : undefined
  const read = paramIn
    ? inlineTextRefs(schema, {
        paramIn,
        adapter,
        schemas: document.components?.schemas,
        seen: new Set(),
      })
    : schema
  return makeSchemaExpression(read, document, adapter, { paramIn })
}

/** Keywords that describe a value without deciding whether it is valid. */
const ANNOTATIONS = new Set([
  'title',
  'description',
  'example',
  'examples',
  'deprecated',
  '$comment',
  'externalDocs',
  'xml',
])

/** Keywords whose list means the same in any order. */
const UNORDERED = new Set(['required', 'enum', 'type', 'allOf', 'anyOf', 'oneOf'])

/** The entries of an object with its keys sorted. */
function sortedEntries(value: { readonly [key: string]: unknown }) {
  return Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}

/** A list in an order of its own, by the text of each item, for a list whose order means nothing. */
function sortedItems(value: unknown): unknown {
  if (!Array.isArray(value)) return value
  const items: readonly unknown[] = value
  return items
    .map((item) => [JSON.stringify(item), item] as const)
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, item]) => item)
}

/** What {@link acceptedValues} reads a schema with. */
type AcceptedContext = {
  readonly document: OpenAPI
  /** The `$ref`s being read, so that one leading back into itself stays a `$ref`. */
  readonly reading: Set<string>
  /** Each `$ref` as read once, so that one named again is not read again. */
  readonly read: Map<string, unknown>
}

/**
 * What a schema accepts, as text to compare: its `$ref`s followed (one leading back into itself
 * stays a `$ref`), its annotations left out, the keys of each object sorted and a
 * list whose order means nothing (`required`, `enum`, `anyOf`) sorted. Two schemas that take
 * the same values but read differently (a component named beside the same schema written in
 * place, two descriptions) give one text. The `x-*` extensions stay, as a validator may read
 * them.
 */
function acceptedValues(value: unknown, context: AcceptedContext): unknown {
  if (Array.isArray(value)) return value.map((item) => acceptedValues(item, context))
  // A boolean schema reads as the Schema Object that takes the same values.
  if (value === true) return {}
  if (value === false) return { not: {} }
  if (!isRecord(value)) return value
  const { document, reading } = context
  const ref = typeof value.$ref === 'string' ? value.$ref : undefined
  const target = ref === undefined || reading.has(ref) ? undefined : pointerTarget(document, ref)
  const { $ref: _, ...siblings } = value
  const base = ref === undefined || target === undefined ? undefined : readRef(ref, target, context)
  const own = Object.fromEntries(
    sortedEntries(target === undefined ? value : siblings)
      .filter(([key]) => !ANNOTATIONS.has(key))
      .map(([key, item]) => {
        // A value of the document's (`enum`, `const`, `default`) is data, compared as written.
        const accepted = SCHEMA_VALUES.has(key)
          ? item
          : SCHEMA_MAPS.has(key) && isRecord(item)
            ? Object.fromEntries(
                sortedEntries(item).map(([name, schema]) => [
                  name,
                  acceptedValues(schema, context),
                ]),
              )
            : acceptedValues(item, context)
        return [key, UNORDERED.has(key) ? sortedItems(accepted) : accepted]
      }),
  )
  if (base === undefined) return own
  return Object.keys(own).length === 0 ? base : { allOf: [base, own] }
}

/** The reading of the schema a `$ref` names, read once for a check. */
function readRef(ref: string, target: unknown, context: AcceptedContext) {
  const { reading, read } = context
  if (read.has(ref)) return read.get(ref)
  reading.add(ref)
  const value = acceptedValues(target, context)
  reading.delete(ref)
  read.set(ref, value)
  return value
}

/**
 * `value` with every part that reads as a `$ref` does put back as that `$ref`, from the inside
 * out: a component that refers to itself and the same schema written in place are read to
 * different depths, and give one text this way.
 */
function foldRefs(value: unknown, refs: ReadonlyMap<string, string>): unknown {
  const folded = Array.isArray(value)
    ? value.map((item: unknown) => foldRefs(item, refs))
    : isRecord(value)
      ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, foldRefs(item, refs)]))
      : value
  const ref = isRecord(folded) ? refs.get(JSON.stringify(folded)) : undefined
  return ref === undefined ? folded : { $ref: ref }
}

/**
 * The media types of a route's request body that one validator would check by the schema of
 * another, as `a and b`, or `undefined` when there are none. Hono runs every JSON body through
 * the one `json` validator, and every form body through the one `form` validator, whatever its
 * `Content-Type`: two media types of a target with different schemas would have the request of
 * one checked by the schema of the other, and which one would hang on the order the document
 * lists them in (#251). `application/json` is the one a JSON body is validated by when the
 * document has it, so beside it nothing is in question. Schemas are compared by what they
 * accept, so they need not read alike.
 */
export function findBodyConflict(route: Route, document: OpenAPI) {
  const media = bodyMedia(route, document)
  const [conflict] = BODY_TARGETS.flatMap((target) => {
    const candidates = media.filter((entry) => entry.target === target)
    if (candidates.length < 2) return []
    if (candidates.some((entry) => mediaTypeEssence(entry.type) === 'application/json')) return []
    const context = { document, reading: new Set<string>(), read: new Map<string, unknown>() }
    const readings = candidates.map((entry) => acceptedValues(entry.schema, context))
    const refs = new Map(
      [...context.read].map(([ref, reading]) => [
        JSON.stringify(foldRefs(reading, new Map())),
        ref,
      ]),
    )
    const accepted = new Set(readings.map((reading) => JSON.stringify(foldRefs(reading, refs))))
    if (accepted.size < 2) return []
    const types = candidates.map((entry) => entry.type)
    return [`${types.slice(0, -1).join(', ')} and ${types.at(-1)}`]
  })
  return conflict
}

/**
 * `[target, expression]` per Hono validator: one object schema per parameter
 * location (schema-truth applies the wire coercion), then one per body target
 * (`application/json` wins over other JSON types; a form body is coerced as `formData`).
 */
function makeValidators(route: Route, document: OpenAPI, adapter: ComponentAdapter) {
  const { components } = document
  const parameters = new Map(
    [...route.parameters, ...(route.operation.parameters ?? [])].flatMap((raw) => {
      // A parameter alias with a description of its own is a `$ref` with no `name` or `in`:
      // it is read as the parameter it names. One that names none stopped the run before
      // (`checkReferences`).
      const resolved = resolveParameter(raw, document)
      if (!resolved.ok) return []
      const parameter = resolved.value
      // An operation-level parameter overrides the Path Item's one with the same name and
      // location, whether either is given by `schema` or by `content`.
      return [[`${parameter.in}:${wireName(parameter)}`, parameter] as const]
    }),
  )
  const parameterValidators = PARAMETER_LOCATIONS.flatMap((location) => {
    const group = [...parameters.values()].flatMap((parameter) => {
      const reading = parameter.in === location ? parameterReading(parameter, adapter) : undefined
      return reading === undefined ? [] : [{ parameter, name: wireName(parameter), ...reading }]
    })
    if (group.length === 0) return []
    const context = {
      paramIn: location,
      adapter,
      schemas: components?.schemas,
      seen: new Set<string>(),
    }
    // Every location arrives as text, and schema-truth coerces each one from it. A parameter
    // given by JSON `content` is read as that media type instead, through `properties`: its
    // text is parsed and the document checked, so a component under it reads as declared. A
    // parameter's `style` / `explode` / `allowEmptyValue` are not passed.
    const schema: Schema = {
      type: 'object',
      properties: Object.fromEntries(
        group.map((entry) => [
          entry.name,
          entry.contentType === undefined ? inlineTextRefs(entry.schema, context) : entry.schema,
        ]),
      ),
      required: group
        .filter((entry) => location === 'path' || entry.parameter.required === true)
        .map((entry) => entry.name),
    }
    const properties = Object.fromEntries(
      group.flatMap(({ name, contentType }) =>
        contentType === undefined ? [] : [[name, { contentType }] as const],
      ),
    )
    return [
      [
        location === 'path' ? 'param' : location,
        makeSchemaExpression(schema, document, adapter, {
          paramIn: location,
          ...(Object.keys(properties).length > 0 && { properties }),
        }),
      ] as const,
    ]
  })
  const bodyValidators = BODY_TARGETS.flatMap((target) => {
    const candidates = bodyMedia(route, document).filter((entry) => entry.target === target)
    const chosen =
      candidates.find((entry) => mediaTypeEssence(entry.type) === 'application/json') ??
      candidates[0]
    if (chosen === undefined) return []
    return [[target, makeBodyExpression(chosen.schema, target, document, adapter)] as const]
  })
  return [...parameterValidators, ...bodyValidators]
}

/**
 * The schema `defineHandler` validates the returned value with: the JSON content of the
 * success responses (`2XX`), when they agree on one. An operation whose success responses
 * carry no JSON, or carry more than one, validates no response, and its handler answers
 * whatever it returns (`null` as 204).
 */
function makeResponseSchema(operation: Operation, document: OpenAPI, adapter: ComponentAdapter) {
  const schemas = Object.entries(operation.responses ?? {})
    .filter(([status]) => /^2(?:\d\d|XX)$/u.test(status))
    .flatMap(([, raw]) => {
      const response = resolveResponse(raw, document)
      if (!response.ok) return []
      return Object.entries(response.value.content ?? {}).flatMap(([type, media]) =>
        bodyTarget(type) === 'json' && 'schema' in media && isSchema(media.schema)
          ? [media.schema]
          : [],
      )
    })
  // Two responses that spell the same schema (`200` and `201` both `Pet`) are one schema.
  const distinct = [
    ...new Set(schemas.map((schema) => makeSchemaExpression(schema, document, adapter))),
  ]
  // Hono validates what a handler returns without the status `c.status()` set, so the schemas
  // of two successes would each be checked in place of the other: one would let a body short of
  // what its status requires through, and strip what the other does not declare (#203). Such
  // an operation has no `response`, and its handler returns `c.json(value, status)`.
  // `true` takes any value, and checks nothing a handler returns: a response of it alone would
  // only have a `null` answered as JSON in place of 204.
  if (schemas.every((schema) => Object.is(schema, true))) return undefined
  return distinct.length === 1 ? distinct[0] : undefined
}

/**
 * A route's `defineHandler({...})(handler)`, as Hono's best practices write it in place: the
 * validators of the operation as `defineHandler` options, each a Standard Schema, and the
 * response schema under `response`, called with the stub handler, which takes the validated
 * targets apart for the merge to fill. An operation that validates nothing has no options:
 * `defineHandler(handler)`.
 */
function makeInlineHandler(route: Route, context: InlineAppContext, adapter: ComponentAdapter) {
  const { toDefineHandlerSchema } = getLibrary(context.lib)
  if (toDefineHandlerSchema === undefined) {
    throw new Error(
      `defineHandler takes Standard Schema validators, which ${context.lib} has none of`,
    )
  }
  const byTarget = new Map(makeValidators(route, context.document, adapter))
  const response = makeResponseSchema(route.operation, context.document, adapter)
  const targets = DEFINE_HANDLER_TARGETS.filter((target) => byTarget.has(target))
  const options = [
    ...DEFINE_HANDLER_TARGETS.flatMap((target) => {
      const schema = byTarget.get(target)
      return schema === undefined ? [] : [`${target}:${toDefineHandlerSchema(schema)}`]
    }),
    ...(response === undefined ? [] : [`response:${toDefineHandlerSchema(response)}`]),
  ]
  if (options.length === 0) return 'defineHandler(async(c)=>{})'
  const input = targets.length > 0 ? `,{${targets.join(',')}}` : ''
  return `defineHandler({${options.join(',')}})(async(c${input})=>{})`
}

/** What a `defineHandler` is built from: the library and the schemas it may refer to. */
export type InlineAppContext = Pick<HandlerContext, 'lib' | 'document'>

/**
 * The app entry of `defineHandler: { split: 'handlers' }`, with its imports
 * (`makeAppDeclarations`): every route is registered on the one Hono instance by the name its
 * handler file exports its handler under (`names`, by {@link routeKey}). `routes` are in the
 * order they are registered.
 */
export function makeRegisteredAppCode(
  routes: readonly Route[],
  names: ReadonlyMap<string, string>,
  options: {
    readonly basePath: string | undefined
    readonly handlersImport: string
    readonly groups?: RouteGroups | undefined
  },
) {
  const registered = routes.map((route) => ({
    route,
    name: names.get(routeKey(route)) ?? toOperationVarName(route.method, route.path),
  }))
  const handlers = registered.map(({ name }) => name)
  const calls = registered.map(({ route, name }) =>
    makeRouteCall(route.method, [quote(route.path), name]),
  )
  // A document with no operation has no handler file, and so no handlers module to import.
  const imported =
    handlers.length > 0 ? `import{${handlers.join(',')}}from'${options.handlersImport}'\n` : ''
  return `import{Hono}from'hono'\n${imported}\n${makeAppDeclarations(options.basePath, routes, calls, options.groups)}`
}

/**
 * Whether the generator may give `route` the handler name `name`: the name of its method and
 * path, or that name numbered from 2 on, as a route behind another of the same name is.
 */
function isOperationName(route: Route, name: string) {
  const base = toOperationVarName(route.method, route.path)
  return (
    name === base ||
    (name.startsWith(base) && /^(?:[2-9]|[1-9]\d+)$/u.test(name.slice(base.length)))
  )
}

/**
 * The handler name of every route, in order: its method and path, numbered when an earlier
 * route already has the name (`/pets` and `/pets/` under one name without `Index`).
 *
 * A route keeps the name an earlier run gave it (`registered`, by {@link routeKey}, as the app
 * entry registers the routes), when it is one the generator gives the route: the handlers the
 * user wrote are found by it. A route the document puts in front of it under the same name takes
 * the next number, not its name and its handler (#199). A name of the user's own is not kept.
 */
export function nameOperations(
  routes: readonly Route[],
  registered: ReadonlyMap<string, string> = new Map(),
) {
  const kept = routes.reduce((names, route) => {
    const name = registered.get(routeKey(route))
    return name !== undefined && isOperationName(route, name) && ![...names.values()].includes(name)
      ? names.set(routeKey(route), name)
      : names
  }, new Map<string, string>())
  return routes.reduce((names, route) => {
    const name =
      kept.get(routeKey(route)) ??
      freeName(toOperationVarName(route.method, route.path), [...kept.values(), ...names.values()])
    return names.set(routeKey(route), name)
  }, new Map<string, string>())
}

/**
 * The app of `defineHandler` with its handlers inline, without imports
 * (`makeAppDeclarations`):
 * the handler of each route is a declaration of its own,
 * `const getPetsHandler=defineHandler({...})(handler)`, and the routes are chained on the one
 * Hono instance by name (`.get('/pets',getPetsHandler)`). A handler declared apart is typed
 * once, where a handler written in its route is worked out again inside the type of the chain.
 */
export function makeInlineAppCode(
  routes: readonly Route[],
  context: InlineAppContext,
  options: {
    readonly basePath: string | undefined
    readonly groups?: RouteGroups | undefined
    /** The name of the handler of each route (`nameOperations`), by {@link routeKey}. */
    readonly names?: ReadonlyMap<string, string> | undefined
  },
) {
  const adapter = makeInlineAdapter(context.lib, { resolver: false })
  const names = options.names ?? nameOperations(routes)
  const nameOf = (route: Route) =>
    names.get(routeKey(route)) ?? toOperationVarName(route.method, route.path)
  const calls = routes.map((route) =>
    makeRouteCall(route.method, [quote(route.path), nameOf(route)]),
  )
  const handlers = routes.map(
    (route) => `const ${nameOf(route)}=${makeInlineHandler(route, context, adapter)}`,
  )
  return makeAppDeclarations(options.basePath, routes, calls, options.groups, handlers)
}

/** The group of each route of a split app, by `routeKey`: the export its routes are chained as. */
export type RouteGroups = ReadonlyMap<string, string>

/** `new Hono()`, under `basePath` when there is one. */
function makeHono(basePath: string | undefined) {
  return basePath !== undefined && basePath !== ''
    ? `new Hono().basePath(${JSON.stringify(basePath)})`
    : 'new Hono()'
}

/**
 * The app of `defineHandler`: `app`, the one Hono instance, declared alone so that the
 * middleware of the app goes between it and its routes; `api`, the routes chained on it, whose
 * type carries them and which a client is created with (`hc<typeof api>`); and the default export a
 * runtime serves. As the Hono guide writes an app
 * (https://hono.dev/docs/guides/best-practices).
 *
 * With `groups` (`split`), the routes of each group are chained on `app` under the name of the
 * group in place of `api`, as hono-takibi splits an app: every route is still registered on
 * the one instance, and what is divided is the type, so that a client of one group resolves
 * the routes of that group and not of the whole app. `calls` are those of `routes`, in order.
 */
function makeAppDeclarations(
  basePath: string | undefined,
  routes: readonly Route[],
  calls: readonly string[],
  groups: RouteGroups | undefined,
  handlers: readonly string[] = [],
) {
  const app = `export const app=${makeHono(basePath)}`
  // A document with no operation has no group to divide into: its app is `api`, as unsplit.
  if (groups === undefined || routes.length === 0) {
    return [app, ...handlers, `export const api=app${calls.join('')}`, 'export default app'].join(
      '\n\n',
    )
  }
  const chains = Map.groupBy(
    routes.map((route, index) => ({
      group: groups.get(routeKey(route)),
      call: calls[index],
      handler: handlers[index],
    })),
    (entry) => entry.group,
  )
  // The handlers of a group stand in front of its chain.
  const exported = [...chains].flatMap(([group, entries]) =>
    [
      entries.flatMap((entry) => entry.handler ?? []),
      `export const ${group ?? 'api'}=app${entries.map((entry) => entry.call).join('')}`,
    ].flat(),
  )
  return [app, ...exported, 'export default app'].join('\n\n')
}

/** What a route is known by across the generators: its method and path. */
export function routeKey(route: { readonly method: string; readonly path: string }) {
  return `${route.method} ${route.path}`
}

/**
 * The routes of one handler file: a `new Hono()` route chain the app entry mounts. With
 * `inline` (`defineHandler`), each handler is `defineHandler({...})(handler)` written in its
 * route; without it, the validators are middleware in front of a `(c)=>{}` stub for the merge
 * to fill. With `handlers`, the file is no Hono: it exports the handler of each route under its
 * name, for the app entry to register.
 */
export function makeHandlerCode(
  varName: string,
  routes: readonly Route[],
  context: HandlerContext,
) {
  const { handlers } = context
  if (handlers !== undefined) {
    const adapter = makeInlineAdapter(context.lib, { resolver: false })
    const declarations = routes.map((route) => {
      const name = handlers.get(routeKey(route)) ?? toOperationVarName(route.method, route.path)
      return `export const ${name}=${makeInlineHandler(route, context, adapter)}`
    })
    return withImports(declarations.join('\n\n'), [
      ...makeLibraryImports(context.lib),
      ...context.imports,
    ])
  }
  if (context.inline === true) {
    const adapter = makeInlineAdapter(context.lib, { resolver: false })
    const calls = routes.map((route) =>
      makeRouteCall(route.method, [quote(route.path), makeInlineHandler(route, context, adapter)]),
    )
    return withImports(`export const ${varName}=new Hono()${calls.join('')}`, [
      ...makeLibraryImports(context.lib),
      ...context.imports,
    ])
  }
  const library = getLibrary(context.lib)
  const adapter = makeInlineAdapter(context.lib, {
    resolver: context.openapi,
    ...(context.openapi && { slots: ['response-content'] as const }),
  })
  const { components } = context.document
  const identifiers = makeSchemaIdentifiers(components?.schemas ?? {})
  const responses = makeSchemaIdentifiers(components?.responses ?? {})
  const validator = context.openapi
    ? { name: 'validator', wrap: library.toStandardSchema }
    : { name: library.validator.entry.name, wrap: library.validator.wrap }
  const calls = routes.map((route) =>
    makeRouteCall(route.method, [
      quote(route.path),
      ...(context.openapi
        ? [
            makeDescribeRoute(route.operation, adapter, {
              responseRefs: context.responseRefs,
              identifiers,
              schemas: components?.schemas,
              responses,
            }),
          ]
        : []),
      ...makeValidators(route, context.document, adapter).map(
        ([target, expr]) => `${validator.name}('${target}',${validator.wrap(expr)})`,
      ),
      '(c)=>{}',
    ]),
  )
  const body = `export const ${varName}=new Hono()${calls.join('')}`
  return withImports(body, [...makeLibraryImports(context.lib), ...context.imports])
}

// What a group cannot be exported as: the words of the language, strict mode's included (a
// module is strict), and the two names strict mode refuses to bind.
const RESERVED = new Set([
  'arguments',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'eval',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'let',
  'new',
  'null',
  'package',
  'private',
  'protected',
  'public',
  'return',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
])

/**
 * The export of a group of a split app, which is a handler file: its name as an identifier
 * (`pets`, `userProfiles`, `_20100401`), `__root` for the root as hono-takibi names it, `__`
 * before a word of the language (`__delete`), and `_` for a name with no ASCII letter or digit
 * (`日本語`, whose handler is `Handler`), which `nameDistinct` numbers when two files have it.
 */
function toGroupName(fileName: string) {
  if (fileName === '__root') return '__root'
  const base = toHandlerVarName(fileName).replace(/Handler$/u, '')
  if (base === '') return '_'
  return RESERVED.has(base) ? `__${base}` : base
}

/**
 * A name per file, no two the same and none of them in `taken`: in the order of the file
 * names, the first file of a name keeps it and a later one is numbered (`freeName`), past
 * every name a file has of its own, so that no file loses its name to another file's number.
 * A name in `taken` is numbered even when one file alone has it.
 */
function nameDistinct(
  fileNames: readonly string[],
  nameOf: (fileName: string) => string,
  taken: readonly string[],
) {
  const files = [...new Set(fileNames)].toSorted()
  const own = files.map(nameOf)
  return files.reduce((names, file) => {
    const base = nameOf(file)
    const given = [...taken, ...names.values()]
    return names.set(file, given.includes(base) ? freeName(base, [...own, ...given]) : base)
  }, new Map<string, string>())
}

/**
 * The export of each handler file of a handlers directory (`fileNames`, without `.ts`), as
 * `toHandlerVarName` names it. Two files whose names differ only in what is no letter or digit
 * (`user-profiles.ts` and `user_profiles.ts`, `__root.ts` and `root.ts`) would export one
 * name, which the barrel and the app entry cannot hold twice, so the later file is numbered:
 * `userProfilesHandler` and `userProfilesHandler2`.
 */
export function nameHandlers(fileNames: readonly string[]) {
  const names = nameDistinct(fileNames, toHandlerVarName, [])
  return (fileName: string) => names.get(fileName) ?? toHandlerVarName(fileName)
}

/**
 * The group of each handler file of a split app, as `toGroupName` names it and distinct the
 * way `nameHandlers` is (`userProfiles` and `userProfiles2`). The app entry imports the
 * handlers beside the groups it exports, so a group does not take a handler's name either
 * (`/pets-handler` beside `/pets` is `petsHandler2`), nor one of `taken`: what else the entry
 * binds, `app` where the routes are chained on it.
 */
export function nameGroups(fileNames: readonly string[], taken: readonly string[] = []) {
  const handlerOf = nameHandlers(fileNames)
  const names = nameDistinct(fileNames, toGroupName, [...fileNames.map(handlerOf), ...taken])
  return (fileName: string) => names.get(fileName) ?? toGroupName(fileName)
}

/**
 * The app entry: every handler routed on one app, under the base path. `api` is the app with
 * every route, chained so that its type holds them, which a client is created with
 * (`hc<typeof api>`), as hono-takibi writes an app. With `split`, each handler file is a group exported under its name instead, so
 * that a client of one group resolves the routes of that group and not of the whole app; the
 * routes are still registered on the one app. The app is bound as `app`, unless a group takes
 * that name.
 *
 * The handlers are registered in the order they are given, which is the order of the document
 * as hono-takibi has it, those of `last` after the
 * others: Hono answers with the first registered route that matches, and a file whose routes
 * start at a path parameter (`/{slug}`) would answer for every file registered after it.
 */
export function makeAppCode(
  handlerFileNames: readonly string[],
  options: {
    readonly basePath: string | undefined
    readonly handlersImport: string
    readonly split?: boolean | undefined
    /** The handler files registered after the others: those of a first-segment parameter. */
    readonly last?: readonly string[] | undefined
    /** `export const app`, as `defineHandler` writes an app, in place of `const app`. */
    readonly exportApp?: boolean | undefined
  },
) {
  const last = new Set(options.last)
  const files = [
    ...handlerFileNames.filter((file) => !last.has(file)),
    ...handlerFileNames.filter((file) => last.has(file)),
  ]
  const handlerOf = nameHandlers(handlerFileNames)
  const groupOf = nameGroups(handlerFileNames)
  const names = files.map(handlerOf)
  // A document with no operation has no group to divide into: its app is `api`, as unsplit.
  const split = options.split === true && files.length > 0
  const app = split ? freeName('app', files.map(groupOf)) : 'app'
  const created =
    options.basePath !== undefined && options.basePath !== ''
      ? `new Hono().basePath(${JSON.stringify(options.basePath)})`
      : 'new Hono()'
  const routes = split
    ? files
        .map((file) => `export const ${groupOf(file)}=${app}.route('/',${handlerOf(file)})`)
        .join('\n\n')
    : `export const api=app${names.map((name) => `.route('/',${name})`).join('')}`
  // A document with no operation has no handler file, and so no handlers module to import.
  const imported =
    names.length > 0 ? `import{${names.join(',')}}from'${options.handlersImport}'\n` : ''
  return `import{Hono}from'hono'\n${imported}\n${options.exportApp === true ? 'export ' : ''}const ${app}=${created}\n\n${routes}\n\nexport default ${app}`
}
