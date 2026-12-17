import * as v from 'valibot'

export const TitleSchema = v.pipe(v.string('Enter a title'), v.minCodePoints(1))

export type Title = v.InferOutput<typeof TitleSchema>

export const NewSurveySchema = v.object(
  { title: TitleSchema, summary: v.pipe(TitleSchema, v.description('What the survey is about.')) },
  (issue) => {
    if (issue.expected === '"title"') return 'Enter a title'
    if (issue.expected === '"summary"') return 'Enter a title'
    const message =
      v.getSpecificMessage(v.object, issue.lang) ??
      v.getSchemaMessage(issue.lang) ??
      v.getGlobalMessage(issue.lang)
    return message === undefined
      ? issue.message
      : typeof message === 'function'
        ? message(issue)
        : message
  },
)

export type NewSurvey = v.InferOutput<typeof NewSurveySchema>
