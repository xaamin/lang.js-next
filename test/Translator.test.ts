import { Translator } from '../src'

function translator(): Translator {
  return new Translator({
    locale: 'en',
    fallback: 'es',
    messages: {
      'en.messages': {
        title: 'Your profile',
        remaining: 'You have :amount of :limit left',
        apples: '{0} none | [1, 19] some | [20, *] many',
        simple: 'one apple | :count apples',
        terms: 'Read <link>the :name</link> and <b>sign</b>',
      },
      'es.messages': { title: 'Tu perfil', only_es: 'Solo en español' },
      'blog::en.posts': { published: 'Published by :author' },
    },
  })
}

describe('keys and messages', () => {
  test('uses English by default', () => {
    expect(new Translator().getLocale()).toBe('en')
  })

  test('trims the parts of keys and Lang.js entries', () => {
    const lang = new Translator({ messages: { ' blog :: en . posts ': { title: 'ok' } } })

    expect(lang.get(' blog :: posts . title ')).toBe('ok')
  })

  test('trims every segment and condition argument of a plural', () => {
    const lang = translator()

    expect(lang.choice('messages.apples', 0)).toBe('none')
    expect(lang.choice('messages.apples', 5)).toBe('some')
    expect(lang.choice('messages.apples', 30)).toBe('many')
    expect(lang.choice('messages.simple', 1)).toBe('one apple')
    expect(lang.choice('messages.simple', 4)).toBe('4 apples')
  })

  test('rejects a Lang.js entry that is neither a group nor JSON lines', () => {
    expect(() => new Translator({ messages: { 'blog::en': {} } })).toThrow('must be "[namespace::]locale.group"')
  })

  test('reads JSON lines written at the root of a locale or as Laravel-JS-Localization exports them', () => {
    const lang = new Translator({
      locale: 'es',
      messages: { es: { Hello: 'Hola' }, 'pl:strings': { Hello: 'Cześć' }, 'es.messages': { title: 'Tu perfil' } },
    })

    expect(lang.get('Hello')).toBe('Hola')
    expect(lang.get('Hello', {}, 'pl')).toBe('Cześć')
    expect(lang.get('messages.title')).toBe('Tu perfil')
  })

  test('merges groups added twice and adds lines by key', () => {
    const lang = translator()

    lang.addMessages('en', 'messages', { added: 'Added' })
    lang.addLines({ 'messages.errors.required': 'This field is required.', without_group: 'x' }, 'en')

    expect(lang.get('messages.title')).toBe('Your profile')
    expect(lang.get('messages.added')).toBe('Added')
    expect(lang.get('messages.errors.required')).toBe('This field is required.')
    expect(lang.get('messages.errors')).toEqual({ required: 'This field is required.' })
  })

  test('replaces every line with setMessages', () => {
    const lang = translator()

    lang.setMessages({ 'en.other': { a: 'b' } })

    expect(lang.get('messages.title')).toBe('messages.title')
    expect(lang.get('other.a')).toBe('b')
  })

  test('looks for JSON lines first, with the text as key', () => {
    const lang = translator()

    lang.addJson('en', { 'Hello :name': 'Hi :name', 'messages.title': 'From JSON' })

    expect(lang.get('Hello :name', { name: 'Dayle' })).toBe('Hi Dayle')
    expect(lang.get('messages.title')).toBe('From JSON')
    expect(lang.has('Hello :name')).toBe(true)
  })

  test('tells the line type apart with string() and array()', () => {
    const lang = translator()

    expect(lang.string('messages.title')).toBe('Your profile')
    expect(() => lang.string('messages')).toThrow('must be a string, object given')
    expect(lang.array('messages')).toMatchObject({ title: 'Your profile' })
    expect(() => lang.array('messages.title')).toThrow('must be an array, string given')
  })
})

describe('locales', () => {
  test('uses the fallback per key and can skip it', () => {
    const lang = translator()

    expect(lang.get('messages.only_es')).toBe('Solo en español')
    expect(lang.get('messages.only_es', {}, undefined, false)).toBe('messages.only_es')
    expect(lang.has('messages.only_es')).toBe(true)
    expect(lang.hasForLocale('messages.only_es')).toBe(false)
  })

  test('a regional locale also tries its language before the fallback', () => {
    const lang = translator()

    lang.setLocale('en-GB')

    expect(lang.get('messages.title')).toBe('Your profile')
    expect(lang.choice('messages.simple', 2)).toBe('2 apples')
  })

  test('decides the locales with a resolver', () => {
    const lang = translator()

    lang.determineLocalesUsing((locales) => locales.filter((locale) => locale !== 'es'))

    expect(lang.get('messages.only_es')).toBe('messages.only_es')

    lang.determineLocalesUsing(null)

    expect(lang.get('messages.only_es')).toBe('Solo en español')
  })

  test('picks the plural of the fallback when the locale lacks the key', () => {
    const lang = new Translator({ locale: 'ru', fallback: 'en', messages: { 'en.a': { b: 'one|many' } } })

    expect(lang.choice('a.b', 5)).toBe('many')
  })

  test('changes the locale, notifies and rejects paths', () => {
    const lang = translator()
    const listener = vi.fn()
    const stop = lang.onLocaleChange(listener)

    lang.setLocale('es')
    lang.setLocale('es')

    expect(lang.get('messages.title')).toBe('Tu perfil')
    expect(lang.isLocale('es')).toBe(true)
    expect(lang.currentLocale()).toBe('es')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith('es', 'en')

    stop()
    lang.setLocale('en')

    expect(listener).toHaveBeenCalledTimes(1)
    expect(() => lang.setLocale('../en')).toThrow('Invalid characters')

    lang.setFallback(null)

    expect(lang.getFallback()).toBeNull()
    expect(lang.get('messages.only_es')).toBe('messages.only_es')
  })
})

describe('replacements', () => {
  test('counts lists, sets and maps for choice', () => {
    const lang = translator()

    expect(lang.choice('messages.simple', ['a', 'b'])).toBe('2 apples')
    expect(lang.choice('messages.simple', new Set(['a']))).toBe('one apple')
  })

  test('prints objects with their stringable handler, through the prototype chain', () => {
    class Money {
      constructor(public cents: number) {}
    }

    class Price extends Money {}

    const lang = translator()

    lang.stringable(Money, (money) => `$${(money.cents / 100).toFixed(2)}`)

    expect(lang.get('messages.remaining', { amount: new Price(4550), limit: new Money(10000) })).toBe('You have $45.50 of $100.00 left')
    expect(lang.get('messages.remaining', { amount: { toString: () => 'some' }, limit: 2n })).toBe('You have some of 2 left')
  })

  test('returns the parts of a line with tags for rich text', () => {
    const lang = translator()

    const parts = lang.rich('messages.terms', {
      name: 'terms',
      link: (text) => ({ type: 'link', text }),
      b: (text) => ({ type: 'b', text }),
    })

    expect(parts).toEqual(['Read ', { type: 'link', text: 'the terms' }, ' and ', { type: 'b', text: 'sign' }])
    expect(lang.rich('messages.remaining', { amount: 1, limit: 2 })).toEqual(['You have 1 of 2 left'])
    expect(lang.rich('messages', {})).toEqual(['messages'])
  })

  test('calls the missing keys handler, but not while checking has()', () => {
    const lang = translator()
    const handler = vi.fn((key: string) => `missing ${key}`)

    lang.handleMissingKeysUsing(handler)

    expect(lang.has('messages.nothing')).toBe(false)
    expect(handler).not.toHaveBeenCalled()
    expect(lang.get('messages.nothing', { x: 1 })).toBe('missing messages.nothing')
    expect(handler).toHaveBeenCalledWith('messages.nothing', { x: 1 }, 'en', true)

    lang.handleMissingKeysUsing(() => undefined)

    expect(lang.get('messages.nothing')).toBe('messages.nothing')
  })

  test('lets the handler translate without looping', () => {
    const lang = translator()

    lang.handleMissingKeysUsing((key) => lang.string(`other.${key}`))

    expect(lang.get('nothing')).toBe('other.nothing')
  })
})

describe('selector', () => {
  test('can be replaced', () => {
    const lang = translator()
    const selector = lang.getSelector()

    lang.setSelector(selector)

    expect(lang.getSelector()).toBe(selector)
    expect(selector.getPluralIndex('xx', 3)).toBe(0)
    expect(lang.getLoaded().blog?.posts?.en).toEqual({ published: 'Published by :author' })
  })
})
