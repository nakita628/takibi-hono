import { Hono } from 'hono'
import { describeRoute, validator } from 'hono-openapi'
import { Schema, SchemaTransformation } from 'effect'
import { FieldsResponse } from '../components'

export const paramsHandler = new Hono().get(
  '/params',
  describeRoute({ operationId: 'queryParams', responses: { '200': FieldsResponse } }),
  validator(
    'query',
    Schema.toStandardSchemaV1(
      Schema.Struct({
        integer: Schema.optionalKey(
          Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)$/))
            .pipe(
              Schema.decodeTo(
                Schema.Finite,
                SchemaTransformation.transform({
                  decode: (input) => globalThis.Number(input),
                  encode: (output) => globalThis.String(output),
                }),
              ),
            )
            .check(Schema.isInt()),
        ),
        integer_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)$/))
                  .pipe(
                    Schema.decodeTo(
                      Schema.Finite,
                      SchemaTransformation.transform({
                        decode: (input) => globalThis.Number(input),
                        encode: (output) => globalThis.String(output),
                      }),
                    ),
                  )
                  .check(Schema.isInt()),
              ),
            ),
          ),
        ),
        int32: Schema.optionalKey(
          Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)$/))
            .pipe(
              Schema.decodeTo(
                Schema.Finite,
                SchemaTransformation.transform({
                  decode: (input) => globalThis.Number(input),
                  encode: (output) => globalThis.String(output),
                }),
              ),
            )
            .check(Schema.isInt32()),
        ),
        int32_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)$/))
                  .pipe(
                    Schema.decodeTo(
                      Schema.Finite,
                      SchemaTransformation.transform({
                        decode: (input) => globalThis.Number(input),
                        encode: (output) => globalThis.String(output),
                      }),
                    ),
                  )
                  .check(Schema.isInt32()),
              ),
            ),
          ),
        ),
        int64: Schema.optionalKey(
          Schema.BigIntFromString.check(
            Schema.isBetweenBigInt({
              minimum: -9223372036854775808n,
              maximum: 9223372036854775807n,
            }),
          ),
        ),
        int64_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.BigIntFromString.check(
                  Schema.isBetweenBigInt({
                    minimum: -9223372036854775808n,
                    maximum: 9223372036854775807n,
                  }),
                ),
              ),
            ),
          ),
        ),
        bigint: Schema.optionalKey(Schema.BigIntFromString),
        bigint_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.BigIntFromString)),
          ),
        ),
        uint32: Schema.optionalKey(
          Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)$/))
            .pipe(
              Schema.decodeTo(
                Schema.Finite,
                SchemaTransformation.transform({
                  decode: (input) => globalThis.Number(input),
                  encode: (output) => globalThis.String(output),
                }),
              ),
            )
            .check(Schema.isUint32()),
        ),
        uint32_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)$/))
                  .pipe(
                    Schema.decodeTo(
                      Schema.Finite,
                      SchemaTransformation.transform({
                        decode: (input) => globalThis.Number(input),
                        encode: (output) => globalThis.String(output),
                      }),
                    ),
                  )
                  .check(Schema.isUint32()),
              ),
            ),
          ),
        ),
        uint64: Schema.optionalKey(
          Schema.BigIntFromString.check(
            Schema.isBetweenBigInt({ minimum: 0n, maximum: 18446744073709551615n }),
          ),
        ),
        uint64_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.BigIntFromString.check(
                  Schema.isBetweenBigInt({ minimum: 0n, maximum: 18446744073709551615n }),
                ),
              ),
            ),
          ),
        ),
        number: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
          ).pipe(
            Schema.decodeTo(
              Schema.Finite,
              SchemaTransformation.transform({
                decode: (input) => globalThis.Number(input),
                encode: (output) => globalThis.String(output),
              }),
            ),
          ),
        ),
        number_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
                ).pipe(
                  Schema.decodeTo(
                    Schema.Finite,
                    SchemaTransformation.transform({
                      decode: (input) => globalThis.Number(input),
                      encode: (output) => globalThis.String(output),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
        float: Schema.optionalKey(
          Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/))
            .pipe(
              Schema.decodeTo(
                Schema.Finite,
                SchemaTransformation.transform({
                  decode: (input) => globalThis.Number(input),
                  encode: (output) => globalThis.String(output),
                }),
              ),
            )
            .check(
              Schema.isBetween({ minimum: -3.4028234663852886e38, maximum: 3.4028234663852886e38 }),
            ),
        ),
        float_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
                )
                  .pipe(
                    Schema.decodeTo(
                      Schema.Finite,
                      SchemaTransformation.transform({
                        decode: (input) => globalThis.Number(input),
                        encode: (output) => globalThis.String(output),
                      }),
                    ),
                  )
                  .check(
                    Schema.isBetween({
                      minimum: -3.4028234663852886e38,
                      maximum: 3.4028234663852886e38,
                    }),
                  ),
              ),
            ),
          ),
        ),
        float32: Schema.optionalKey(
          Schema.String.check(Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/))
            .pipe(
              Schema.decodeTo(
                Schema.Finite,
                SchemaTransformation.transform({
                  decode: (input) => globalThis.Number(input),
                  encode: (output) => globalThis.String(output),
                }),
              ),
            )
            .check(
              Schema.isBetween({ minimum: -3.4028234663852886e38, maximum: 3.4028234663852886e38 }),
            ),
        ),
        float32_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
                )
                  .pipe(
                    Schema.decodeTo(
                      Schema.Finite,
                      SchemaTransformation.transform({
                        decode: (input) => globalThis.Number(input),
                        encode: (output) => globalThis.String(output),
                      }),
                    ),
                  )
                  .check(
                    Schema.isBetween({
                      minimum: -3.4028234663852886e38,
                      maximum: 3.4028234663852886e38,
                    }),
                  ),
              ),
            ),
          ),
        ),
        float64: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
          ).pipe(
            Schema.decodeTo(
              Schema.Finite,
              SchemaTransformation.transform({
                decode: (input) => globalThis.Number(input),
                encode: (output) => globalThis.String(output),
              }),
            ),
          ),
        ),
        float64_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
                ).pipe(
                  Schema.decodeTo(
                    Schema.Finite,
                    SchemaTransformation.transform({
                      decode: (input) => globalThis.Number(input),
                      encode: (output) => globalThis.String(output),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
        double: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
          ).pipe(
            Schema.decodeTo(
              Schema.Finite,
              SchemaTransformation.transform({
                decode: (input) => globalThis.Number(input),
                encode: (output) => globalThis.String(output),
              }),
            ),
          ),
        ),
        double_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
                ).pipe(
                  Schema.decodeTo(
                    Schema.Finite,
                    SchemaTransformation.transform({
                      decode: (input) => globalThis.Number(input),
                      encode: (output) => globalThis.String(output),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
        numpassword: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
          ).pipe(
            Schema.decodeTo(
              Schema.Finite,
              SchemaTransformation.transform({
                decode: (input) => globalThis.Number(input),
                encode: (output) => globalThis.String(output),
              }),
            ),
          ),
        ),
        numpassword_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/),
                ).pipe(
                  Schema.decodeTo(
                    Schema.Finite,
                    SchemaTransformation.transform({
                      decode: (input) => globalThis.Number(input),
                      encode: (output) => globalThis.String(output),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
        boolean: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(/^(?:true|1|yes|on|y|enabled|false|0|no|off|n|disabled)$/i),
          ).pipe(
            Schema.decodeTo(
              Schema.Boolean,
              SchemaTransformation.transform({
                decode: (input) => /^(?:true|1|yes|on|y|enabled)$/i.test(input),
                encode: (output) => (output ? 'true' : 'false'),
              }),
            ),
          ),
        ),
        boolean_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(/^(?:true|1|yes|on|y|enabled|false|0|no|off|n|disabled)$/i),
                ).pipe(
                  Schema.decodeTo(
                    Schema.Boolean,
                    SchemaTransformation.transform({
                      decode: (input) => /^(?:true|1|yes|on|y|enabled)$/i.test(input),
                      encode: (output) => (output ? 'true' : 'false'),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
        string: Schema.optionalKey(Schema.String),
        string_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String)),
          ),
        ),
        email: Schema.optionalKey(
          Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/)),
        ),
        email_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/),
                ),
              ),
            ),
          ),
        ),
        uuid: Schema.optionalKey(Schema.String.check(Schema.isUUID())),
        uuid_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String.check(Schema.isUUID()))),
          ),
        ),
        uuidv4: Schema.optionalKey(Schema.String.check(Schema.isUUID(4))),
        uuidv4_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String.check(Schema.isUUID(4)))),
          ),
        ),
        uuidv7: Schema.optionalKey(Schema.String.check(Schema.isUUID(7))),
        uuidv7_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String.check(Schema.isUUID(7)))),
          ),
        ),
        url: Schema.optionalKey(
          Schema.String.check(Schema.makeFilter((input) => globalThis.URL.canParse(input))),
        ),
        url_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(Schema.makeFilter((input) => globalThis.URL.canParse(input))),
              ),
            ),
          ),
        ),
        uri: Schema.optionalKey(
          Schema.String.check(Schema.makeFilter((input) => globalThis.URL.canParse(input))),
        ),
        uri_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(Schema.makeFilter((input) => globalThis.URL.canParse(input))),
              ),
            ),
          ),
        ),
        httpurl: Schema.optionalKey(
          Schema.String.check(
            Schema.makeFilter(
              (input) => globalThis.URL.canParse(input) && /^https?:\/\//.test(input),
            ),
          ),
        ),
        httpurl_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.makeFilter(
                    (input) => globalThis.URL.canParse(input) && /^https?:\/\//.test(input),
                  ),
                ),
              ),
            ),
          ),
        ),
        hostname: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(
              /^(?=.{1,253}\.?$)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[-0-9a-zA-Z]{0,61}[0-9a-zA-Z])?)*\.?$/,
            ),
          ),
        ),
        hostname_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^(?=.{1,253}\.?$)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[-0-9a-zA-Z]{0,61}[0-9a-zA-Z])?)*\.?$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        hex: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[0-9a-fA-F]*$/))),
        hex_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String.check(Schema.isPattern(/^[0-9a-fA-F]*$/)))),
          ),
        ),
        emoji: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(/^[\p{Extended_Pictographic}\p{Emoji_Component}]+$/u),
          ),
        ),
        emoji_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(/^[\p{Extended_Pictographic}\p{Emoji_Component}]+$/u),
                ),
              ),
            ),
          ),
        ),
        base64: Schema.optionalKey(Schema.String.check(Schema.isBase64())),
        base64_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String.check(Schema.isBase64()))),
          ),
        ),
        base64url: Schema.optionalKey(Schema.String.check(Schema.isBase64Url())),
        base64url_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String.check(Schema.isBase64Url()))),
          ),
        ),
        nanoid: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{21}$/))),
        nanoid_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{21}$/))),
            ),
          ),
        ),
        cuid2: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[0-9a-z]+$/))),
        cuid2_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String.check(Schema.isPattern(/^[0-9a-z]+$/)))),
          ),
        ),
        ulid: Schema.optionalKey(Schema.String.check(Schema.isULID())),
        ulid_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String.check(Schema.isULID()))),
          ),
        ),
        ipv4: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(
              /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/,
            ),
          ),
        ),
        ipv4_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        ipv6: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(
              /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/,
            ),
          ),
        ),
        ipv6_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        cidrv4: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(
              /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/,
            ),
          ),
        ),
        cidrv4_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        cidrv6: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(
              /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/,
            ),
          ),
        ),
        cidrv6_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        date: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(
              /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$/,
            ),
          ),
        ),
        date_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        time: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(
              /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/,
            ),
          ),
        ),
        time_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        datetime: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(
              /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|([+-](?:[01]\d|2[0-3]):[0-5]\d)))$/,
            ),
          ),
        ),
        datetime_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|([+-](?:[01]\d|2[0-3]):[0-5]\d)))$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        duration: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(
              /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/,
            ),
          ),
        ),
        duration_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        byte: Schema.optionalKey(Schema.String),
        byte_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String)),
          ),
        ),
        strpassword: Schema.optionalKey(Schema.String),
        strpassword_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String)),
          ),
        ),
        mac: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$|^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/),
          ),
        ),
        mac_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$|^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        e164: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^\+[1-9]\d{6,14}$/))),
        e164_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(Schema.String.check(Schema.isPattern(/^\+[1-9]\d{6,14}$/))),
            ),
          ),
        ),
        creditcard: Schema.optionalKey(Schema.String),
        creditcard_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String)),
          ),
        ),
        iban: Schema.optionalKey(Schema.String),
        iban_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String)),
          ),
        ),
        currencycode: Schema.optionalKey(Schema.String),
        currencycode_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(Schema.Array(Schema.String)),
          ),
        ),
        ksuid: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[A-Za-z0-9]{27}$/))),
        ksuid_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(Schema.String.check(Schema.isPattern(/^[A-Za-z0-9]{27}$/))),
            ),
          ),
        ),
        xid: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[0-9a-vA-V]{20}$/))),
        xid_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(Schema.String.check(Schema.isPattern(/^[0-9a-vA-V]{20}$/))),
            ),
          ),
        ),
        guid: Schema.optionalKey(
          Schema.String.check(
            Schema.isPattern(
              /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/,
            ),
          ),
        ),
        guid_arr: Schema.optionalKey(
          Schema.Unknown.pipe(
            Schema.decodeTo(
              Schema.Unknown,
              SchemaTransformation.transform<unknown, unknown>({
                decode: (input) =>
                  input === undefined || globalThis.Array.isArray(input) ? input : [input],
                encode: (output) => output,
              }),
            ),
            Schema.decodeTo(
              Schema.Array(
                Schema.String.check(
                  Schema.isPattern(
                    /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/,
                  ),
                ),
              ),
            ),
          ),
        ),
        tx_trim: Schema.optionalKey(Schema.Trim),
        tx_lower: Schema.optionalKey(
          Schema.String.pipe(Schema.decodeTo(Schema.String, SchemaTransformation.toLowerCase())),
        ),
        tx_upper: Schema.optionalKey(
          Schema.String.pipe(Schema.decodeTo(Schema.String, SchemaTransformation.toUpperCase())),
        ),
        tx_normalize: Schema.optionalKey(
          Schema.String.pipe(
            Schema.decodeTo(
              Schema.String,
              SchemaTransformation.transform({
                decode: (input) => input.normalize('NFKC'),
                encode: (output) => output,
              }),
            ),
          ),
        ),
        tx_email_trim: Schema.optionalKey(
          Schema.Trim.check(Schema.isPattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/)),
        ),
        tx_uuid_trim: Schema.optionalKey(Schema.Trim.check(Schema.isUUID())),
        tx_email_lower: Schema.optionalKey(
          Schema.String.pipe(
            Schema.decodeTo(Schema.String, SchemaTransformation.toLowerCase()),
          ).check(Schema.isPattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/)),
        ),
      }),
    ),
  ),
  (c) => {},
)
