import { Hono } from 'hono'
import {
  integerHandler,
  int32Handler,
  int64Handler,
  bigintHandler,
  uint32Handler,
  uint64Handler,
  numberHandler,
  floatHandler,
  float32Handler,
  float64Handler,
  doubleHandler,
  numpasswordHandler,
  booleanHandler,
  stringHandler,
  emailHandler,
  uuidHandler,
  uuidv4Handler,
  uuidv7Handler,
  urlHandler,
  uriHandler,
  httpurlHandler,
  hostnameHandler,
  hexHandler,
  emojiHandler,
  base64Handler,
  base64urlHandler,
  nanoidHandler,
  cuid2Handler,
  ulidHandler,
  ipv4Handler,
  ipv6Handler,
  cidrv4Handler,
  cidrv6Handler,
  dateHandler,
  timeHandler,
  datetimeHandler,
  durationHandler,
  byteHandler,
  strpasswordHandler,
  macHandler,
  e164Handler,
  creditcardHandler,
  ibanHandler,
  currencycodeHandler,
  ksuidHandler,
  xidHandler,
  guidHandler,
  trimHandler,
  txlowerHandler,
  txupperHandler,
  txnormalizeHandler,
  txemailHandler,
  inullHandler,
  ienumHandler,
  nenumHandler,
  benumHandler,
  iconstHandler,
  senumHandler,
  sconstHandler,
  numericsenumHandler,
  rangeHandler,
  exclusiveHandler,
  multipleHandler,
  int64rangeHandler,
  lengthHandler,
  patternHandler,
  oneofHandler,
  schemarefHandler,
  simplearrHandler,
  simplestrarrHandler,
  labelHandler,
  labelstrHandler,
  matrixstrHandler,
  labelarrHandler,
  labelexplodeHandler,
  matrixHandler,
  matrixarrHandler,
  matrixexplodeHandler,
  simpleobjHandler,
  simpleobjxHandler,
  labelobjxHandler,
  matrixobjHandler,
  matrixobjxHandler,
  allofHandler,
  oneofisHandler,
  orgsHandler,
  namedHandler,
  paramrefHandler,
  sharedHandler,
  overrideHandler,
} from './handlers'

const app = new Hono()

export const api = app
  .route('/', integerHandler)
  .route('/', int32Handler)
  .route('/', int64Handler)
  .route('/', bigintHandler)
  .route('/', uint32Handler)
  .route('/', uint64Handler)
  .route('/', numberHandler)
  .route('/', floatHandler)
  .route('/', float32Handler)
  .route('/', float64Handler)
  .route('/', doubleHandler)
  .route('/', numpasswordHandler)
  .route('/', booleanHandler)
  .route('/', stringHandler)
  .route('/', emailHandler)
  .route('/', uuidHandler)
  .route('/', uuidv4Handler)
  .route('/', uuidv7Handler)
  .route('/', urlHandler)
  .route('/', uriHandler)
  .route('/', httpurlHandler)
  .route('/', hostnameHandler)
  .route('/', hexHandler)
  .route('/', emojiHandler)
  .route('/', base64Handler)
  .route('/', base64urlHandler)
  .route('/', nanoidHandler)
  .route('/', cuid2Handler)
  .route('/', ulidHandler)
  .route('/', ipv4Handler)
  .route('/', ipv6Handler)
  .route('/', cidrv4Handler)
  .route('/', cidrv6Handler)
  .route('/', dateHandler)
  .route('/', timeHandler)
  .route('/', datetimeHandler)
  .route('/', durationHandler)
  .route('/', byteHandler)
  .route('/', strpasswordHandler)
  .route('/', macHandler)
  .route('/', e164Handler)
  .route('/', creditcardHandler)
  .route('/', ibanHandler)
  .route('/', currencycodeHandler)
  .route('/', ksuidHandler)
  .route('/', xidHandler)
  .route('/', guidHandler)
  .route('/', trimHandler)
  .route('/', txlowerHandler)
  .route('/', txupperHandler)
  .route('/', txnormalizeHandler)
  .route('/', txemailHandler)
  .route('/', inullHandler)
  .route('/', ienumHandler)
  .route('/', nenumHandler)
  .route('/', benumHandler)
  .route('/', iconstHandler)
  .route('/', senumHandler)
  .route('/', sconstHandler)
  .route('/', numericsenumHandler)
  .route('/', rangeHandler)
  .route('/', exclusiveHandler)
  .route('/', multipleHandler)
  .route('/', int64rangeHandler)
  .route('/', lengthHandler)
  .route('/', patternHandler)
  .route('/', oneofHandler)
  .route('/', schemarefHandler)
  .route('/', simplearrHandler)
  .route('/', simplestrarrHandler)
  .route('/', labelHandler)
  .route('/', labelstrHandler)
  .route('/', matrixstrHandler)
  .route('/', labelarrHandler)
  .route('/', labelexplodeHandler)
  .route('/', matrixHandler)
  .route('/', matrixarrHandler)
  .route('/', matrixexplodeHandler)
  .route('/', simpleobjHandler)
  .route('/', simpleobjxHandler)
  .route('/', labelobjxHandler)
  .route('/', matrixobjHandler)
  .route('/', matrixobjxHandler)
  .route('/', allofHandler)
  .route('/', oneofisHandler)
  .route('/', orgsHandler)
  .route('/', namedHandler)
  .route('/', paramrefHandler)
  .route('/', sharedHandler)
  .route('/', overrideHandler)

export default app
