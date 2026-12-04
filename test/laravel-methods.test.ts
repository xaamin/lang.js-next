import { ArrayLoader, FetchLoader, Lang, type Lines, type Loader, Translator } from '../src'

describe('loaders', () => {
  test('asks the loader for each group once, including the JSON lines', () => {
    const loader = new ArrayLoader()
    const load = vi.spyOn(loader, 'load')

    loader.addMessages('en', 'messages', { welcome: 'Welcome' })
    loader.addMessages('en', '*', { Hello: 'Hi' }, '*')
    loader.addMessages('en', 'posts', { title: 'Posts' }, 'blog')

    const lang = new Translator({ loader })

    expect(lang.get('messages.welcome')).toBe('Welcome')
    expect(lang.get('messages.welcome')).toBe('Welcome')
    expect(lang.get('Hello')).toBe('Hi')
    expect(lang.get('blog::posts.title')).toBe('Posts')
    expect(load).toHaveBeenCalledWith('en', 'messages', '*')
    expect(load.mock.calls.filter(([, group]) => group === 'messages')).toHaveLength(1)
    expect(lang.isLoaded('*', 'messages', 'en')).toBe(true)
    expect(lang.getLoader()).toBe(loader)
  })

  test('keeps lines added before the group is loaded, as Laravel does', () => {
    const loader = new ArrayLoader().addMessages('en', 'messages', { welcome: 'From loader', other: 'Other' })
    const lang = new Translator({ loader })

    lang.addLines({ 'messages.welcome': 'Added' }, 'en')

    expect(lang.get('messages.welcome')).toBe('Added')
    expect(lang.get('messages.other')).toBe('messages.other')
  })

  test('registers namespaces and JSON paths in the loader, and paths when it reads them', () => {
    const loader = new ArrayLoader()
    const lang = new Translator({ loader })

    lang.addNamespace('blog', '/vendor/blog/lang')
    lang.addJsonPath('/lang/extra')

    expect(loader.namespaces()).toEqual({ blog: '/vendor/blog/lang' })
    expect(loader.jsonPathsAdded()).toEqual(['/lang/extra'])
    expect(() => lang.addPath('/lang')).toThrow('The loader does not read paths.')
  })

  test('waits for an asynchronous loader with preload()', async () => {
    const loader: Loader = {
      load: vi.fn(async (locale: string, group: string): Promise<Lines> => (group === 'messages' ? { welcome: `Welcome (${locale})` } : {})),
      addNamespace: vi.fn(),
      addJsonPath: vi.fn(),
      namespaces: () => ({}),
    }
    const lang = new Translator({ locale: 'en-GB', fallback: 'es', loader })

    expect(lang.get('messages.welcome')).toBe('messages.welcome')

    await lang.preload(['messages'])

    expect(lang.get('messages.welcome')).toBe('Welcome (en-GB)')
    expect(lang.get('messages.welcome', {}, 'es')).toBe('Welcome (es)')
    expect(loader.load).toHaveBeenCalledWith('en', 'messages', '*')

    const calls = vi.mocked(loader.load).mock.calls.length

    await lang.preload(['messages'], ['es'])
    await Promise.all([lang.load('*', 'other', 'fr'), lang.load('*', 'other', 'fr')])

    expect(vi.mocked(loader.load).mock.calls.length).toBe(calls + 1)
  })
})

describe('FetchLoader', () => {
  function server(files: Record<string, unknown>, failing: string[] = []): typeof fetch {
    return vi.fn(async (url: RequestInfo | URL) => {
      const path = String(url)

      if (failing.includes(path)) {
        return new Response('error', { status: 500 })
      }

      return path in files ? new Response(JSON.stringify(files[path])) : new Response('missing', { status: 404 })
    }) as unknown as typeof fetch
  }

  test('reads groups, JSON lines and namespaces with the vendor overrides of Laravel', async () => {
    const fetcher = server({
      '/lang/en/messages.json': { welcome: 'Welcome', nested: { a: 'A', b: 'B' } },
      '/more/en/messages.json': { nested: { b: 'B2' } },
      '/lang/en.json': { Hello: 'Hi' },
      '/extra/en.json': { Bye: 'Bye' },
      '/packages/blog/en/posts.json': { title: 'Posts', author: 'By :name' },
      '/lang/vendor/blog/en/posts.json': { title: 'Our posts' },
    })
    const loader = new FetchLoader({ path: '/lang/', fetch: fetcher, init: { credentials: 'include' } })
    const lang = new Translator({ loader })

    lang.addPath('/more')
    lang.addJsonPath('/extra')
    lang.addNamespace('blog', '/packages/blog')

    await lang.preload(['messages', 'blog::posts', 'missing'])

    expect(lang.get('messages.welcome')).toBe('Welcome')
    expect(lang.get('messages.nested')).toEqual({ a: 'A', b: 'B2' })
    expect(lang.get('Hello')).toBe('Hi')
    expect(lang.get('Bye')).toBe('Bye')
    expect(lang.get('blog::posts.title')).toBe('Our posts')
    expect(lang.get('blog::posts.author', { name: 'Taylor' })).toBe('By Taylor')
    expect(lang.get('missing.key')).toBe('missing.key')
    expect(loader.namespaces()).toEqual({ blog: '/packages/blog' })
    expect(fetcher).toHaveBeenCalledWith('/lang/en/messages.json', { credentials: 'include' })
  })

  test('has no lines for an unknown namespace and fails on server errors', async () => {
    const loader = new FetchLoader({ path: '/lang', fetch: server({}, ['/lang/en/broken.json']) })

    await expect(loader.load('en', 'posts', 'unknown')).resolves.toEqual({})
    await expect(loader.load('en', 'broken', null)).rejects.toThrow('Could not load the lang file [/lang/en/broken.json]: 500.')
  })

  test('uses the global fetch by default', async () => {
    const original = globalThis.fetch

    globalThis.fetch = server({ '/lang/en/a.json': { b: 'c' } })

    try {
      await expect(new FetchLoader({ path: '/lang' }).load('en', 'a')).resolves.toEqual({ b: 'c' })
    } finally {
      globalThis.fetch = original
    }
  })
})

describe('Laravel methods', () => {
  test('locale() is an alias of getLocale()', () => {
    expect(new Translator({ locale: 'es' }).locale()).toBe('es')
  })

  test('replaces and returns the loaded lines in Laravel shape', () => {
    const lang = new Translator()

    lang.setLoaded({ '*': { messages: { en: { welcome: 'Welcome' } }, '*': { en: { Hello: 'Hi' } } } })

    expect(lang.get('messages.welcome')).toBe('Welcome')
    expect(lang.get('Hello')).toBe('Hi')
    expect(lang.getLoaded()['*']?.messages?.en).toEqual({ welcome: 'Welcome' })
  })

  test('caches parsed keys and lets you set or flush them', () => {
    const lang = new Translator({ messages: { 'en.messages': { welcome: 'Welcome' }, 'en.other': { x: 'X' } } })

    expect(lang.parseKey('blog :: posts.title.long')).toEqual(['blog', 'posts', 'title.long'])
    expect(lang.parseKey('messages')).toEqual(['*', 'messages', null])

    lang.setParsedKey('alias', ['*', 'messages', 'welcome'])

    expect(lang.get('alias')).toBe('Welcome')

    lang.setParsedKey('messages.welcome', ['*', 'other', 'x'])

    expect(lang.get('messages.welcome')).toBe('X')

    lang.flushParsedKeys()

    expect(lang.get('messages.welcome')).toBe('Welcome')
    expect(lang.get('alias')).toBe('alias')
  })
})

describe('macros', () => {
  afterEach(() => {
    Lang.flushMacros()
    Lang.reset()
  })

  test('adds methods to translators and to the facade, with this bound', () => {
    Lang.setMessages({ 'en.messages': { welcome: 'Welcome, :name' } })
    Lang.macro('shout', function (this: Translator, key: string, name: string) {
      return this.string(key, { name }).toUpperCase()
    })

    const shout = (Lang as unknown as { shout: (key: string, name: string) => string }).shout
    const translator = Lang.instance() as unknown as { shout: (key: string, name: string) => string }

    expect(Lang.hasMacro('shout')).toBe(true)
    expect(shout('messages.welcome', 'dayle')).toBe('WELCOME, DAYLE')
    expect(translator.shout('messages.welcome', 'taylor')).toBe('WELCOME, TAYLOR')
    expect(Lang.instance().callMacro('shout', 'messages.welcome', 'x')).toBe('WELCOME, X')

    Lang.flushMacros()

    expect(Lang.hasMacro('shout')).toBe(false)
    expect('shout' in Lang).toBe(false)
    expect('shout' in Translator.prototype).toBe(false)
    expect(() => Lang.instance().callMacro('shout')).toThrow('Method [shout] does not exist on the translator.')
  })

  test('adds a mixin, keeping existing macros when asked', () => {
    Lang.macro('first', () => 'first')
    Lang.mixin({ first: () => 'replaced', second: () => 'second', notAFunction: 1 }, false)

    expect(Lang.instance().callMacro('first')).toBe('first')
    expect(Lang.instance().callMacro('second')).toBe('second')
    expect(Lang.hasMacro('notAFunction')).toBe(false)

    Lang.mixin({ first: () => 'replaced' })
    Translator.mixin({ third: () => 'third' })
    Translator.mixin({ third: () => 'kept' }, false)

    expect(Lang.instance().callMacro('first')).toBe('replaced')
    expect(Lang.instance().callMacro('third')).toBe('third')
  })

  test('does not replace methods of the translator or the facade', () => {
    expect(() => Translator.macro('get', () => 'x')).toThrow('[get] is a method of the translator and cannot be a macro.')
    expect(() => Lang.macro('swap', () => 'x')).toThrow('[swap] is a method of the facade and cannot be a macro.')
  })
})

describe('facade', () => {
  afterEach(() => {
    Lang.reset()
  })

  test('forwards the loading, parsing and selector methods', async () => {
    const loader = new FetchLoader({
      path: '/lang',
      fetch: vi.fn(async () => new Response(JSON.stringify({ welcome: 'Welcome' }))) as unknown as typeof fetch,
    })

    Lang.swap(new Translator({ loader }))
    Lang.addPath('/more')
    Lang.addJsonPath('/json')
    Lang.addNamespace('blog', '/blog')

    await Lang.preload(['messages'])
    await Lang.load('*', 'other', 'en')

    expect(Lang.get('messages.welcome')).toBe('Welcome')
    expect(Lang.isLoaded('*', 'messages', 'en')).toBe(true)
    expect(Lang.getLoader()).toBe(loader)
    expect(Lang.locale()).toBe('en')
    expect(Lang.parseKey('a.b')).toEqual(['*', 'a', 'b'])

    Lang.setParsedKey('x', ['*', 'messages', 'welcome'])

    expect(Lang.get('x')).toBe('Welcome')

    Lang.flushParsedKeys()
    Lang.setLoaded({})

    expect(Lang.getLoaded()).toEqual({})

    const selector = Lang.getSelector()

    Lang.setSelector(selector)

    expect(Lang.getSelector()).toBe(selector)
  })
})

describe('Lang.js issues', () => {
  const lang = new Translator({
    locale: 'en',
    messages: {
      'en.home': { greeting: '{0} Hello :name|[1,*] Hello :name, you have :count messages' },
      'en.book': { 'btn.finish': 'Finish Booking', btn: 'Book Now' },
      'en.list': { items: ['one', 'two'] },
    },
  })

  test('#93: picks the plural form before filling the placeholders', () => {
    expect(lang.choice('home.greeting', 2, { name: 'A|B' })).toBe('Hello A|B, you have 2 messages')
  })

  test('#65: a flat key with dots wins over a shorter key', () => {
    expect(lang.get('book.btn.finish')).toBe('Finish Booking')
    expect(lang.get('book.btn')).toBe('Book Now')
  })

  test('#67: returns lists', () => {
    expect(lang.get('list.items')).toEqual(['one', 'two'])
  })

  test('#81: plural rules for lowercase regional locales', () => {
    const russian = new Translator({ locale: 'ru_ru', messages: { 'ru.a': { b: 'яблоко|яблока|яблок' } } })

    expect(russian.choice('a.b', 5)).toBe('яблок')
  })
})
