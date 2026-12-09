import { hc } from 'hono/client'
import type { AppType } from '@acme/api'

const baseUrl = process.env.API_URL!

type Client = ReturnType<typeof hc<AppType>>

const hcWithType = (...args: Parameters<typeof hc>): Client => hc<AppType>(...args)

export const client = hcWithType(baseUrl)
