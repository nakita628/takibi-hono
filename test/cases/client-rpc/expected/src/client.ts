import { hc } from 'hono/client'
import type { AppType } from '.'

type Client = ReturnType<typeof hc<AppType>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<AppType>(...args)

export const client = hcWithType('/', { init: { credentials: 'include' } }).api
