import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import { NewSurveySchema } from '../components'

export const surveysHandler = new Hono().post(
  '/surveys',
  sValidator('json', NewSurveySchema),
  (c) => {},
)
