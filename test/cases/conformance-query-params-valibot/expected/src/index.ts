import { Hono } from 'hono'
import {
  paramsHandler,
  literalsHandler,
  optionalHandler,
  defaultsHandler,
  requiredHandler,
  limitsHandler,
  stylesHandler,
  objectsHandler,
  sharedHandler,
  openHandler,
  isoHandler,
  inheritedHandler,
  absentHandler,
  refsHandler,
  combinatorsHandler,
  contentHandler,
} from './handlers'

const app = new Hono()

export const api = app
  .route('/', paramsHandler)
  .route('/', literalsHandler)
  .route('/', optionalHandler)
  .route('/', defaultsHandler)
  .route('/', requiredHandler)
  .route('/', limitsHandler)
  .route('/', stylesHandler)
  .route('/', objectsHandler)
  .route('/', sharedHandler)
  .route('/', openHandler)
  .route('/', isoHandler)
  .route('/', inheritedHandler)
  .route('/', absentHandler)
  .route('/', refsHandler)
  .route('/', combinatorsHandler)
  .route('/', contentHandler)

export default app
