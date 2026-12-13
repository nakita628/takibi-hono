import * as z from 'zod'

export const TagSchema = z.enum(['dog', 'cat', 'bird'])
