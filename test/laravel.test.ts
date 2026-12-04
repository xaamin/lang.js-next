import cases from './fixtures/laravel-cases.json'
import expected from './fixtures/laravel-expected.json'
import { pluralIndex, Translator, type Lines, type Replacements } from '../src'

/**
 * The calls in `fixtures/laravel-cases.json` must return what Laravel's own translator returned
 * for them (`fixtures/laravel-expected.json`, written by `scripts/laravel-fixture.php`)
 */
function translator(): Translator {
  const instance = new Translator({ locale: cases.locale, fallback: cases.fallback })

  for (const [locale, groups] of Object.entries(cases.messages)) {
    for (const [group, lines] of Object.entries(groups)) {
      instance.addMessages(locale, group, lines as Lines)
    }
  }

  for (const [namespace, locales] of Object.entries(cases.namespaced)) {
    for (const [locale, groups] of Object.entries(locales)) {
      for (const [group, lines] of Object.entries(groups)) {
        instance.addMessages(locale, group, lines as Lines, namespace)
      }
    }
  }

  return instance
}

const locale = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

describe(`parity with Laravel ${expected.laravel}`, () => {
  const lang = translator()

  test.each(cases.get.map((call, index) => [index, call, expected.get[index]] as const))('get #%i %j', (_index, call, result) => {
    const [key, replace, target] = call as [string, Replacements, string | null]

    expect(lang.get(key, replace, locale(target))).toEqual(result)
  })

  test.each(cases.choice.map((call, index) => [index, call, expected.choice[index]] as const))('choice #%i %j', (_index, call, result) => {
    const [key, number, replace, target] = call as [string, number, Replacements, string | null]

    expect(lang.choice(key, number, replace, locale(target))).toBe(result)
  })

  test('tags with a function', () => {
    const [key, tag] = cases.tag as [string, string]

    expect(lang.get(key, { [tag]: (text: string) => `[${text}]` })).toBe(expected.tag)
  })

  test('lists and groups', () => {
    const [key, replace] = cases.lists as [string, Replacements]

    expect(lang.get(key, replace)).toEqual(expected.lists)
    expect(lang.get(cases.group)).toEqual(expected.group)
  })
})

describe(`plural forms of Laravel ${expected.laravel}`, () => {
  test.each(cases.plural.locales)('%s', (locale) => {
    const indexes = cases.plural.numbers.map((number) => pluralIndex(locale, number))

    expect(indexes).toEqual((expected.plural as Record<string, number[]>)[locale])
  })
})
