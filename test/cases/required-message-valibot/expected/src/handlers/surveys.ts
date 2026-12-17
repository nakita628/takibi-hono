import { Hono } from 'hono'
import { sValidator } from '@hono/standard-validator'
import * as v from 'valibot'
import { TitleSchema, NewSurveySchema } from '../components'

export const surveysHandler = new Hono().post(
  '/surveys',
  sValidator(
    'header',
    v.object({ 'x-delete-key': TitleSchema }, (issue) => {
      if (issue.expected === '"x-delete-key"') return 'Enter a title'
      const message =
        v.getSpecificMessage(v.object, issue.lang) ??
        v.getSchemaMessage(issue.lang) ??
        v.getGlobalMessage(issue.lang)
      return message === undefined
        ? issue.message
        : typeof message === 'function'
          ? message(issue)
          : message
    }),
  ),
  sValidator('json', NewSurveySchema),
  (c) => {},
)
