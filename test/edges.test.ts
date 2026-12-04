import { ArrayLoader, FetchLoader, MessageSelector, Translator } from '../src'

describe('plural segments', () => {
  const selector = new MessageSelector()

  test('matches conditions up to a number', () => {
    expect(selector.choose('[*,5] few|[6,*] many', 3, 'en')).toBe('few')
    expect(selector.choose('[*,5] few|[6,*] many', 9, 'en')).toBe('many')
  })

  test('uses the first segment when the line has fewer segments than the forms of the locale', () => {
    expect(selector.choose('one|two', 5, 'ar')).toBe('one')
  })
})

describe('lines', () => {
  const lang = new Translator({
    messages: {
      'en.messages': {
        welcome: 'Welcome, :name',
        empty_list: [],
        group: { items: ['first :x', 'second :x'], deep: { title: ':x deep' } },
      },
    },
  })

  test('chooses with the key itself when its line is a group', () => {
    expect(lang.choice('messages.group', 2)).toBe('messages.group')
  })

  test('treats an empty list as missing', () => {
    expect(lang.get('messages.empty_list')).toBe('messages.empty_list')
  })

  test('replaces the placeholders of lists and groups inside a group', () => {
    expect(lang.get('messages.group', { x: 'y' })).toEqual({ items: ['first y', 'second y'], deep: { title: 'y deep' } })
  })

  test('does not go through a string when following a path', () => {
    expect(lang.get('messages.welcome.extra')).toBe('messages.welcome.extra')
  })

  test('reads a key with an empty namespace as the app own', () => {
    expect(lang.get('::messages.welcome', { name: 'Dayle' })).toBe('Welcome, Dayle')
  })

  test('says a list is an array when a string was expected', () => {
    expect(() => lang.string('messages.group.items')).toThrow('must be a string, array given')
  })

  test('merges nested groups added twice', () => {
    const merged = new Translator()

    merged.addMessages('en', 'messages', { errors: { required: 'Required', email: 'Email' } })
    merged.addMessages('en', 'messages', { errors: { email: 'Valid email' } })

    expect(merged.get('messages.errors')).toEqual({ required: 'Required', email: 'Valid email' })
  })
})

describe('loaders without a namespace', () => {
  test('ArrayLoader reads null as the app own lines', () => {
    const loader = new ArrayLoader().addMessages('en', 'messages', { a: 'b' }, null)

    expect(loader.load('en', 'messages', null)).toEqual({ a: 'b' })
    expect(loader.load('en', 'missing')).toEqual({})
  })

  test('FetchLoader reads the JSON lines with a null namespace', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ Hello: 'Hi' }))) as unknown as typeof fetch

    await expect(new FetchLoader({ path: '/lang', fetch: fetcher }).load('en', '*', null)).resolves.toEqual({ Hello: 'Hi' })
    expect(fetcher).toHaveBeenCalledWith('/lang/en.json', undefined)
  })
})
