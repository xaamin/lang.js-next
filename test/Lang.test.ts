import { __, defineLines, Lang, trans_choice, Translator } from '../src'

beforeEach(() => {
  Lang.reset()
  Lang.setMessages({ 'en.messages': { title: 'Your profile', remaining: 'You have :amount left', apples: 'one|:count' } })
  Lang.setFallback('es')
})

test('delegates to its translator and can swap it', () => {
  expect(Lang.get('messages.title')).toBe('Your profile')
  expect(Lang.trans('messages.remaining', { amount: 5 })).toBe('You have 5 left')
  expect(__('messages.title')).toBe('Your profile')
  expect(Lang.string('messages.title')).toBe('Your profile')
  expect(Lang.array('messages')).toMatchObject({ title: 'Your profile' })
  expect(Lang.choice('messages.apples', 3)).toBe('3')
  expect(Lang.transChoice('messages.apples', 1)).toBe('one')
  expect(trans_choice('messages.apples', 2)).toBe('2')
  expect(Lang.rich('messages.remaining', { amount: 1 })).toEqual(['You have 1 left'])
  expect(Lang.has('messages.title')).toBe(true)
  expect(Lang.hasForLocale('messages.title', 'es')).toBe(false)

  const other = new Translator({ messages: { 'en.messages': { title: 'Other' } } })

  Lang.swap(other)

  expect(Lang.instance()).toBe(other)
  expect(Lang.get('messages.title')).toBe('Other')
})

test('manages locales, lines and handlers through the facade', () => {
  const listener = vi.fn()

  Lang.onLocaleChange(listener)
  Lang.addMessages('es', 'messages', { title: 'Tu perfil' })
  Lang.addFlatMessages({ 'es.other': { a: 'b' } })
  Lang.addLines({ 'other.c': 'd' }, 'en')
  Lang.addJson('en', { Hello: 'Hi' })
  Lang.stringable(Date, () => 'a date')
  Lang.handleMissingKeysUsing(null)
  Lang.determineLocalesUsing(null)
  Lang.setLocale('es')

  expect(Lang.getLocale()).toBe('es')
  expect(Lang.currentLocale()).toBe('es')
  expect(Lang.isLocale('es')).toBe(true)
  expect(Lang.getFallback()).toBe('es')
  expect(Lang.get('messages.title')).toBe('Tu perfil')
  expect(Lang.get('other.a')).toBe('b')
  expect(Lang.get('other.c', {}, 'en')).toBe('d')
  expect(Lang.get('Hello', {}, 'en')).toBe('Hi')
  expect(Lang.get('messages.remaining', { amount: new Date() }, 'en')).toBe('You have a date left')
  expect(Lang.getSelector()).toBe(Lang.instance().getSelector())
  expect(listener).toHaveBeenCalledWith('es', 'en')
  expect(defineLines({ a: 'b' })).toEqual({ a: 'b' })
})
