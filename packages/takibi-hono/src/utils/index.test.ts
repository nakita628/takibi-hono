import { describe, expect, it, vi } from 'vite-plus/test'

import {
  applyRangeOps,
  capitalizeFirst,
  debounce,
  freeFileName,
  freeName,
  looseName,
  makeBarrel,
  startsAtParameter,
  toHandlerVarName,
  toKebabCase,
  toOperationVarName,
  toSpecifier,
} from './index.js'

describe('toKebabCase', () => {
  it.each([
    ['pets', 'pets'],
    ['realTimeEvents', 'real-time-events'],
    ['userAPIKeys', 'user-api-keys'],
    ['user_profiles', 'user-profiles'],
    ['{org_id}', 'org-id'],
    ['2024-01', '2024-01'],
  ])('%s → %s', (segment, expected) => {
    expect(toKebabCase(segment)).toBe(expected)
  })
})

describe('startsAtParameter', () => {
  it.each([
    ['/{slug}', true],
    ['/{org_id}/items', true],
    ['/pets/{petId}', false],
    ['/', false],
  ])('%s → %s', (path, expected) => {
    expect(startsAtParameter(path)).toBe(expected)
  })
})

describe('freeName', () => {
  it.each([
    ['app', [], 'app'],
    ['app', ['app'], 'app2'],
    ['app', ['app', 'app2'], 'app3'],
    ['app', ['app2'], 'app'],
  ])('%s among %j → %s', (base, taken, expected) => {
    expect(freeName(base, taken)).toBe(expected)
  })
})

describe('makeBarrel', () => {
  it('re-exports every file, in the order given', () => {
    expect(makeBarrel(['users', '__root', 'pets'])).toBe(
      "export*from'./users'\nexport*from'./__root'\nexport*from'./pets'",
    )
  })

  it('is empty for no files', () => {
    expect(makeBarrel([])).toBe('')
  })
})

describe('capitalizeFirst', () => {
  it.each([
    ['books', 'Books'],
    ['__root', '__Root'],
    ['$ref', '$Ref'],
    ['', ''],
  ])('%s → %s', (name, expected) => {
    expect(capitalizeFirst(name)).toBe(expected)
  })
})

describe('toOperationVarName', () => {
  it.each([
    ['post', '/posts', 'postPostsHandler'],
    ['get', '/users/:id', 'getUsersIdHandler'],
    ['get', '/', 'getHandler'],
    ['get', '/pets/', 'getPetsIndexHandler'],
    ['delete', '/2024-01/reports', 'delete202401ReportsHandler'],
  ])('%s %s → %s', (method, path, expected) => {
    expect(toOperationVarName(method, path)).toBe(expected)
  })
})

describe('toHandlerVarName', () => {
  it.each([
    ['users', 'usersHandler'],
    ['real-time-events', 'realTimeEventsHandler'],
    ['realTimeEvents', 'realTimeEventsHandler'],
    ['__root', '__rootHandler'],
    ['APIKeys', 'apiKeysHandler'],
    ['URLs', 'urlsHandler'],
    ['2024-01', '_202401Handler'],
  ])('%s → %s', (fileName, expected) => {
    expect(toHandlerVarName(fileName)).toBe(expected)
  })
})

describe('looseName', () => {
  it.each([
    ['real-time-events', 'realtimeevents'],
    ['user_profiles', 'userprofiles'],
    ['realTimeEvents', 'realtimeevents'],
    ['__root', '__root'],
  ])('%s → %s', (name, expected) => {
    expect(looseName(name)).toBe(expected)
  })
})

describe('freeFileName', () => {
  it.each([
    ['index', [], 'index'],
    ['index', ['index'], '_index'],
    ['index', ['index', '_index'], '__index'],
  ])('%s among %j → %s', (name, used, expected) => {
    expect(freeFileName(name, new Set(used))).toBe(expected)
  })
})

describe('toSpecifier', () => {
  it.each([
    ['./components/index.ts', './components'],
    ['./handlers/pets.ts', './handlers/pets'],
    ['..\\components\\index.ts', '../components'],
    ['index.ts', ''],
  ])('%s → %s', (file, expected) => {
    expect(toSpecifier(file)).toBe(expected)
  })
})

describe('applyRangeOps', () => {
  it('replaces every range, whatever the order they are given in', () => {
    expect(
      applyRangeOps('abcdef', [
        [0, 1, 'X'],
        [4, 6, 'YZ!'],
        [2, 2, '-'],
      ]),
    ).toBe('Xb-cdYZ!')
  })

  it('is the code itself without ranges', () => {
    expect(applyRangeOps('abc', [])).toBe('abc')
  })
})

describe('debounce', () => {
  it('calls back once, the delay after the last call', () => {
    vi.useFakeTimers()
    const callback = vi.fn<() => void>()
    const debounced = debounce(100, callback)
    debounced()
    vi.advanceTimersByTime(60)
    debounced()
    vi.advanceTimersByTime(60)
    expect(callback).toHaveBeenCalledTimes(0)
    vi.advanceTimersByTime(40)
    expect(callback).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
